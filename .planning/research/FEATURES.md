# Feature Research

**Domain:** Existing travel/taxi website quote form — location autocomplete, routes, and fare estimates
**Researched:** 2026-11-28
**Confidence:** HIGH (scope is user-defined and existing behavior was inspected)

## Feature Landscape

### Table Stakes (Users Expect These)

| Feature | Why Expected | Complexity | Notes |
|---------|--------------|------------|-------|
| Place suggestions and explicit selection for pickup/drop | Customers need recognizable, unambiguous endpoints | MEDIUM | A text string alone is not a selected place; save readable label, place identity when available, and validated coordinates. |
| Indian location coverage | This operator serves travel across South India and other Indian locations | LOW | Bias autocomplete to India without restricting to one city/state; verify named states and Puducherry. |
| Actual driving distance and estimated duration | A road-trip quote needs routable distance and time | MEDIUM | Use Routes API `computeRoutes`; convert meters and duration for display. |
| Fare based on selected vehicle tariff | Existing website already configures per-vehicle tariffs | LOW | Preserve current one-way rate/allowance and single-route fare calculation for both trip types per user decision. |
| Clear pending, unavailable, and error states | An unreturned route must not look like a fare | MEDIUM | Block quote/booking submission until both selected coordinates and a successful route exist. |
| Maintain existing trip/date/vehicle/enquiry/WhatsApp flow | Customers already depend on this end-to-end booking path | MEDIUM | Regression-check form steps, enquiry endpoint payload, and WhatsApp message. |
| Keyboard/mobile-operable suggestion UI and GPS permission feedback | The form is used on mobile and supports location permission prompts | MEDIUM | Retain responsive style, provide accessible suggestion selection and explicit geolocation denial/error handling. |

### Differentiators (Competitive Advantage)

| Feature | Value Proposition | Complexity | Notes |
|---------|-------------------|------------|-------|
| Current-location pickup shortcut | Reduces pickup entry effort for nearby customers | MEDIUM | Use browser geolocation only after permission; store coordinates and visibly indicate GPS origin. |
| Swap pickup and destination | Quickly corrects a reversed route | LOW | Swap complete location records (label and coordinates), then route once for the resulting ordered pair. |
| Transparent price breakdown | Customers understand the distance charge, applicable one-time configured allowance, 130 km billable floor, and excluded actuals | LOW | Fare summary uses billable km; separate route result shows actual Google km/duration. Do not invent toll/permit amounts. |
| Debounced/duplicate-safe route calculation | Avoids noisy calls and stale results while typing/selecting | MEDIUM | Only call after both valid place records exist; cancel/invalidate stale requests and deduplicate matching in-flight/last-successful endpoint pairs. |

### Anti-Features (Commonly Requested, Often Problematic)

| Feature | Why Requested | Why Problematic | Alternative |
|---------|---------------|-----------------|-------------|
| Calculate a route from whatever text is typed | Seems convenient | Ambiguous strings can silently route to the wrong city and produce an unreliable price | Require a Places suggestion/GPS selection with valid coordinates. |
| Static distance or Haversine fallback | Keeps a number visible during API failure | Misrepresents road distance and violates the quote’s accuracy requirement | Show a clear route error and block quote/booking until a valid route succeeds. |
| Invent missing vehicle tariff/allowance amounts | Avoids displaying zero | Creates unauthorized prices; the admin settings are source of tariff truth | Use configured values; absent or zero means ₹0 as explicitly decided. |
| Apply round-trip tariff and doubled route without changing the existing product model | Seems more intuitive | Changes existing fare behavior while no return endpoint is collected | Preserve existing single-route one-way tariff/allowance calculation for both trip types. |
| Narrow autocomplete to the existing Puducherry locality | Locally relevant | Excludes the requested TN, Kerala, Karnataka, Andhra Pradesh, and other India locations | Bias to India or allow Indian region codes rather than a local-only geographic restriction. |
| Add toll/permit estimates without tariff data | Increases apparent quote completeness | Amounts are not configured and can vary | Keep existing explicit note that toll, permit, parking, and waiting fees are extra. |

## Feature Dependencies

```text
Places JS library and restricted browser key
    └──> Selected pickup/drop or GPS coordinates
             └──> Valid endpoint pair
                      └──> Server Routes API and restricted server key
                               └──> Actual distance and duration
                                        └──> Existing tariff + billable minimum
                                                 └──> Quote summary / enquiry / WhatsApp

Selected-place state ──enhances──> swap and current-location interactions
Vehicle or trip details ──enhances──> fare breakdown (not route request)
```

### Dependency Notes

- **A route requires selected endpoints:** each endpoint must have a valid latitude and longitude; text edits invalidate that endpoint until a new suggestion is selected.
- **Fare requires a successful route and active vehicle:** both are needed before the quote step and submission can proceed.
- **GPS requires browser permission:** denied/unavailable permissions must produce a recoverable message without silently choosing an approximate point.
- **Vehicle selection does not require another Routes call:** recompute the fare locally from the last successful route and current configured vehicle values.
- **One-way and round-trip remain compatible:** both use one selected pickup-to-drop leg and the current one-way price plus one configured one-time allowance.

## MVP Definition

### Launch With (v1)

- [ ] Places API (New) autocomplete for both inputs, with India-appropriate ranking and explicit selection.
- [ ] GPS current-location pickup and pickup/drop swap using complete selected-location objects.
- [ ] Google Routes API driving distance/duration, with loading/error state and no duplicate or stale result.
- [ ] Actual route result plus fare breakdown using 130 km minimum billed distance, configured per-km vehicle rate, and configured one-time allowance.
- [ ] Preserve one-way/round-trip controls, enquiry submission, WhatsApp handoff, responsive layout, and animations.
- [ ] Real live Places and Routes API calls pass before reporting integration complete.

### Add After Validation (v1.x)

- [ ] Optional analytics of autocomplete selection and quote completion — only if the owner elects to add tracking later; not needed to meet current scope.

### Future Consideration (v2+)

- [ ] Round-trip-specific tariff and return-leg routes — deferred because it would change confirmed existing pricing behavior.
- [ ] Toll, permit, parking, and waiting charge calculation — deferred because no configured amounts or authoritative computation are available.

## Feature Prioritization Matrix

| Feature | User Value | Implementation Cost | Priority |
|---------|------------|---------------------|----------|
| Selected Places for pickup/drop | HIGH | MEDIUM | P1 |
| Actual Routes distance/time | HIGH | MEDIUM | P1 |
| Configured vehicle fare with minimum | HIGH | LOW | P1 |
| GPS pickup and swap | HIGH | MEDIUM | P1 |
| Route error/invalidation and duplicate handling | HIGH | MEDIUM | P1 |
| Preserve enquiry/WhatsApp, booking, and mobile UX | HIGH | MEDIUM | P1 |

## Competitor Feature Analysis

| Feature | Competitor A | Competitor B | Our Approach |
|---------|--------------|--------------|--------------|
| Vendor benchmark | Not evaluated | Not evaluated | Focus on the explicitly requested integration and current website behavior; no unsupported competitor claims. |

## Sources

- User-provided feature specification and pricing clarifications recorded in `.planning/PROJECT.md`.
- Existing implementation: `components/TaxiQuoteForm.tsx`, `models/Vehicle.ts`, `components/admin/VehicleForm.tsx`, and `app/api/vehicles/route.ts`.
- [Places Autocomplete Data API](https://developers.google.com/maps/documentation/javascript/place-autocomplete-data) — selected Place details, session tokens, regional bias.
- [Routes API Compute Routes](https://developers.google.com/maps/documentation/routes/compute_route_directions) — driving route metrics.

---
*Feature research for: SV Tour & Travels quote integration*
*Researched: 2026-11-28*
