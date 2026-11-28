# Phase 1: Google Maps Quote Integration - Context

**Gathered:** 2026-11-28
**Status:** Ready for planning
**Source:** PRD Express Path (.planning/REQUIREMENTS.md)

<domain>
## Phase Boundary

Update the existing Get Instant Quote form in place. Add Google Places API (New) location selection, GPS pickup and swapping, actual Google Routes driving distance and duration, and a tariff-derived transparent fare estimate. Preserve the current website design and the existing trip, vehicle, enquiry, and WhatsApp booking experience. Do not redesign or rebuild the site.

</domain>

<decisions>
## Implementation Decisions

### Location selection
- Pickup and drop inputs each provide readable Google Places API (New) suggestions and store coordinates for the selected place.
- Suggestions support Tamil Nadu, Puducherry, Kerala, Karnataka, Andhra Pradesh, and other Indian locations; do not constrain search to one city.
- Manually typed text is not a selected route endpoint. Editing text invalidates its selected-place data and any route calculated from it.
- The pickup field has a browser-geolocation current-location action with permission/error handling and a visible current-location label.
- A swap action exchanges full pickup/drop endpoint values (labels and coordinates).

### Road routes
- Calculate driving road distance and estimated duration through Google Routes API, not Haversine distance or legacy Distance Matrix.
- Show loading and useful failure states; do not show static or stale fallback distance/fare.
- Avoid duplicate route calls and prevent late responses from replacing the current endpoint-pair result.
- Quote progression and booking submission require a successful route for the current selected endpoint pair.
- The route result displays actual Google distance/duration.

### Fare rules
- Use only the selected active vehicle's configured `oneWayPrice` and `oneWayBeta`; zero or missing configuration means ₹0, with no ₹400 fallback.
- Retain the existing 130 km minimum billable distance and current distance rounding for both trip types.
- Fare summary displays billable distance and a transparent configured distance-charge, one-time allowance, and total breakdown.
- Preserve the existing single pickup-to-drop leg and use the one-way rate/allowance for both One Way and Round Trip; do not apply the separate round-trip rate, double the route, or multiply allowance by trip days.
- State that toll, permit, parking, waiting, and other unconfigured actual charges are extra; do not invent charge amounts.
- Recalculate fare locally when the selected vehicle changes; do not call Routes again for a vehicle-only change.

### Booking and design
- Preserve existing form fields, trip-type controls, return-date behavior, active vehicle selection, `/api/enquiry` submission, and WhatsApp handoff.
- Keep the existing theme, colors, typography, responsive behavior, and animations; limit UI changes to the requested quote-flow fields and results.
- Do not change navbar, homepage sections, routes, existing database schema, vehicle/tariff admin, or unrelated backend APIs.

### Security and verification
- Use a website-referrer/API-restricted browser Maps key for Maps JavaScript/Places and a separate server-only, API-restricted Routes key in environment variables.
- Never expose the Routes server key in frontend code or bundle.
- Verify live Google Places and Routes requests using configured credentials before reporting completion.
- Test autocomplete, GPS, swapping, actual route and duration, fare across vehicles and trip types, mobile presentation, error/invalid-location handling, and existing booking/WhatsApp.

### The agent's Discretion
- Choose the smallest maintainable implementation that fits existing Next.js 14 App Router and React/TypeScript patterns.
- Choose accessible suggestion dropdown structure, loader reuse, route endpoint response shape, coordinate/request validation, retry messaging, and test organization.
- Decide whether the successful route distance is rounded upward to integer kilometers before applying the existing billable minimum; preserve the current `Math.ceil` behavior if matching the existing form.
- GPS coordinates may be labeled "Current location" without claiming a human-readable address unless a separately approved reverse-geocoding capability is configured.
- The phase is front-end adjacent but must preserve design; UI-SPEC generation is intentionally skipped because the scope specifies extending the existing visual system without redesign.

</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### Requirements and user decisions
- `.planning/PROJECT.md` — project scope, key pricing decisions, and constraints.
- `.planning/REQUIREMENTS.md` — v1 requirements and acceptance scope.
- `.planning/research/SUMMARY.md` — research findings, architecture implications, and risk gaps.

### Existing application behavior
- `components/TaxiQuoteForm.tsx` — existing quote form, fare calculations, booking summary, enquiry, and WhatsApp handoff.
- `app/api/vehicles/route.ts` — existing vehicle/tariff API.
- `models/Vehicle.ts` — source of configured vehicle rates and allowances.
- `components/admin/VehicleForm.tsx` — existing admin tariff controls and labels.
- `app/api/enquiry/route.ts` — existing enquiry API contract.
- `package.json` — current Next.js/React/TypeScript dependencies and scripts.

### Google API behavior
- `https://developers.google.com/maps/documentation/javascript/place-autocomplete-data` — Places Autocomplete (New) JS API and session tokens.
- `https://developers.google.com/maps/documentation/routes/compute_route_directions` — Routes API v2 computeRoutes request and response.
- `https://developers.google.com/maps/api-security-best-practices` — Maps API key restrictions.

</canonical_refs>

<specifics>
## Specific Ideas

- Keep the existing "Get Instant Quote" card and its One Way / Round Trip tabs.
- Add pickup GPS and a swap control between location fields.
- Display actual road km/time in a route result and billable km in the fare summary.
- The current 130 km billing floor applies even when the actual route is shorter.
- Keep fare math consistent across vehicle cards, quote summary, enquiry payload, and WhatsApp message.

</specifics>

<deferred>
## Deferred Ideas

- Separate configured round-trip rates and return-leg routes/distance/duration.
- Automated toll, state permit, parking, waiting-time or other extra-charge estimates.
- Website redesign, routes, models, or unrelated API changes.

</deferred>

---

*Phase: 01-google-maps-quote-integration*
*Context gathered: 2026-11-28 via PRD Express Path*
