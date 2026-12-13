# Roadmap: SV Tour & Travels

## Overview

Deliver the Google Maps quote enhancement as one end-to-end vertical slice in the existing booking form: selected Indian Places endpoints and GPS/swap interactions feed a server-side Google Routes request, a tariff-based estimate, and the unchanged enquiry/WhatsApp journey. Preserve existing pricing decisions, visual behavior, APIs, and unrelated site areas.

## Phases

**Phase Numbering:**
- Integer phases (1, 2, 3): Planned milestone work
- Decimal phases (2.1, 2.2): Urgent insertions (marked with INSERTED)

Decimal phases appear between their surrounding integers in numeric order.

- [ ] **Phase 1: Google Maps Quote Integration** - Replace the quote flow's legacy location/routing behavior with verified Places and Routes integration while preserving pricing and booking behavior.

## Phase Details

### Phase 1: Google Maps Quote Integration
**Goal**: Customers can select valid trip locations, receive a real Google driving route and transparent configured fare, and complete the existing booking handoff without disrupting the rest of the site.
**Depends on**: Nothing (first phase)
**Requirements**: LOC-01, LOC-02, LOC-03, LOC-04, LOC-05, LOC-06, ROUTE-01, ROUTE-02, ROUTE-03, ROUTE-04, FARE-01, FARE-02, FARE-03, FARE-04, FARE-05, BOOK-01, UX-01, SEC-01, TEST-01, TEST-02
**Success Criteria** (what must be TRUE):
  1. Customers can select readable pickup and drop Places with valid coordinates across supported Indian destinations, use GPS for pickup or swap endpoints, and see an edited/unselected endpoint invalidate its previous selection and route.
  2. For the current valid endpoint pair, the quote displays Google Routes' actual driving distance and duration; loading, invalid/unroutable, and provider-error states never show a fallback route or stale result, and duplicate or late responses cannot replace the current pair. Successful live Places and Routes API requests are verified with configured credentials.
  3. With a successful route and active vehicle, customers see actual route distance separately from billed distance and a fare breakdown using the existing 130 km minimum, existing rounding, configured one-way rate and one-time allowance (zero/missing values are zero), for both trip types; unconfigured extra charges are clearly identified as extra.
  4. Quote progression and booking submission are unavailable until the current endpoint pair has a successful route; one-way/round-trip controls, return-date behavior, vehicle selection, enquiry submission, and WhatsApp handoff continue to work with the displayed quote and fare.
  5. Focused verification covers both autocomplete inputs, GPS success and failure outcomes, text invalidation, swapping, route/API failures and real route metrics, fare/minimum and both trip types, mobile presentation, and enquiry/WhatsApp regression; browser credentials are appropriately referrer/API-restricted and the Routes credential remains server-only and absent from client bundles.
**Plans**: 3 plans
**Plan List**:
- [ ] 01-01-PLAN.md — Route-and-fare tracer through Places and server-side Routes
- [ ] 01-02-PLAN.md — GPS, swap, and configured transparent fare behavior
- [ ] 01-03-PLAN.md — Booking regression and live credential/API sign-off
**UI hint**: yes

## Progress

| Phase | Plans Complete | Status | Completed |
|-------|----------------|--------|-----------|
| 1. Google Maps Quote Integration | 0/TBD | Not started | - |
