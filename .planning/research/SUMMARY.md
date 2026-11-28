# Project Research Summary

**Project:** SV Tour & Travels
**Domain:** Existing Next.js travel and taxi booking website — Google Places and Routes quote enhancement
**Researched:** 2026-11-28
**Confidence:** HIGH

## Executive Summary

This is a bounded enhancement to a live Next.js 14 booking experience, not a rebuild. The current `TaxiQuoteForm` uses legacy Places Autocomplete and Distance Matrix, initializes a static 158 km value, floors billable distance at 130 km, and substitutes a ₹400 allowance when tariff data is zero or missing. Preserve the existing trip, vehicle, enquiry, and WhatsApp flow while replacing only location and routing behavior.

Use the Google Maps JavaScript Places library with Places Autocomplete (New) to power selectable locations, and a server-only Next.js route handler that calls Google Routes API v2 for driving distance and duration. Keep the browser Maps JS key website-referrer/API restricted and the Routes key server-only/API restricted. Only selected Places or GPS coordinates may become endpoints; route failures must clear stale quotes and block progression.

The fare follows the user-confirmed existing behavior: one selected pickup-to-drop leg for both trip types, configured one-way per-km rate plus the configured one-time allowance, and the 130 km billable minimum. Show actual Google km/duration in the route result and billable km in the fare summary. The key implementation risks are stale async route responses, API key exposure/configuration, country bias accidentally excluding supported Indian locations, and mismatched fare displays versus the booking payload.

## Key Findings

### Recommended Stack

Keep the existing Next.js 14 App Router, React, TypeScript, Tailwind and Framer Motion. Use the Maps JavaScript Places library's Autocomplete Data API for custom themed suggestions and selected Place details; call Routes API v2 `computeRoutes` from a server route handler with a narrow field mask. No package installation is indicated by the inspected project.

**Core technologies:**
- Google Places API (New): autocomplete predictions and selected place details.
- Google Routes API v2: actual `routes.distanceMeters` and `routes.duration`.
- Existing Next.js route handler and form: server-only route credential and integrated quote state.

See [STACK.md](./STACK.md) for verified official API/security references.

### Expected Features

**Must have (table stakes):**
- Selected-place pickup/drop coordinates, India-appropriate autocomplete, and GPS pickup.
- Actual driving route, duration, visible loading/errors, and no quote based on unselected text.
- Configured vehicle fare, 130 km billable floor, and preserved booking/WhatsApp flows.

**Should have (competitive):**
- Pickup/drop swap.
- Deduplicated and stale-safe route requests, with fare recalculation independent of route API calls.
- A transparent route result and fare breakdown consistent with the final enquiry/WhatsApp amount.

**Defer (v2+):**
- Round-trip-specific fares/return route, toll/permit/parking estimates, and analytics; these exceed existing configured behavior or are not needed for this integration.

See [FEATURES.md](./FEATURES.md) for dependency mapping and anti-features.

### Architecture Approach

Keep state and UI in existing `components/TaxiQuoteForm.tsx`; add a small `app/api/maps/route/route.ts` handler for validated coordinate routing with a server-only key. Continue loading vehicles and tariffs from existing `/api/vehicles`, then derive fare locally from the current successful route and selected vehicle. Preserve `/api/enquiry` and WhatsApp handoff without changing persistent data models unless verification proves the existing contract cannot carry the needed quote fields.

### Critical Pitfalls

1. **Typed text treated as selected location** — separate input text from selected endpoint state; edits invalidate selection and route.
2. **Stale route wins after changes** — cancel/invalidate previous calls and apply a result only when its endpoint-pair identity still matches.
3. **Credential exposure or restrictions mismatch** — use distinct restricted browser/server credentials; keep Routes key out of client code.
4. **Provider failure turns into a fake fare** — require a real route and validated response fields; show an error and block progression.
5. **Existing tariff logic changes accidentally** — centralize fare derivation and use it in vehicle cards, summary, submission, and WhatsApp.

See [PITFALLS.md](./PITFALLS.md) for test cases and recoveries.

## Implications for Roadmap

This is a focused integration with a single end-to-end vertical phase; sequencing API correctness and UI flow together avoids an intermediate state where a new widget still feeds old distance/pricing behavior.

### Phase 1: Google Maps Quote Integration
**Rationale:** All requested features belong to one user workflow; Places selection is the prerequisite to Routes, and Routes is prerequisite to an honest fare.
**Delivers:** New Places autocomplete, selected coordinates, GPS/swap, server-side Routes distance/duration, configured fare breakdown, preserved booking submission/WhatsApp, and verification.
**Addresses:** All v1 location, routing, fare, and compatibility requirements.
**Avoids:** Unselected text routing, stale/fallback distances, exposing a server key, and tariff drift.

### Phase Ordering Rationale

- Selected coordinates precede Routes; successful Routes precede fare; fare consistency precedes quote submission.
- Keep the vertical implementation in the existing form and the server route in one adjacent App Router API boundary.
- Real Google API request testing and existing booking regression checks are release gates, not optional follow-up.

### Research Flags

Phases likely needing deeper research during planning:
- **Phase 1:** Confirm deployed-host support for server key restriction (fixed egress IP vs. server-side key controls); confirm the exact existing enquiry payload semantics before adding coordinate fields.

Phases with standard patterns (skip research-phase):
- **Phase 1 UI and route contract:** Google documents Places Autocomplete (New), Routes computeRoutes, field masks, and browser/server key restrictions.

## Confidence Assessment

| Area | Confidence | Notes |
|------|------------|-------|
| Stack | HIGH | Current official Google docs verify APIs, fields, and security recommendations. |
| Features | HIGH | Scope and pricing behavior are user-specified and existing implementation was inspected. |
| Architecture | HIGH | Existing Next.js boundaries and API routes are in the repository. |
| Pitfalls | HIGH | Provider behavior is documented; React async/stale-state risks are standard engineering concerns. |

**Overall confidence:** HIGH

### Gaps to Address

- **Google credentials are not yet verified in the local runtime:** the user says a Google Cloud project/key is available. During execution, check env-variable presence without displaying secret values and make real Places and Routes requests. Do not claim completion unless both succeed.
- **Production server egress restrictions:** verify deployment platform/source egress before choosing IP restrictions for Routes; never weaken restrictions by exposing the server key to the browser.
- **Actual route persistence:** determine whether the existing enquiry API/model accepts distance and amount without schema changes; preserve compatibility if an extension is needed.
- **Google billing/quota:** confirm billing and required APIs are enabled before live testing.

## Sources

### Primary (HIGH confidence)
- [Places API (New) Autocomplete, JavaScript](https://developers.google.com/maps/documentation/javascript/place-autocomplete-new) — widget, region options, selected place details.
- [Places Autocomplete Data API](https://developers.google.com/maps/documentation/javascript/place-autocomplete-data) — suggestions, session token, `fetchFields`.
- [Routes API Compute Routes](https://developers.google.com/maps/documentation/routes/compute_route_directions) — HTTP endpoint, driving request, metric distance, duration and field mask.
- [Google Maps Platform API security best practices](https://developers.google.com/maps/api-security-best-practices) — application/API key restrictions and separating client/server usage.
- [Places API (New) Autocomplete web service](https://developers.google.com/maps/documentation/places/web-service/place-autocomplete) — India country/region bias and restriction semantics.
- [Places API (New) Place Details](https://developers.google.com/maps/documentation/places/web-service/place-details) — selected-place fields and field masks.

### Secondary (MEDIUM confidence)
- Existing repository code: `components/TaxiQuoteForm.tsx`, `models/Vehicle.ts`, `components/admin/VehicleForm.tsx`, `app/api/vehicles/route.ts`, and `app/api/enquiry/route.ts`.

---
*Research completed: 2026-11-28*
*Ready for roadmap: yes*
