---
status: blocked
trigger: "Fix the Google Routes API HTTP 502 error in the existing SVTours project."
created: 2026-12-05
updated: 2026-12-05
---

# Debug Session: Google Routes API 502

## Symptoms

- Expected: The existing `/api/maps/route` endpoint returns a real Google driving route for Madurai to Kodaikanal with distance in meters converted to kilometres.
- Actual: Browser verification reports Places autocomplete and GetPlace succeed with HTTP 200, but `/api/maps/route` returns HTTP 502.
- Error: Google responds with HTTP 403 `PERMISSION_DENIED`; the old route handler returned a generic 502 and logged only the status, hiding the provider reason.
- Timeline: Reported 2026-12-05; no prior successful Routes call established in this session.
- Reproduction: Select Madurai as origin and Kodaikanal as destination in the existing quote form and observe the POST `/api/maps/route`.

## Current Focus

- hypothesis: Google rejects the configured server key/project for `routes.googleapis.com`; the existing handler obscured the service-access denial.
- test: Reproduced through the quote form and a real upstream `computeRoutes` request; checked `.env.local` loading, separate server/browser keys, request body, and restarted development-server logs.
- expecting: Google returns route distance and duration once Routes API access is enabled for the server key's project.
- next_action: Verify that the change was made to the Google Cloud project/key used by `GOOGLE_MAPS_ROUTES_API_KEY`, enable Routes API, allow `routes.googleapis.com` in API restrictions, then rerun the browser route test after access propagates.

## Evidence

- timestamp: 2026-12-05 — `.planning/STATE.md` confirms Phase 1, Google Maps Quote Integration; the configured-key and real Routes success checks are active blockers.
- timestamp: 2026-12-05 — `GOOGLE_MAPS_ROUTES_API_KEY` is assigned a non-empty value in `.env.local`; the secret value was not printed.
- timestamp: 2026-12-05 — Next.js dev startup reports `.env.local`; `@next/env` sees a non-empty server key distinct from the browser key. No key values were printed.
- timestamp: 2026-12-05 — Browser-selected Madurai → Kodaikanal request body was `origin {lat: 9.9252007, lng: 78.1197754}` and `destination {lat: 10.2391086, lng: 77.4977456}`. Place IDs are kept in frontend selection state for selection/pair tracking; the Routes request correctly sends validated coordinates, which Routes API accepts.
- timestamp: 2026-12-05 — Sent POST to `https://routes.googleapis.com/directions/v2:computeRoutes` with `Content-Type: application/json`, `X-Goog-Api-Key`, field mask `routes.distanceMeters,routes.duration`, and origin/destination `location.latLng`, `travelMode: DRIVE`, `units: METRIC`, `languageCode: en-IN`.
- timestamp: 2026-12-05 — Real Google response: HTTP 403, `PERMISSION_DENIED`, `google.rpc.ErrorInfo.reason=ACCESS_DENIED`, `domain=googleapis.com`, `service=routes.googleapis.com`, message `Permission denied on the service.` This does not distinguish a disabled Routes API from an API-restricted key.
- timestamp: 2026-12-05 — Restarted Next dev server on port 3000; fresh server logs show `httpStatus: 403`, `providerStatus: PERMISSION_DENIED`, `providerMessage: Permission denied on the service.` Its local API response remains HTTP 502 because the upstream provider denied access.
- timestamp: 2026-12-05 — Updated the route handler to log safe provider status/message and surface an actionable access-denied message without exposing key material. Browser retest after restart displayed the denial; no route distance is available until cloud access is corrected.
- timestamp: 2026-12-05 — `node node_modules/typescript/bin/tsc --noEmit` passed. The standalone appmod browser launcher lacked its Chromium executable; the integrated browser was used successfully for the form and API retests.
- timestamp: 2026-12-05 — After the user reported updating Google Cloud access, the browser Retry action and a fresh direct computeRoutes request still returned HTTP 403 `PERMISSION_DENIED`, reason `ACCESS_DENIED`, service `routes.googleapis.com`; distance and duration remain unavailable. Confirm the change targets the project/key configured in `.env.local` and allow propagation before retrying.
- timestamp: 2026-12-05 — After the user verified the project/key and settings, browser Retry again sent the same selected coordinates and returned HTTP 502 with upstream HTTP 403 `PERMISSION_DENIED`; the UI continues to show the actionable service-access error.
- timestamp: 2026-12-05 — Confirmed `.planning/STATE.md` sets the active focus to Phase 1 — Google Maps Quote Integration; the reported route 502 is in scope. Updated this checkpoint before further investigation.

## Eliminated

## Resolution

- root_cause: Google denies service access for `routes.googleapis.com` with HTTP 403 `PERMISSION_DENIED` / `ACCESS_DENIED`. The route request contract and selected coordinates are valid, and the server key is loaded, so this is a Google Cloud service/key authorization configuration blocker, not a missing environment variable or malformed frontend payload. The current response cannot tell whether Routes API is disabled or excluded by key API restrictions.
- fix: The local handler now exposes a safe, actionable error and logs provider status/message rather than masking the cause behind a generic error. A real distance fix requires enabling Routes API and allowing it for the server key in Google Cloud.
- verification: TypeScript check passed. Browser retest after the reported Google Cloud update still receives HTTP 502 from the app because Google returns 403; no mock or fallback was used, and no distance was calculated.
- files_changed: app/api/maps/route/route.ts
