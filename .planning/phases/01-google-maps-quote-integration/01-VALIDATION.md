---
phase: "1"
slug: "google-maps-quote-integration"
status: draft
nyquist_compliant: false
wave_0_complete: false
created: "2026-11-28"
---

# Phase 1 — Validation Strategy

> Per-phase validation contract for feedback sampling during execution.

## Test Infrastructure

| Property | Value |
|----------|-------|
| **Framework** | No dedicated test framework found in the repository manifest |
| **Config file** | None |
| **Quick run command** | `npm.cmd run lint` |
| **Full suite command** | `npm.cmd run build` |
| **Estimated runtime** | Lint ~30 seconds; build ~2 minutes (estimates; confirm during execution) |

No separate unit-test command currently exists. Do not add a test dependency unless the implementation demonstrates that focused automated behavior tests are needed and the package choice is reviewed. Use lint/build plus the explicit manual/live checks below.

## Sampling Rate

- **After every task commit:** Run `npm.cmd run lint`.
- **After every plan wave:** Run `npm.cmd run build`.
- **Before phase verification:** Lint and build must pass, the manual matrix must be complete, and successful live Places and Routes requests must be verified.
- **Max feedback latency:** 120 seconds (target).

## Per-Task Verification Map

| Task ID | Plan | Task | Wave | Requirement | Threat Ref | Secure Behavior | Test Type | Automated Command | File Exists | Status |
|---------|------|------|------|-------------|------------|-----------------|-----------|-------------------|-------------|--------|
| 1-01-01 | 01 | Task 1: Wire selected Places to a real Routes result and configured quote | 1 | LOC-01, LOC-02, LOC-03, LOC-04 | T-01-01 | Unselected text and invalid coordinates never reach route handler | manual/live | `npm.cmd run lint` | N/A — manual | ⬜ pending |
| 1-02-01 | 02 | Task 1: Add GPS and swap interactions with visible status | 2 | LOC-05, LOC-06 | T-01-06, T-01-07 | GPS permission errors leave manual selection available; swap exchanges endpoint data | manual | `npm.cmd run lint` | N/A — manual | ⬜ pending |
| 1-01-02 | 01 | Task 2: Harden route failures and stale-response handling | 1 | ROUTE-01, ROUTE-02, ROUTE-03, ROUTE-04 | T-01-02, T-01-03, T-01-04, T-01-05 | Validate coordinates; keep server key private; clear stale results; no fallback fare | manual/live/fault | `npm.cmd run lint` | N/A — manual | ⬜ pending |
| 1-02-02 | 02 | Task 2: Make one consistent actual-route and configured-fare model | 2 | FARE-01, FARE-02, FARE-03, FARE-04, FARE-05 | T-01-08, T-01-09 | Derive one quote from configured rates; missing/zero rates remain zero | manual/arithmetic | `npm.cmd run build` | N/A — manual | ⬜ pending |
| 1-03-01 | 03 | Task 1: Preserve existing enquiry and WhatsApp booking handoff | 3 | BOOK-01 | T-01-10 | Keep enquiry and WhatsApp behavior; route-gate existing booking submission | manual/regression | `npm.cmd run build` | N/A — manual | ⬜ pending |
| 1-03-02 | 03 | Task 2: Complete live Places/Routes, security, and browser matrix sign-off | 3 | UX-01, SEC-01, TEST-01, TEST-02 | T-01-11, T-01-12, T-01-13 | Responsive UI remains usable; browser key is referrer/API-restricted; Routes key is server-only and API-restricted | security/live/manual | `npm.cmd run build` | N/A — manual | ⬜ pending |

*Status: ⬜ pending · ✅ green · ❌ red · ⚠️ flaky*

## Wave 0 Requirements

- [ ] Configure a separate server-only Routes key in the local environment using the implementation's documented variable name; do not print or commit the secret.
- [ ] Confirm Google Maps JavaScript API, Places API (New), Routes API, billing, and quotas are enabled for the intended Cloud project.
- [ ] No new test framework is assumed; use existing lint/build commands and the manual/live matrix below.

## Manual-Only Verifications

| Behavior | Requirement | Why Manual | Test Instructions |
|----------|-------------|------------|-------------------|
| Pickup and drop suggestions | LOC-01, LOC-02, LOC-03 | Requires the live Google Places API and valid restricted browser key | Search and select locations in Tamil Nadu, Puducherry, Kerala, Karnataka, Andhra Pradesh, and another Indian location; verify readable selected address and coordinates. |
| Text invalidation | LOC-04 | Requires browser interaction and observation of current route state | Select a place, edit its text without choosing a suggestion, and verify route, fare, and progression are invalidated. |
| GPS states | LOC-05 | Browser permission and device geolocation are environment-controlled | Test permission granted, denied, unavailable, and timeout; verify manual selection remains usable. |
| Swap behavior | LOC-06 | Requires selecting two live Places and observing the new route | Select both endpoints, swap them, and verify labels/coordinates exchange and the route corresponds to the new ordered pair. |
| Route distance/time and failures | ROUTE-01, ROUTE-02, ROUTE-04, TEST-02 | Requires live Google Routes calls and simulated provider/network errors | Verify actual returned distance and duration; test invalid endpoints, provider errors, and network failure; no stale/static fare may appear and submission remains blocked. |
| Duplicate/stale route handling | ROUTE-03 | Requires throttled requests/rapid interaction | Rapidly select, edit, and swap endpoints while requests are in flight; confirm only current endpoints can update UI and duplicates are avoided. |
| Fare and trip semantics | FARE-01, FARE-02, FARE-03, FARE-04, FARE-05 | Requires configured vehicle tariffs and comparison with displayed/submitted values | Test rates/allowances that are positive, zero, or missing; routes below/above 130 km; check one-way and round-trip both use one route, configured one-way rate, and one allowance; verify extras are disclosed without invented amounts. |
| Existing booking and WhatsApp | BOOK-01 | Requires the working enquiry backend and browser popup behavior | Submit valid one-way and round-trip enquiries; verify existing fields/payload, success state, WhatsApp message, and new-tab handoff. |
| Mobile layout and animations | UX-01 | Requires viewport and visual interaction | Verify narrow/mobile and desktop widths; inspect dropdown, GPS/swap controls, route result and fare while confirming existing theme and animations remain. |
| Credential restrictions and exposure | SEC-01 | Requires Google Cloud Console configuration and built-client/network inspection | Confirm browser key has website HTTP referrer and API restrictions; Routes key is server-only and Routes-API restricted; search built client output/network for absence of the server key. |

## Validation Sign-Off

- [ ] All plan tasks have runnable automated verification or explicit manual verification.
- [ ] Sampling continuity: no 3 consecutive tasks without automated lint/build verification.
- [ ] Wave 0 environment prerequisites are satisfied.
- [ ] No watch-mode flags.
- [ ] Feedback latency remains within 120 seconds where practical.
- [ ] `nyquist_compliant: true` set only after verification evidence is complete.

**Approval:** pending
