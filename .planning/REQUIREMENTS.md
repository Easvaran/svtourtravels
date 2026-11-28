# Requirements: SV Tour & Travels

**Defined:** 2026-11-28
**Core Value:** Customers can enter trip locations easily and receive an accurate, tariff-based quote without disrupting the existing booking experience.

## v1 Requirements

### Locations

- [ ] **LOC-01**: Customer can enter a pickup location and select a Google Places API (New) suggestion that displays a readable locality/address and stores its coordinates.
- [ ] **LOC-02**: Customer can enter a drop location and select a Google Places API (New) suggestion that displays a readable locality/address and stores its coordinates.
- [ ] **LOC-03**: Autocomplete prioritizes valid Indian locations, including Tamil Nadu, Puducherry, Kerala, Karnataka, Andhra Pradesh, and other Indian destinations, without imposing a single-city restriction.
- [ ] **LOC-04**: Editing either location invalidates its previous selection and any route derived from it; unselected typed text cannot be used for a quote or route.
- [ ] **LOC-05**: Customer can request browser current location for pickup; permission denial, unavailable position, timeout, and invalid coordinates are handled without blocking manual entry.
- [ ] **LOC-06**: Customer can swap selected pickup and drop, preserving labels and coordinates and refreshing the route for the swapped pair.

### Routing

- [ ] **ROUTE-01**: When both endpoints are selected and valid, the application calls Google Routes API for a driving route and displays the actual returned road distance in kilometres and estimated duration.
- [ ] **ROUTE-02**: Route calculation shows loading and useful error states; invalid/unroutable endpoints or API failure never produce a default or straight-line distance.
- [ ] **ROUTE-03**: Route requests are deduplicated and stale responses cannot replace results for changed endpoints; location edits and swaps update the route.
- [ ] **ROUTE-04**: Quote progression and booking submission require a successful route for the current endpoint pair.

### Fare

- [ ] **FARE-01**: Fare estimate uses active selected-vehicle configured `oneWayPrice` per km and configured `oneWayBeta` allowance, with zero or missing values treated as ₹0 and no hardcoded vehicle-price fallback.
- [ ] **FARE-02**: Fare billing uses the existing 130 km minimum and existing distance rounding; the fare breakdown shows billed distance, configured rate, configured one-time allowance, and total.
- [ ] **FARE-03**: The route result displays actual Google distance/duration while the fare summary displays billable distance; recalculation occurs when route or selected vehicle changes without unnecessary Routes calls.
- [ ] **FARE-04**: One-way and round-trip retain the existing single pickup-to-drop leg, one-way rate/allowance, one-time allowance, and fare calculation; do not apply separate round-trip rates or double distance/duration.
- [ ] **FARE-05**: The UI clearly states that toll, permit, parking, waiting, and other unconfigured actual charges are extra; it does not invent amounts.

### Booking and Experience

- [ ] **BOOK-01**: Existing booking fields, one-way/round-trip controls, return-date behavior, vehicle selection, enquiry submission, and WhatsApp booking handoff continue to work with the calculated route/fare.
- [ ] **UX-01**: Location suggestions, GPS, swap, route result, errors, and fare estimate fit the existing visual theme, responsive layout, typography, and animations without navbar/homepage redesign.

### Security and Verification

- [ ] **SEC-01**: Google Maps JavaScript/browser credentials are restricted to website HTTP referrers and required browser APIs; the Routes server credential is stored in a server-only environment variable, not exposed to client bundles, and restricted to required APIs.
- [ ] **TEST-01**: Focused automated/manual checks cover both autocomplete fields, selected coordinates and text invalidation, GPS outcomes, swapping, real route distance/duration, vehicle fare/minimum, both trip types, mobile UI, route/API failures, and existing enquiry/WhatsApp flow.
- [ ] **TEST-02**: Successful real Google Places and Routes API requests are verified using configured credentials before the feature is reported complete; missing credentials or failed live calls are reported as incomplete.

## v2 Requirements

### Deferred Pricing

- **FARE-06**: Optional round-trip-specific rate and return-leg distance/duration calculation; deferred because the existing form does not use this fare model and the user explicitly requested existing single-route behavior.
- **FARE-07**: Automated toll, permit, parking, or waiting-charge estimates; deferred until authoritative tariff configuration and calculation rules exist.

## Out of Scope

| Feature | Reason |
|---------|--------|
| Rebuilding the website or redesigning navbar/homepage sections | User explicitly requires preserving the existing site and integrating only the current quote flow. |
| Changing application routes, MongoDB models, or existing vehicle/tariff admin configuration | Existing APIs and data should remain compatible; the enhancement does not require replacing them. |
| Legacy Places Autocomplete or Distance Matrix for the new route flow | The requested integration uses Places API (New) and Routes API. |
| Routing from manually typed unselected text, static fallback distance, or Haversine fare distance | These produce unreliable quotes and violate explicit requirements. |
| Hardcoded vehicle rates, default ₹400 driver allowance, or guessed toll/permit prices | Tariffs must come from configured vehicle values; unconfigured extra charges must not be invented. |

## Traceability

| Requirement | Phase | Status |
|-------------|-------|--------|
| LOC-01 | Phase 1 | Pending |
| LOC-02 | Phase 1 | Pending |
| LOC-03 | Phase 1 | Pending |
| LOC-04 | Phase 1 | Pending |
| LOC-05 | Phase 1 | Pending |
| LOC-06 | Phase 1 | Pending |
| ROUTE-01 | Phase 1 | Pending |
| ROUTE-02 | Phase 1 | Pending |
| ROUTE-03 | Phase 1 | Pending |
| ROUTE-04 | Phase 1 | Pending |
| FARE-01 | Phase 1 | Pending |
| FARE-02 | Phase 1 | Pending |
| FARE-03 | Phase 1 | Pending |
| FARE-04 | Phase 1 | Pending |
| FARE-05 | Phase 1 | Pending |
| BOOK-01 | Phase 1 | Pending |
| UX-01 | Phase 1 | Pending |
| SEC-01 | Phase 1 | Pending |
| TEST-01 | Phase 1 | Pending |
| TEST-02 | Phase 1 | Pending |

**Coverage:**
- v1 requirements: 20 total
- Mapped to phases: 20
- Unmapped: 0

---
*Requirements defined: 2026-11-28*
*Last updated: 2026-11-28 after initial definition*
