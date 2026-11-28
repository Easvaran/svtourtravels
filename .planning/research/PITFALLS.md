# Pitfalls Research

**Domain:** Google Places (New) and Routes integration in an existing Next.js booking form
**Researched:** 2026-11-28
**Confidence:** HIGH for documented API behavior; MEDIUM for application-specific edge cases

## Critical Pitfalls

### Pitfall 1: Treating typed text as a selected Place

**What goes wrong:** A route is requested or fare displayed for an unselected/ambiguous location string.

**Why it happens:** Input text and selected place data are modeled as the same state.

**How to avoid:** Keep selected-place coordinates/identity separately from editable text. Any text change invalidates the selection and current route. Only commit coordinates on a suggestion selection or explicit GPS action.

**Warning signs:** Typing without selecting a suggestion leaves a quote button enabled or a previous route visible.

**Phase to address:** Phase 1 — selected-location and route foundation.

### Pitfall 2: Showing stale routes after locations change

**What goes wrong:** A slow route response for old endpoints overwrites a newer route or fare.

**Why it happens:** Asynchronous requests are not aborted or matched against the current endpoint pair.

**How to avoid:** Clear prior route state immediately when an endpoint changes; use AbortController/request identity, deduplicate identical in-flight route keys, and apply results only if their key still matches both current endpoints.

**Warning signs:** Reversed endpoints display the old distance, or rapid selections alternate results.

**Phase to address:** Phase 1 — route request lifecycle and tests.

### Pitfall 3: Misusing region restriction as a ranking preference

**What goes wrong:** Valid Indian destinations or international places are unexpectedly omitted.

**Why it happens:** `includedRegionCodes` restricts results, while `regionCode` biases/affects formatting; these are not equivalent.

**How to avoid:** Select region bias versus hard country restriction intentionally. Avoid a Puducherry-only `locationRestriction`; verify Tamil Nadu, Puducherry, Kerala, Karnataka, Andhra Pradesh and another Indian city.

**Warning signs:** Typing a known city in another state produces no suggestions.

**Phase to address:** Phase 1 — autocomplete behavior and geographic acceptance tests.

### Pitfall 4: Exposing or incorrectly restricting Google credentials

**What goes wrong:** A private Routes key is embedded in the Next.js client bundle, or a browser key is blocked by incompatible server restrictions.

**Why it happens:** Browser Maps JavaScript necessarily uses a public browser credential, whereas REST Routes should use a server-side credential.

**How to avoid:** Use separate keys; restrict the browser key to website HTTP referrers and the Maps JavaScript/Places APIs; keep a Routes-only server key in a server environment variable and apply appropriate server application restrictions where hosting egress supports them. Never put the server key under `NEXT_PUBLIC_*`.

**Warning signs:** Google Cloud usage shows requests from unexpected websites/services or production API requests fail after restrictions are applied.

**Phase to address:** Phase 1 — credential setup and live API validation.

### Pitfall 5: Routes API field-mask or credential failures hidden as zero distance

**What goes wrong:** Routes returns an HTTP/API error and the UI presents 0 km or a default estimate.

**Why it happens:** Routes requires authentication and an explicit response field mask; code ignores HTTP status/provider error bodies or defaults missing route fields.

**How to avoid:** Request only `routes.distanceMeters,routes.duration`; validate `response.ok`, presence of a route and finite positive distance; normalize errors into a non-success response; never default failed results to a fare.

**Warning signs:** Missing route fields, 400/403/429 statuses, or a fare computed when no route object exists.

**Phase to address:** Phase 1 — API handler contract and failure tests.

### Pitfall 6: Miscalculating tariff after route success

**What goes wrong:** Estimates use a fallback vehicle rate/allowance, the wrong trip tariff, or double the route for round trips despite existing business behavior.

**Why it happens:** Pricing logic is duplicated across card, summary, submission and success UI; the existing form contains a 158 km default, a 130 km billing floor, and a ₹400 allowance fallback.

**How to avoid:** Derive every quote display and submitted fare from one calculation using the selected active vehicle's configured `oneWayPrice` and `oneWayBeta`, with the existing 130 km billable minimum, existing rounding, one route and one allowance for both trip types. Missing/zero tariff values are zero.

**Warning signs:** Vehicle card, summary, enquiry payload, and WhatsApp disagree; fare changes on switching trip mode with unchanged endpoints.

**Phase to address:** Phase 1 — fare helper and regression tests.

### Pitfall 7: GPS failures or false address claims

**What goes wrong:** Denied or unavailable location permission produces a stuck button, fake address, or invalid origin.

**Why it happens:** Geolocation is asynchronous and permission-guarded; GPS coordinates do not themselves provide an address.

**How to avoid:** Invoke only on user action; handle permission-denied, unavailable, and timeout errors; validate coordinate bounds; label the endpoint as current location unless reverse geocoding is explicitly enabled/configured.

**Warning signs:** Permanent spinner after denial, coordinates outside valid ranges, or a human-readable address asserted without geocoding.

**Phase to address:** Phase 1 — GPS flow and browser permission testing.

### Pitfall 8: Duplicated Maps loading or excessive API calls

**What goes wrong:** Script injection repeats, suggestions fire on every keystroke without a session, or changing the selected vehicle triggers another Routes call.

**Why it happens:** Script loader and autocomplete lifecycle are attached to render/effect cycles; route and fare changes are coupled.

**How to avoid:** Load Maps JS once; use unique session tokens per autocomplete session; debounce custom prediction requests; only route on a changed, valid endpoint pair; recalculate fare locally when vehicle/trip settings change.

**Warning signs:** Duplicate script tags, duplicate route logs for identical endpoints, or Maps usage spikes when selecting vehicles.

**Phase to address:** Phase 1 — request lifecycle tests and usage checks.

## Technical Debt Patterns

| Shortcut | Immediate Benefit | Long-term Cost | When Acceptable |
|----------|-------------------|----------------|-----------------|
| Keep hardcoded 158 km fallback | Form appears populated | False estimates and hidden route failures | Never for a live quote |
| Keep ₹400 fallback when beta is absent | Nonzero fare looks reassuring | Unconfigured/invented tariff | Never; use configured zero/missing as ₹0 |
| Keep legacy Distance Matrix/Places Autocomplete | Avoid migration work | Violates requested APIs and still routes from unselected text | Never in the new flow |
| Trust browser-provided calculated fare | Avoid recomputing client result | Client can tamper with amount and mismatched distance | Only if backend contract already intentionally accepts display values; otherwise validate/recompute before persisting |

## Integration Gotchas

| Integration | Common Mistake | Correct Approach |
|-------------|----------------|------------------|
| Places Autocomplete Data API | Reuse a session token across multiple search sessions or omit it | Use a fresh token for a user autocomplete session and conclude it with selected Place `fetchFields()`. |
| Places selection | Request only the prediction label and infer a location | Convert selected prediction to Place and fetch location plus readable fields; reject missing coordinates. |
| Routes `computeRoutes` | Request wildcard fields in production or parse absent fields as zero | Use narrow `X-Goog-FieldMask: routes.distanceMeters,routes.duration` and validate response. |
| Browser/server keys | Use IP restriction for client JS or referrer-restricted key for server egress | Keep separate credentials and apply the matching application and API restrictions. |
| Geolocation | Assume coordinates imply a postal address | Show “Current location” or use a specifically configured geocoding capability. |

## Performance Traps

| Trap | Symptoms | Prevention | When It Breaks |
|------|----------|------------|----------------|
| Places requests on every keystroke with no session or debounce | Excess usage and noisy dropdown | Official JS data API session token; debounce custom calls and enforce a minimum input length | Immediately, as each typing burst can create unnecessary requests |
| Routes request on each keystroke or vehicle selection | Slow UI and route quota consumption | Request after selection only; recalculate fare locally on tariff/vehicle changes | Immediately |
| Duplicate route calls from racing React effects | Multiple identical requests and conflicting loading states | Deduplicate endpoint-pair in-flight requests and invalidate stale results | Under fast selections or Strict Mode |

## Security Mistakes

| Mistake | Risk | Prevention |
|---------|------|------------|
| Shipping unrestricted Routes secret in browser code | Credential theft and billable abuse | Server environment variable, never `NEXT_PUBLIC`; restrict key to Routes API and server source where viable |
| Using the Maps JS key without HTTP referrer restrictions | Third parties can use the key on arbitrary sites | Restrict website origins and only required browser APIs |
| Logging keys or full provider error payloads | Credential disclosure or noisy internal detail leakage | Do not log credential headers; return safe user-facing errors and log only status/correlation details server-side |
| Trusting arbitrary client coordinates | Unnecessary provider calls or pathological inputs | Validate finite latitude/longitude range and request body shape before calling Google |

## UX Pitfalls

| Pitfall | User Impact | Better Approach |
|---------|-------------|-----------------|
| Route remains visible after a user edits an endpoint | User mistakes old result for current trip | Clear route and fare immediately until a new place is selected and routing succeeds |
| GPS denial looks like a system crash | User cannot continue typing a pickup | Explain the denial and leave manual Places selection available |
| No distinction between actual and billed distance | Quote may seem inconsistent with Google distance | Route card shows actual route; fare breakdown explicitly identifies billable km including the configured existing minimum |
| Desktop-only dropdown or swap control | Mobile customer cannot operate form | Maintain touch targets, responsive layout, keyboard access and existing styling |

## "Looks Done But Isn't" Checklist

- [ ] **Autocomplete:** Confirm selecting suggestion yields coordinates; typed text alone never routes.
- [ ] **India coverage:** Test places in the specified states and Puducherry; confirm country bias does not become a narrow local-only restriction.
- [ ] **GPS:** Test permission granted, denied, unavailable and timeout; selection has valid finite coordinates.
- [ ] **Routing:** Confirm the visible km and duration originate from live `routes.distanceMeters`/`routes.duration`, not fixture/default values.
- [ ] **Request lifecycle:** Swap/edit endpoints during an in-flight call and verify the stale result cannot win.
- [ ] **Fare:** Compare vehicle cards, quote summary, enquiry payload and WhatsApp for one-way/round-trip and a route under/over the 130 km minimum.
- [ ] **Failure handling:** Test missing keys, Google 4xx/5xx/quota errors and unroutable/invalid coordinates; no stale/static fare is shown.
- [ ] **Credentials:** Inspect production client bundle/network calls to ensure Routes secret is never exposed.
- [ ] **Mobile/booking:** Verify mobile layout and existing enquiry/WhatsApp flow survive.

## Recovery Strategies

| Pitfall | Recovery Cost | Recovery Steps |
|---------|---------------|----------------|
| Bad region restriction | LOW | Switch to intended India bias/restriction semantics and run coverage tests. |
| Stale route result | MEDIUM | Invalidate route state on endpoint edit and add request-identity/cancellation guard. |
| Credential exposed | HIGH | Restrict/rotate key, remove it from client code/history if exposed, issue separate restricted browser/server keys, inspect billing. |
| Tariff mismatch | MEDIUM | Centralize fare calculation and wire every UI/submission output to the same derived fare. |

## Pitfall-to-Phase Mapping

| Pitfall | Prevention Phase | Verification |
|---------|------------------|--------------|
| Unselected text and invalid coordinates | Phase 1 | Edit text after selection; route and submit remain disabled until a new selection |
| Stale/duplicate route calls | Phase 1 | Rapidly swap/edit and assert only current successful route is displayed |
| India coverage/restrictions | Phase 1 | Test multiple Indian states plus an allowed out-of-country case if configured |
| Key leakage/field-mask/provider errors | Phase 1 | Inspect client bundle, test server route contract and real restricted keys |
| Fare/business-rule regression | Phase 1 | Compare existing trip modes, configured tariffs, 130 km floor, and booking payload |
| GPS denial and responsive UI | Phase 1 | Browser permission matrix and mobile viewport validation |

## Sources

- [Places Autocomplete Data API](https://developers.google.com/maps/documentation/javascript/place-autocomplete-data) — session token, selection and fetch-fields lifecycle; region parameter semantics.
- [Places API (New) Autocomplete](https://developers.google.com/maps/documentation/places/web-service/place-autocomplete) — distinction between `includedRegionCodes`, `regionCode`, `locationBias`, and `locationRestriction`.
- [Routes API Compute Routes](https://developers.google.com/maps/documentation/routes/compute_route_directions) — required API key, POST request, metric route response and response field mask.
- [Google Maps Platform API security best practices](https://developers.google.com/maps/api-security-best-practices) — separate keys and platform/API restrictions.
- Existing project evidence: `components/TaxiQuoteForm.tsx` (legacy Places/Distance Matrix, 158 km initial distance, 130 km floor, ₹400 fallback, quote/enquiry/WhatsApp flow), `models/Vehicle.ts`, and `components/admin/VehicleForm.tsx`.

---
*Pitfalls research for: SV Tour & Travels Maps quote integration*
*Researched: 2026-11-28*
