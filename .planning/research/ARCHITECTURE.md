# Architecture Research

**Domain:** Brownfield Next.js taxi booking quote integration
**Researched:** 2026-11-28
**Confidence:** HIGH (current code paths inspected; Google protocol verified against official docs)

## Standard Architecture

### System Overview

```text
Customer browser
  ├─ Existing TaxiQuoteForm (React client component)
  │    ├─ Places API (New) JS library: autocomplete suggestions/details
  │    ├─ browser geolocation: optional pickup coordinates
  │    ├─ selected places + route/quote state
  │    └─ existing /api/vehicles and /api/enquiry calls
  └─ POST /api/maps/route
         └─ Routes API computeRoutes (server-side credential)

MongoDB Vehicle configuration ──> existing /api/vehicles ──> existing form fare display
Successful route distance + selected vehicle tariff ──> quote summary ──> existing enquiry/WhatsApp flow
```

### Component Responsibilities

| Component | Responsibility | Typical Implementation |
|-----------|----------------|------------------------|
| `components/TaxiQuoteForm.tsx` | Existing user-visible quote, booking steps, selected vehicle, itinerary, pricing and WhatsApp | Keep the existing component/theme; replace uncontrolled legacy Maps initialization with controlled selected-location and route state. |
| Google Maps JavaScript Places library | Indian-biased autocomplete, suggestion choice, readable details and coordinates | Load the JS Maps runtime once; call the Places Autocomplete Data API and request only details needed after selection. |
| New route handler under `app/api/maps/route/route.ts` | Validate coordinate request, keep Routes key private, call Google Routes, normalize metrics/errors | Accept only finite in-range coordinates; POST `travelMode: DRIVE`, `units: METRIC`, request `routes.distanceMeters,routes.duration`; return normalized distance/duration. |
| Existing `app/api/vehicles/route.ts` and `models/Vehicle.ts` | Return active vehicle configuration/rates and preserve database truth | No data-model or tariff API change. Use existing `oneWayPrice`, `oneWayBeta`, and active vehicle records. |
| Existing `app/api/enquiry` | Persist current booking enquiry | Keep its existing request contract; ensure the submitted distance/fare matches the displayed route/billable calculation. |

## Recommended Project Structure

```text
app/
└── api/
    └── maps/
        └── route/
            └── route.ts          # Server-only Routes API proxy and validation
components/
└── TaxiQuoteForm.tsx              # Existing form: selection, GPS, swap, distance and fares
```

### Structure Rationale

- **`app/api/maps/route/`:** Uses the existing Next App Router API pattern and prevents exposing the Routes web-service key to the browser.
- **`components/TaxiQuoteForm.tsx`:** It already owns trip type, vehicle selection, pricing, booking summary and WhatsApp submission; a separate workflow or redesigned page is unnecessary.
- **No persistence schema change:** Place coordinates and route metrics are quote-session data unless existing enquiry fields require a compatible optional addition. Preserve current backend/database API compatibility.

## Architectural Patterns

### Pattern 1: Selected Place as the only route endpoint

**What:** Store `{ label, placeId?, lat, lng }` as an endpoint value; text input edits invalidate the selected object until a suggestion is committed.
**When to use:** Both customer-entered pickup/drop and Places autocomplete.
**Trade-offs:** Requires explicit selection, preventing misleading estimates from ambiguous strings.

### Pattern 2: Server-side route proxy with strict response contract

**What:** Browser sends only endpoint coordinates to a Next handler; server calls Routes API using an environment key and returns `{ distanceMeters, duration }`.
**When to use:** Every route request.
**Trade-offs:** Adds one same-origin HTTP hop, but protects the server credential and gives the application a stable, testable API boundary.

### Pattern 3: Route keyed to endpoint pair, fare derived locally

**What:** Route request only when both endpoint identities/coordinates are selected; invalidate immediately on edit/swap; vehicle/trip changes recalculate price without a Maps call.
**When to use:** Route changes and fare recalculation.
**Trade-offs:** Requires request identity/cancellation logic to prevent older responses from winning after a later selection.

## Data Flow

### Request Flow

```text
Typing → Places Autocomplete (New) suggestions → customer selects suggestion
   → fetch selected Place fields → validate coordinates → update endpoint state
   → if both endpoints valid, deduplicate/cancel stale Routes request
   → POST /api/maps/route → validate input → Google computeRoutes
   → normalize actual km/duration → calculate billable distance max(actual km, 130)
   → configured oneWayPrice and configured oneWayBeta once
   → quote summary → existing /api/enquiry → existing WhatsApp handoff
```

### State Management

```text
pickup: selected place | null       dropoff: selected place | null
route: idle | loading | success | error
route request identity: endpoint-coordinate pair
vehicle/trip selection + successful route → derived fare (not independently defaulted)
```

### Key Data Flows

1. **Autocomplete selection:** Suggestions do not themselves become a route point until selected; selected details provide readable address and coordinates.
2. **GPS pickup:** Browser geolocation yields a coordinate point; display an explicit current-location label, and use coordinates directly as route origin. Do not claim a reverse-geocoded address unless an approved API is separately configured.
3. **Driving route:** The server calls `https://routes.googleapis.com/directions/v2:computeRoutes` with `DRIVE`, metric units, and a narrow response field mask.
4. **Fare calculation:** `billableKm = max(existing billable floor, actual route km)`; retain existing rounding convention and `oneWayPrice * billableKm + oneWayBeta` once for both trip types. Missing/zero values mean zero, not a fabricated fallback.
5. **Booking:** Use a successful current route only. Keep the existing enquiry/WhatsApp path and report actual distance separately from billed distance.

## Scaling Considerations

| Scale | Architecture Adjustments |
|-------|--------------------------|
| 0-1k users | Existing Next.js app and a single validated route handler are sufficient. |
| 1k-100k users | Monitor Google API usage/quotas, restrict keys, use debounce/session tokens and avoid duplicate routes. Add measured rate limits only if needed. |
| 100k+ users | Review measured route-call rates, quotas, deployment network controls and observability; do not cache customer-specific routes without a policy-compliant need. |

### Scaling Priorities

1. **First bottleneck:** Unnecessary Places/Routes requests; reduce with session tokens, controlled selection, debounce where custom calls are used, and route-pair deduplication.
2. **Second bottleneck:** Google quota/key abuse; restrict keys and APIs, monitor usage, and preserve explicit provider errors.

## Anti-Patterns

### Anti-Pattern 1: Letting text input be the route endpoint

**What people do:** Request a route from arbitrary user text or whatever the input contains on blur.
**Why it's wrong:** Unselected/ambiguous text can route unexpectedly and show an invalid fare.
**Do this instead:** Require a selected Places result or browser GPS coordinates.

### Anti-Pattern 2: Returning a plausible distance on API failure

**What people do:** Keep a default km value or use Haversine if Google fails.
**Why it's wrong:** The quote appears valid while contradicting the actual road journey.
**Do this instead:** Clear the current route/fare, show loading/error, and prevent progression until success.

### Anti-Pattern 3: Sending a server key to a client component

**What people do:** Use one unrestricted key for Maps JavaScript and Routes from the browser.
**Why it's wrong:** Browser-visible keys can be copied and misused against billable services.
**Do this instead:** Use a referrer-restricted JS key and a separate server-only restricted Routes key.

## Integration Points

### External Services

| Service | Integration Pattern | Notes |
|---------|---------------------|-------|
| Google Places API (New) | Places library via dynamically loaded Maps JS API; session-aware autocomplete; place details after selection | Enable Places API (New) and Maps JavaScript API; use minimal requested fields and bias/region-code rules for India. |
| Google Routes API | Server-side HTTPS `computeRoutes` POST through Next route handler | Enable Routes API; separate server key; explicit field mask; propagate safe, actionable error states. |
| Browser Geolocation | `navigator.geolocation.getCurrentPosition` after user action | HTTPS is required in deployed browsers; handle permission denied, unavailable, timeout, and invalid coordinates. |

### Internal Boundaries

| Boundary | Communication | Notes |
|----------|---------------|-------|
| Quote form ↔ Maps route handler | Same-origin JSON POST | Route handler validates coordinates and never trusts a client-provided fare/distance. |
| Quote form ↔ vehicle API | Existing GET JSON | Keep unchanged; rate is read from existing vehicle record. |
| Quote form ↔ enquiry API | Existing POST JSON | Preserve API and booking fields; ensure submitted amount and distance are derived from currently displayed route/tariff. |

## Sources

- Repository evidence: `components/TaxiQuoteForm.tsx`, `app/api/vehicles/route.ts`, `models/Vehicle.ts`, `components/admin/VehicleForm.tsx`, `app/api/enquiry/route.ts`.
- [Google Places Autocomplete Data API](https://developers.google.com/maps/documentation/javascript/place-autocomplete-data) — predictions, session tokens and selected detail fetch.
- [Google Routes API Compute Routes](https://developers.google.com/maps/documentation/routes/compute_route_directions) — endpoint, request, field mask and response.
- [Google Maps API security best practices](https://developers.google.com/maps/api-security-best-practices) — key restriction guidance.

---
*Architecture research for: SV Tour & Travels Maps quote enhancement*
*Researched: 2026-11-28*
