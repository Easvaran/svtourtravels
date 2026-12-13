<user_constraints>
## User Constraints (from CONTEXT.md)

Source: copied verbatim from `.planning/phases/01-google-maps-quote-integration/01-CONTEXT.md` [CITED: .planning/phases/01-google-maps-quote-integration/01-CONTEXT.md]

### Locked Decisions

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

### Deferred Ideas (OUT OF SCOPE)
- Separate configured round-trip rates and return-leg routes/distance/duration.
- Automated toll, state permit, parking, waiting-time or other extra-charge estimates.
- Website redesign, routes, models, or unrelated API changes.
</user_constraints>

<phase_requirements>
## Phase Requirements

Descriptions below are copied verbatim from `.planning/REQUIREMENTS.md` [CITED: .planning/REQUIREMENTS.md].

| ID | Description | Research Support |
|----|-------------|------------------|
| LOC-01 | Customer can enter a pickup location and select a Google Places API (New) suggestion that displays a readable locality/address and stores its coordinates. | Places Data API prediction→Place selection and `fetchFields`; custom suggestion list pattern below. [CITED: https://developers.google.com/maps/documentation/javascript/place-autocomplete-data] |
| LOC-02 | Customer can enter a drop location and select a Google Places API (New) suggestion that displays a readable locality/address and stores its coordinates. | Same selection flow, independent field/session token per field. [CITED: https://developers.google.com/maps/documentation/javascript/place-autocomplete-data] |
| LOC-03 | Autocomplete prioritizes valid Indian locations, including Tamil Nadu, Puducherry, Kerala, Karnataka, Andhra Pradesh, and other Indian destinations, without imposing a single-city restriction. | Use India as a region preference rather than a city `locationRestriction`; the distinction between bias and restriction is documented. `"in"` as the region value remains an assumption to verify. [CITED: https://developers.google.com/maps/documentation/javascript/reference/autocomplete-data] [ASSUMED] |
| LOC-04 | Editing either location invalidates its previous selection and any route derived from it; unselected typed text cannot be used for a quote or route. | Keep input strings separate from selected coordinate objects; clear route state on every text edit. [ASSUMED] |
| LOC-05 | Customer can request browser current location for pickup; permission denial, unavailable position, timeout, and invalid coordinates are handled without blocking manual entry. | Geolocation button/error states, with manual place entry remaining available. [ASSUMED] |
| LOC-06 | Customer can swap selected pickup and drop, preserving labels and coordinates and refreshing the route for the swapped pair. | Swap full selected endpoint objects, then let the pair-keyed route effect recalculate. [ASSUMED] |
| ROUTE-01 | When both endpoints are selected and valid, the application calls Google Routes API for a driving route and displays the actual returned road distance in kilometres and estimated duration. | Routes API v2 `computeRoutes`, `DRIVE`, `routes.distanceMeters`, and `routes.duration`. [CITED: https://developers.google.com/maps/documentation/routes/compute_route_directions] |
| ROUTE-02 | Route calculation shows loading and useful error states; invalid/unroutable endpoints or API failure never produce a default or straight-line distance. | Treat non-success responses or missing route fields as failures; Google documents structured HTTP/API errors. [CITED: https://developers.google.com/maps/documentation/routes/handle-errors] |
| ROUTE-03 | Route requests are deduplicated and stale responses cannot replace results for changed endpoints; location edits and swaps update the route. | Coordinate-pair identity, in-flight deduplication, and request-generation guard. [ASSUMED] |
| ROUTE-04 | Quote progression and booking submission require a successful route for the current endpoint pair. | Check route success and current endpoint identity at both step transition and final submit. [ASSUMED] |
| FARE-01 | Fare estimate uses active selected-vehicle configured `oneWayPrice` per km and configured `oneWayBeta` allowance, with zero or missing values treated as ₹0 and no hardcoded vehicle-price fallback. | Existing model fields default to zero; existing component currently has a ₹400 fallback that must be removed. [VERIFIED: models/Vehicle.ts:13-15; components/TaxiQuoteForm.tsx:211-213] |
| FARE-02 | Fare billing uses the existing 130 km minimum and existing distance rounding; the fare breakdown shows billed distance, configured rate, configured one-time allowance, and total. | Existing distance transform uses `Math.ceil` and 130-km minimum; existing charge uses `Math.round`. [VERIFIED: components/TaxiQuoteForm.tsx:105-108,211-213] |
| FARE-03 | The route result displays actual Google distance/duration while the fare summary displays billable distance; recalculation occurs when route or selected vehicle changes without unnecessary Routes calls. | Keep route response separate from a pure local fare derivation. [CITED: https://developers.google.com/maps/documentation/routes/compute_route_directions] [ASSUMED] |
| FARE-04 | One-way and round-trip retain the existing single pickup-to-drop leg, one-way rate/allowance, one-time allowance, and fare calculation; do not apply separate round-trip rates or double distance/duration. | Existing form calculates from `oneWayPrice`/`oneWayBeta`; user decision locks one leg. [VERIFIED: components/TaxiQuoteForm.tsx:211-213] |
| FARE-05 | The UI clearly states that toll, permit, parking, waiting, and other unconfigured actual charges are extra; it does not invent amounts. | Preserve/extend the existing extra-charges note without numeric estimates. [VERIFIED: components/TaxiQuoteForm.tsx:258,633-638] |
| BOOK-01 | Existing booking fields, one-way/round-trip controls, return-date behavior, vehicle selection, enquiry submission, and WhatsApp booking handoff continue to work with the calculated route/fare. | Keep the current form component and `/api/enquiry` contract; regression checks below. [VERIFIED: components/TaxiQuoteForm.tsx:143-174,211-262; app/api/enquiry/route.ts:25-54] |
| UX-01 | Location suggestions, GPS, swap, route result, errors, and fare estimate fit the existing visual theme, responsive layout, typography, and animations without navbar/homepage redesign. | Extend current `TaxiQuoteForm`/Tailwind/Framer Motion presentation; avoid site-wide changes. [VERIFIED: components/TaxiQuoteForm.tsx:2-7,276-280] |
| SEC-01 | Google Maps JavaScript/browser credentials are restricted to website HTTP referrers and required browser APIs; the Routes server credential is stored in a server-only environment variable, not exposed to client bundles, and restricted to required APIs. | Separate browser/server keys, restrict each by application and API; never use a `NEXT_PUBLIC_` prefix for the server key. [CITED: https://developers.google.com/maps/api-security-best-practices] [CITED: https://nextjs.org/docs/14/app/building-your-application/configuring/environment-variables] |
| TEST-01 | Focused automated/manual checks cover both autocomplete fields, selected coordinates and text invalidation, GPS outcomes, swapping, real route distance/duration, vehicle fare/minimum, both trip types, mobile UI, route/API failures, and existing enquiry/WhatsApp flow. | No dedicated test runner is present in the inspected project manifest; use build/lint plus the manual matrix unless planning adds and audits a test runner. [VERIFIED: package.json:5-10] |
| TEST-02 | Successful real Google Places and Routes API requests are verified using configured credentials before the feature is reported complete; missing credentials or failed live calls are reported as incomplete. | Browser key name is already referenced in client code; local probe found no server Routes credential under the candidate names checked. Live calls were not made during this research. [VERIFIED: components/TaxiQuoteForm.tsx:71; local environment name/presence probe] |
</phase_requirements>

# Phase 1: Google Maps Quote Integration — Research

**Researched:** 2026-11-28  
**Domain:** Next.js 14 client-side Places Autocomplete (New), server-side Google Routes API v2, quote/fare compatibility  
**Confidence:** LOW for external API guidance because the required confidence classifier returns LOW for `webfetch`, including `--verified`; in-repo facts below were read directly and line-anchored. [VERIFIED: gsd-tools classify-confidence --provider webfetch --verified]

## Summary

This is a narrow brownfield integration in the existing quote form, not a site rebuild. Preserve the current form and the `/api/enquiry` and WhatsApp handoffs; replace only the legacy Maps location/routing implementation and unify fare derivation. Existing source confirms the form currently loads the legacy Places Autocomplete and Distance Matrix services, starts at a static distance, and applies a configured one-way per-kilometre rate with a hard-coded allowance fallback. [VERIFIED: components/TaxiQuoteForm.tsx:60-108,211-262]

Use the Google Maps JavaScript Places library's Autocomplete Data API (New) to create a custom-themed suggestion list, and a small Next.js App Router `POST` Route Handler to call Routes API v2 `computeRoutes` using selected coordinates and a server-only key. The Routes API requires a field mask; request only `routes.distanceMeters,routes.duration`. Derive the billable distance and estimate locally from a successful current route plus the active vehicle's configured `oneWayPrice` and `oneWayBeta`; no new database model or package is needed for the planned data flow. [CITED: https://developers.google.com/maps/documentation/javascript/place-autocomplete-data] [CITED: https://developers.google.com/maps/documentation/routes/compute_route_directions] [CITED: https://developers.google.com/maps/documentation/routes/choose_fields] [VERIFIED: package.json:11-42]

**Primary recommendation:** Keep implementation in `components/TaxiQuoteForm.tsx` plus one focused `app/api/maps/route/route.ts` Route Handler, maintain selected endpoint objects independently from typed text, gate the quote on a route matching the current endpoint pair, and calculate the fare in one shared local derivation. The suggested new API path follows existing App Router conventions; it is a recommended addition, not an existing file. [VERIFIED: components/TaxiQuoteForm.tsx:15-18,53-63; app/api/vehicles/route.ts:1-17] [CITED: https://nextjs.org/docs/14/app/building-your-application/routing/route-handlers] [ASSUMED]

## Architectural Responsibility Map

| Capability | Primary Tier | Secondary Tier | Rationale |
|------------|-------------|----------------|-----------|
| Custom Places suggestions, selected labels/coordinates, GPS, swap | Browser / Client | Google Maps JavaScript Places API | The quote form owns the visible fields; Places provides predictions and selected Place data. [VERIFIED: components/TaxiQuoteForm.tsx:1-7,317-343] [CITED: https://developers.google.com/maps/documentation/javascript/place-autocomplete-data] |
| Driving route distance and duration | API / Backend | Google Routes API v2 | Route calls and the Routes credential belong behind an application server boundary; Google exposes `computeRoutes` over HTTPS. [CITED: https://developers.google.com/maps/documentation/routes/compute_route_directions] [CITED: https://nextjs.org/docs/14/app/building-your-application/routing/route-handlers] |
| Billable distance and vehicle fare breakdown | Browser / Client | Existing vehicle tariff API | Fare changes with route and vehicle selection but must not trigger another Routes request. Active vehicles/tariffs are already loaded by the current component. [VERIFIED: components/TaxiQuoteForm.tsx:140-150,211-213] |
| Persisted enquiry and WhatsApp handoff | API / Backend and Browser / Client | Existing `/api/enquiry` and WhatsApp link | Preserve the current request contract and client handoff; avoid unrelated schema/API changes. [VERIFIED: components/TaxiQuoteForm.tsx:227-262; app/api/enquiry/route.ts:25-54] |

## Standard Stack

### Core

| Library / Service | Version | Purpose | Why Standard |
|-------------------|---------|---------|--------------|
| Next.js App Router | Existing declared range `^14.2.3` | Existing client form plus server Route Handler | The repository already uses App Router `app/api/.../route.ts` handlers and the requested change is a bounded addition. [VERIFIED: package.json:22; app/api/vehicles/route.ts:1-17] |
| React | Existing declared range `^18` | Quote form UI/state | Already used in the client component. [VERIFIED: package.json:27; components/TaxiQuoteForm.tsx:1-3] |
| TypeScript | Existing declared range `^5` | Route request/response and UI state types | Already part of the project; no added runtime package is indicated. [VERIFIED: package.json:41] |
| Google Maps JavaScript API — Places library / Autocomplete Data API (New) | Current documented API | Prediction sessions, place selection, address and coordinates | Supports programmatic predictions and custom UI control; each completed selection can fetch only necessary fields. [CITED: https://developers.google.com/maps/documentation/javascript/place-autocomplete-data] |
| Google Maps Routes API | v2 | Server-side driving route with road distance and duration | `computeRoutes` provides route-level meters and duration fields from selected coordinates. [CITED: https://developers.google.com/maps/documentation/routes/compute_route_directions] |

### Supporting

| Library / Service | Version | Purpose | When to Use |
|-------------------|---------|---------|-------------|
| Browser `navigator.geolocation` | Browser API | Pickup current-location coordinates | Only after explicit user action; retain manual input when permission is denied or location is unavailable. [ASSUMED] |
| Existing `fetch` / Web Request APIs | Runtime APIs | Call same-origin route handler, then Google Routes upstream from server | No third-party HTTP client is required for a JSON POST. [CITED: https://nextjs.org/docs/14/app/building-your-application/routing/route-handlers] |
| Existing Tailwind CSS and Framer Motion | Existing project dependencies | Preserve current component styling, responsive form, and animation | Integrate the suggestion/error/route UI within the existing quote card rather than redesigning other site sections. [VERIFIED: package.json:19,40; components/TaxiQuoteForm.tsx:2-7,276-280] |

### Alternatives Considered

| Instead of | Could Use | Tradeoff |
|------------|-----------|----------|
| Places Autocomplete Data API (New) with custom list | Google `PlaceAutocompleteElement` widget | The widget provides a complete Google-managed input/prediction UI; the Data API is the better fit for matching the existing bespoke form design and accessible custom dropdown. Use the Data API for this phase. [CITED: https://developers.google.com/maps/documentation/javascript/place-autocomplete-new] [CITED: https://developers.google.com/maps/documentation/javascript/place-autocomplete-data] |
| Server Route Handler to call Routes API | Direct browser call with a server credential | Do not do this: it would expose the Routes key to client code and conflict with locked key separation. [CITED: https://developers.google.com/maps/api-security-best-practices] |
| Google Routes road distance | Haversine, fixed default, legacy Distance Matrix | Do not use these as quote distance; user decisions explicitly require Routes API and no fabricated fallback. [CITED: .planning/phases/01-google-maps-quote-integration/01-CONTEXT.md] |

**Installation:** No new npm package is recommended. The Maps JavaScript API is loaded as a Google service, while Routes can be called using server-side `fetch`; keep the installed stack unchanged. [VERIFIED: package.json:11-42] [CITED: https://developers.google.com/maps/documentation/javascript/place-autocomplete-data] [CITED: https://developers.google.com/maps/documentation/routes/compute_route_directions]

**Version verification:** Existing application package ranges were read from `package.json`; no external npm package is proposed, so the package-legitimacy gate and registry install checks are not triggered. Google API version/fields are cited to current official API docs. [VERIFIED: package.json:11-42] [CITED: https://developers.google.com/maps/documentation/routes/compute_route_directions]

## Architecture Patterns

### System Architecture Diagram

```text
Customer types pickup/drop
        |
        v
TaxiQuoteForm (client) ----> Places Autocomplete Data API (New)
        |                     predictions + Place.fetchFields
        |<-------------------- readable label + selected coordinates
        |
        +---- GPS button --> Browser Geolocation
        |                     coordinates + "Current location" label
        |
        | selected coordinate pair only
        v
Same-origin POST Route Handler (server)
        | validates lat/lng; reads server-only key
        v
Google Routes API v2 computeRoutes (DRIVE)
        | routes.distanceMeters + routes.duration
        v
Route state keyed to endpoint pair
        |
        +----> UI: actual Google distance / estimated duration
        |
        +----> local fare derivation <---- active vehicle tariff
                   |
                   +----> billable km + rate + one-time allowance + total
                                 |
                                 +----> existing enquiry API
                                 +----> existing WhatsApp handoff
```

Google documents the Places selection/session flow and Routes request/field-mask flow; the rest of the diagram follows the existing form→enquiry flow and the user’s locked constraints. [CITED: https://developers.google.com/maps/documentation/javascript/place-autocomplete-data] [CITED: https://developers.google.com/maps/documentation/routes/compute_route_directions] [VERIFIED: components/TaxiQuoteForm.tsx:211-262]

### Recommended Project Structure

```text
components/
└── TaxiQuoteForm.tsx          # Existing form: input state, custom suggestions, GPS/swap, route/fare UI
app/api/
└── maps/route/route.ts        # Proposed POST handler: validate coordinate pair and proxy Routes API
```

`components/TaxiQuoteForm.tsx` already owns the quote workflow, and App Router Route Handlers are defined in nested `app/**/route.ts` files. The new route path is a proposal, not an existing discrete repository path. [VERIFIED: components/TaxiQuoteForm.tsx:15-18; app/api/vehicles/route.ts:1-17] [CITED: https://nextjs.org/docs/14/app/building-your-application/routing/route-handlers] [ASSUMED]

### Pattern 1: Places custom suggestions and session lifecycle

**What:** Load the `"places"` library once, fetch predictions for typed input with a fresh session token, render the returned prediction text in an accessible list, convert the chosen prediction to a `Place`, and fetch only `formattedAddress` and `location`. The selection ends that autocomplete session; create a new token for the next search session. [CITED: https://developers.google.com/maps/documentation/javascript/place-autocomplete-data] [CITED: https://developers.google.com/maps/documentation/javascript/reference/autocomplete-data]

**When to use:** Both pickup and drop fields need selection, readable text, and exact endpoint coordinates inside the existing design. [CITED: .planning/phases/01-google-maps-quote-integration/01-CONTEXT.md]

**India coverage:** Prefer an India region-ranking hint and omit a city-level geographic restriction. Google distinguishes `region` (formatting/ranking influence; not a hard restriction) from `includedRegionCodes`/`locationRestriction` (which restrict matches). The `"in"` region code is an implementation assumption to validate with live suggestions; do not claim that a region hint guarantees every desired Indian prediction. [CITED: https://developers.google.com/maps/documentation/javascript/reference/autocomplete-data] [CITED: https://developers.google.com/maps/documentation/places/web-service/place-autocomplete] [ASSUMED]

```typescript
// Source: Google Maps JavaScript Places Autocomplete Data API
// https://developers.google.com/maps/documentation/javascript/place-autocomplete-data
const { AutocompleteSessionToken, AutocompleteSuggestion } =
  await google.maps.importLibrary("places");

const sessionToken = new AutocompleteSessionToken();
const { suggestions } =
  await AutocompleteSuggestion.fetchAutocompleteSuggestions({
    input,
    region: "in", // [ASSUMED] India region preference; confirm against live predictions.
    sessionToken,
  });

const prediction = suggestions[0]?.placePrediction;
if (prediction) {
  const place = prediction.toPlace();
  await place.fetchFields({ fields: ["formattedAddress", "location"] });
  // Store display address and the selected Place's location together.
}
```

The request/selection method names and field-fetch sequence are shown in official docs; the India `"in"` value is explicitly unverified in this session and listed in the Assumptions Log. [CITED: https://developers.google.com/maps/documentation/javascript/place-autocomplete-data] [CITED: https://developers.google.com/maps/documentation/javascript/reference/autocomplete-data] [ASSUMED]

**Implementation guardrails:** Keep `inputText` independent from `selectedEndpoint`; on any text edit, clear that endpoint, its route and fare, and any prior selection error. Give each field's independent autocomplete activity its own current token. Debounce input and discard suggestion responses whose query no longer matches the current text. Use keyboard-operable listbox/option semantics and close on outside click/escape. These are maintainability/accessibility recommendations, not existing project contracts. [ASSUMED]

### Pattern 2: Server-side Routes API request

**What:** Send a POST from the existing client to a same-origin Route Handler. Validate both endpoint objects as finite latitude/longitude values in geographic ranges, call the fixed Google Routes API endpoint with a server-only key, `DRIVE`, metric units, and a narrow field mask, then return only the route values needed by the client. [CITED: https://developers.google.com/maps/documentation/routes/compute_route_directions] [CITED: https://developers.google.com/maps/documentation/routes/choose_fields] [ASSUMED]

**When to use:** Only after two selected Places or valid GPS/selected-place endpoints exist; typed strings alone are never sent as route locations. [CITED: .planning/phases/01-google-maps-quote-integration/01-CONTEXT.md]

```typescript
// Source: Google Routes API Compute Routes
// https://developers.google.com/maps/documentation/routes/compute_route_directions
const response = await fetch(
  "https://routes.googleapis.com/directions/v2:computeRoutes",
  {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Goog-Api-Key": serverKey,
      "X-Goog-FieldMask": "routes.distanceMeters,routes.duration",
    },
    body: JSON.stringify({
      origin: {
        location: {
          latLng: { latitude: origin.lat, longitude: origin.lng },
        },
      },
      destination: {
        location: {
          latLng: { latitude: destination.lat, longitude: destination.lng },
        },
      },
      travelMode: "DRIVE",
      units: "METRIC",
    }),
  },
);
```

The fixed endpoint, header names, route-level field paths, and request fields are in Google’s official example; `serverKey` is a placeholder for a server-only environment variable, not a literal value. [CITED: https://developers.google.com/maps/documentation/routes/compute_route_directions]

**Response contract:** Require a successful HTTP response and a route containing finite `distanceMeters` plus a parseable `duration`; treat upstream errors and malformed/missing values as failures. Google examples show structured `error.code`, `error.message`, and `error.status`, including `403 PERMISSION_DENIED` for an invalid/missing key and `400 INVALID_ARGUMENT` for missing origin/destination. Return a short safe client message rather than upstream response details or credentials. [CITED: https://developers.google.com/maps/documentation/routes/handle-errors] [ASSUMED]

**Duration decision:** `routes.duration` is a duration-valued field, with documentation examples such as `"165s"`; expose it as a human-readable Google estimate rather than substituting a locally calculated time. Traffic options affect estimated travel time. The exact traffic policy is not locked: plan a simple non-traffic-aware estimate unless product scope explicitly requires time-specific traffic, and label the result as an estimate. [CITED: https://developers.google.com/maps/documentation/routes/compute_route_directions] [CITED: https://developers.google.com/maps/documentation/routes/traffic-opt] [ASSUMED]

### Pattern 3: Route identity, state invalidation, and fare derivation

**What:** Derive a stable endpoint-pair identity from the selected numeric coordinates. Clear route state immediately when either selected endpoint changes; issue one route request for a new valid pair; associate its result with that pair and ignore/abort responses if the latest pair no longer matches. Deduplicate identical in-flight pair requests. [ASSUMED]

Use route state statuses such as idle/loading/success/error (new internal implementation values; not existing repo enums). Show actual route distance/time only for the matching successful pair. Gate both step progression and final submission on the current successful pair; vehicle-only selection changes recalculate fare locally and do not request a route. [ASSUMED]

The current form applies `Math.ceil` to route kilometres, then `Math.max` with 130; fare charge is `Math.round(distance * rate)` and adds the allowance. Recommended derivation: billableKm = `max(130, ceil(distanceMeters / 1000))`; charge = `round(billableKm * oneWayPrice)`; total = charge + normalized oneWayBeta. This preserves current distance treatment while honoring the locked zero-allowance rule. [VERIFIED: components/TaxiQuoteForm.tsx:105-108,211-213] [CITED: .planning/phases/01-google-maps-quote-integration/01-CONTEXT.md]

Calculate this once and reuse the exact quote object in vehicle cards, summary, enquiry payload, and WhatsApp message; do not repeat inline arithmetic in four render/submit locations. Keep actual Google route km/time visually distinct from rounded/billable km. [VERIFIED: components/TaxiQuoteForm.tsx:496,590-606,698-704] [ASSUMED]

### Existing Source Anchors (read this session)

The following exact source excerpts make the discrete values checkable:

- Static initial distance and current legacy script: [VERIFIED: `components/TaxiQuoteForm.tsx:60-71`]  
  `const [distance, setDistance] = useState<number>(158); // Default distance`  
  `script.src = \`https://maps.googleapis.com/maps/api/js?key=${process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY}&libraries=places\`;`
- Legacy APIs and distance rounding: [VERIFIED: `components/TaxiQuoteForm.tsx:87-108`]  
  `const pickupAutocomplete = new window.google.maps.places.Autocomplete(pickupInputRef.current);`  
  `const service = new window.google.maps.DistanceMatrixService();`  
  `setDistance(Math.max(130, Math.ceil(distanceInKm)));`
- Current fare and fallback: [VERIFIED: `components/TaxiQuoteForm.tsx:211-213`]  
  `const distanceCharge = Math.round(distance * (selectedVehicle?.oneWayPrice || 0));`  
  `const driverBeta = selectedVehicle?.oneWayBeta || 400;`  
  `const totalAmount = distanceCharge + driverBeta;`
- Vehicle config source and active-status enum: [VERIFIED: `models/Vehicle.ts:13-15,21-23`]  
  `oneWayPrice: { type: Number, default: 0 },`  
  `oneWayBeta: { type: Number, default: 0 },`  
  `enum: ["active", "inactive", "deleted"],`
- Current form filters vehicles using the active state and preserves round-trip return date: [VERIFIED: `components/TaxiQuoteForm.tsx:143-144,174`]  
  `const activeVehicles = data.filter((v: any) => v.status === "active");`  
  `if (tripType === "round-trip" && !formData.returnDate) newErrors.returnDate = "Return date is required";`
- Current enquiry API requires these fields and defaults trip type/return date: [VERIFIED: `app/api/enquiry/route.ts:25-26,41-42`]  
  `const requiredFields = ['name', 'phone', 'destination', 'travelDate'];`  
  `tripType: body.tripType || "one-way",`  
  `returnDate: body.returnDate || "",`
- Current enquiry schema persists `totalAmount` and `message`, but does not declare route-distance/coordinate fields: [VERIFIED: `models/Enquiry.ts:1-31`]  
  `message: { type: String },`  
  `totalAmount: { type: Number, default: 0 },`  
  `paidAmount: { type: Number, default: 0 },`  
  `remainingAmount: { type: Number, default: 0 },`
- Existing package versions and scripts: [VERIFIED: `package.json:5-10,22,27,41`]  
  `"build": "node node_modules/next/dist/bin/next build",`  
  `"lint": "next lint"`  
  `"next": "^14.2.3",`  
  `"react": "^18",`  
  `"typescript": "^5"`

**Compatibility consequence:** The form currently includes `distance` in the POST body, but the inspected API explicitly constructs the `Enquiry` from selected fields and the model has no `distance`/coordinates properties. Preserve current `totalAmount`/`message` behavior; do not add persistent route fields or schema changes under this phase’s scope. If persistence of route km/coordinates becomes a requirement, it is a separate scope decision rather than an implicit implementation detail. [VERIFIED: components/TaxiQuoteForm.tsx:218-229; app/api/enquiry/route.ts:33-57; models/Enquiry.ts:1-31]

### Anti-Patterns to Avoid

- **Treating text as a selected endpoint:** editing text must clear the stored place/GPS coordinates and route. [CITED: .planning/phases/01-google-maps-quote-integration/01-CONTEXT.md]
- **Passing a Routes credential through a client component or `NEXT_PUBLIC_` variable:** Next.js inlines `NEXT_PUBLIC_` values into browser JavaScript at build time. Keep Routes key server-only. [CITED: https://nextjs.org/docs/14/app/building-your-application/configuring/environment-variables]
- **Using a wildcard Routes field mask in production:** a field mask is required; Google cautions that `*` can increase latency and cost as returned data evolves. [CITED: https://developers.google.com/maps/documentation/routes/choose_fields]
- **Reusing one Places session token across pickup/drop sessions:** Google recommends a fresh unique token per session; a completed selection's `fetchFields()` concludes the session. [CITED: https://developers.google.com/maps/documentation/javascript/place-autocomplete-data]
- **Showing an old route/fare while a replacement is loading or has failed:** clear it immediately and gate progression on a successful result for the current pair. [CITED: .planning/phases/01-google-maps-quote-integration/01-CONTEXT.md]
- **Persisting route schema or modifying unrelated enquiry/admin flows:** current model and API do not persist coordinates or route distance, and user constraints exclude schema/unrelated API changes. [VERIFIED: models/Enquiry.ts:1-31; app/api/enquiry/route.ts:33-57] [CITED: .planning/phases/01-google-maps-quote-integration/01-CONTEXT.md]

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| Place matching and readable suggestions | String/geocoder matching or a custom geographic index | Google Places Autocomplete Data API (New) | It provides official prediction and selected-place details/session behavior. [CITED: https://developers.google.com/maps/documentation/javascript/place-autocomplete-data] |
| Road network distance/time | Haversine calculation, static mileage, or Distance Matrix in the new flow | Google Routes API v2 `computeRoutes` | Routes returns driving route distance/duration; straight-line distance is not the requested road route. [CITED: https://developers.google.com/maps/documentation/routes/compute_route_directions] [CITED: .planning/phases/01-google-maps-quote-integration/01-CONTEXT.md] |
| Fare value synchronization | Separate formulas in vehicle cards, summary, POST body, and WhatsApp | One local quote derivation shared by all displays/outputs | Current component repeats the calculation and fallback in multiple locations. [VERIFIED: components/TaxiQuoteForm.tsx:211-213,496,590-606,704] |
| Route request security | Client-side Routes API calls using the server key | Same-origin Next.js Route Handler and server-only key | Google recommends application/API restrictions; Next server-only variables are not exposed to the browser. [CITED: https://developers.google.com/maps/api-security-best-practices] [CITED: https://nextjs.org/docs/14/app/building-your-application/configuring/environment-variables] |

**Key insight:** The hard part is state integrity, not distance arithmetic: only selected coordinate pairs can route; stale async work must not restore an invalid quote; and one quote calculation must feed every visible and submitted amount. [CITED: .planning/phases/01-google-maps-quote-integration/01-CONTEXT.md] [ASSUMED]

## Common Pitfalls

### Pitfall 1: Next.js exposes a secret due to environment prefix
**What goes wrong:** Routes key appears in browser JavaScript or source map.  
**Why it happens:** `NEXT_PUBLIC_` environment values are inlined into the client bundle at build time.  
**How to avoid:** Use existing public Maps key only for browser APIs, and a separate unprefixed environment variable read exclusively inside the server handler. [CITED: https://nextjs.org/docs/14/app/building-your-application/configuring/environment-variables] [CITED: https://developers.google.com/maps/api-security-best-practices]  
**Warning signs:** Server key appears in `components/**`, client modules, network payloads, or browser bundle. [ASSUMED]

### Pitfall 2: Strict country/city bias unexpectedly hides a valid Indian destination
**What goes wrong:** Users cannot select valid destinations outside an over-restrictive city/viewport.  
**Why it happens:** Google distinguishes region ranking/bias from result restriction; `locationRestriction` and `includedRegionCodes` exclude outside matches.  
**How to avoid:** Avoid single-city restrictions; use an India region preference and validate the cross-state acceptance cases. Confirm behavior against live results before completion. [CITED: https://developers.google.com/maps/documentation/javascript/reference/autocomplete-data] [CITED: https://developers.google.com/maps/documentation/places/web-service/place-autocomplete] [ASSUMED]  
**Warning signs:** Tamil Nadu works but Puducherry/Kerala/Karnataka/Andhra Pradesh or another Indian destination does not appear. [CITED: .planning/REQUIREMENTS.md]

### Pitfall 3: Selection session handling or UI state races
**What goes wrong:** A prior prediction wins after later typing, a typed string still carries coordinates from an old selection, or autocomplete billing session boundaries are lost.  
**Why it happens:** Input text, selection details, and async prediction responses are conflated.  
**How to avoid:** Separate typed text from selected endpoint; use fresh unique Places session tokens; ignore predictions that no longer correspond to current input; clear selected endpoint on edit. [CITED: https://developers.google.com/maps/documentation/javascript/place-autocomplete-data] [ASSUMED]  
**Warning signs:** A route is calculated from a label that no longer matches the input or from stale coordinates. [ASSUMED]

### Pitfall 4: Route race or failed API leaves a plausible but false quote
**What goes wrong:** Swapping/editing endpoints starts a new route, then a late previous response replaces it; error path keeps old distance/fare.  
**Why it happens:** No endpoint-pair identity or invalidation policy.  
**How to avoid:** Clear success immediately on pair changes; dedupe requests by pair; attach a monotonically increasing request identity; ignore stale responses; require current-pair success before step 2 and final submit. [ASSUMED]  
**Warning signs:** A route result remains visible while loading or after the fields change. [CITED: .planning/phases/01-google-maps-quote-integration/01-CONTEXT.md]

### Pitfall 5: Field mask/API credential failures interpreted as no route
**What goes wrong:** Google request fails because the field mask is omitted, key is restricted to the wrong service, Routes API is disabled, or permissions/quota fail; UI treats it as valid zero/old mileage.  
**Why it happens:** Routes requires explicit response fields; Google returns structured errors rather than route fields on request failures.  
**How to avoid:** Set exact required field mask, check HTTP success before parsing, validate fields, map safe error states, and verify browser/server key restrictions separately. [CITED: https://developers.google.com/maps/documentation/routes/choose_fields] [CITED: https://developers.google.com/maps/documentation/routes/handle-errors] [CITED: https://developers.google.com/maps/api-security-best-practices]  
**Warning signs:** `403 PERMISSION_DENIED`, `400 INVALID_ARGUMENT`, failed request, or a payload without usable distance/duration. [CITED: https://developers.google.com/maps/documentation/routes/handle-errors]

### Pitfall 6: Fare drifts between UI, enquiry, and WhatsApp
**What goes wrong:** Vehicle card/summary/WhatsApp disagree, especially when configured allowance is zero or vehicle changes.  
**Why it happens:** The existing component has repeated arithmetic, and `oneWayBeta || 400` turns a configured zero into a nonzero fallback.  
**How to avoid:** Normalize rates/allowance to numeric zero when missing; use the same calculated quote object everywhere; preserve the one-way rate and one-time allowance across both trip tabs. [VERIFIED: components/TaxiQuoteForm.tsx:211-213,496,590-606,704] [CITED: .planning/phases/01-google-maps-quote-integration/01-CONTEXT.md]  
**Warning signs:** Fare differs after vehicle selection, or zero-configured vehicle shows a driver charge. [ASSUMED]

### Pitfall 7: Production key restrictions do not match deployment egress
**What goes wrong:** A server Routes request gets denied after a fixed-IP application restriction is applied.  
**Why it happens:** Google’s server-side web-service key restrictions may use observed source IP/CIDR; this repository’s deployment host and outbound-IP policy were not identified in this research.  
**How to avoid:** Identify the actual production host and its stable egress IP capability before configuring the server key; keep API restriction to Routes and never weaken security by moving the server key client-side. [CITED: https://developers.google.com/maps/api-security-best-practices] [ASSUMED]  
**Warning signs:** Local server call works while deployed call receives permission denied. [ASSUMED]

## Code Examples

### Routes result conversion for UI/fare

Google returns route-level `distanceMeters` and a string duration (example value `"165s"`); convert meters for display and parse the duration as a duration, not as a numeric count of minutes. Keep Google route kilometers separate from billable rounding/minimum. [CITED: https://developers.google.com/maps/documentation/routes/compute_route_directions]

```typescript
type RouteResult = {
  distanceMeters: number;
  duration: string;
};

function isUsableRoute(value: unknown): value is RouteResult {
  if (!value || typeof value !== "object") return false;
  const route = value as Partial<RouteResult>;
  return Number.isFinite(route.distanceMeters) &&
    typeof route.duration === "string" &&
    route.duration.length > 0;
}
```

The type guard is a recommended local validation pattern; it is not an existing project type. [ASSUMED]

### Fare derivation pseudocode

```typescript
const billableKm = Math.max(130, Math.ceil(distanceMeters / 1000));
const rate = finiteConfiguredRate ?? 0;
const allowance = finiteConfiguredAllowance ?? 0;
const distanceCharge = Math.round(billableKm * rate);
const totalAmount = distanceCharge + allowance;
```

This preserves the source's exact 130-km floor, `Math.ceil` distance treatment and rounded charge while replacing the fallback allowance with zero, as locked. [VERIFIED: components/TaxiQuoteForm.tsx:105-108,211-213] [CITED: .planning/phases/01-google-maps-quote-integration/01-CONTEXT.md]

## Environment Availability

| Dependency | Required By | Available | Version / Observation | Fallback |
|------------|-------------|-----------|-----------------------|----------|
| Node.js | Next app/build | ✓ | `v24.19.0` observed in this session; this is an installed runtime observation, not a declared compatibility guarantee. [VERIFIED: local runtime probe] | — |
| npm CLI | package scripts | ✓ | `11.17.0` via `npm.cmd`; PowerShell blocks the `npm.ps1` shim under current execution policy. [VERIFIED: local runtime probe] | Use `npm.cmd` in PowerShell. |
| Browser Maps JavaScript key | Places selection | Present in local `.env.local` by variable name only; value not read or displayed. It was not present in the process environment of this research command. [VERIFIED: local environment name/presence probe] | Existing source reads `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY`. [VERIFIED: components/TaxiQuoteForm.tsx:71] | Verify it loads in Next runtime with valid Maps JavaScript/Places restrictions. |
| Routes server key | Server-side Routes calls | The canonical variable `GOOGLE_MAPS_ROUTES_API_KEY` is now named in implementation and planning; secret value presence/success is not treated as verified from source inspection. [VERIFIED: source and configuration name probe] | Live credential setup and successful Routes authorization remain execution/release checkpoints. | Configure a separate server-only key as `GOOGLE_MAPS_ROUTES_API_KEY` before live route verification and restrict it to the Routes API. [LOCKED DISPOSITION: Plan 03 verification] |
| Google Places API (New), Routes API, billing/quota | Live calls | Not verified by a live API request in this research session. [VERIFIED: no live-call performed] | Cloud project/API enablement and billing are not observable from this repository. [ASSUMED] | Execution/release checkpoint: confirm enabled APIs, billing/quota, and successful live calls using restricted credentials. |
| Browser secure context/geolocation | Current-location action | Not live-tested in this session. [VERIFIED: no browser permission probe performed] | Test on localhost and deployed HTTPS origin. [ASSUMED] | Manual place selection remains the fallback if location permission/service is unavailable. |

**Missing dependencies with no fallback:**
- Server Routes credential is not configured under the candidate names checked; live Routes verification cannot be claimed until a server-only key is configured. [VERIFIED: local environment name/presence probe]
- Google Cloud API enablement/billing and production server egress are unverified; they are live-test setup checkpoints, not blockers to designing the code. [ASSUMED]

**Missing dependencies with fallback:**
- Geolocation failure has a manual selected-place fallback; preserve it rather than blocking the quote form. [CITED: .planning/REQUIREMENTS.md]

## Validation Architecture

### Test Framework

| Property | Value |
|----------|-------|
| Framework | None found in the inspected project manifest/root dependency probes; React/Next/TypeScript are present. [VERIFIED: package.json:11-42; local test-tool probe] |
| Config file | No Jest/Vitest/Playwright/Cypress config found in inspected project paths. [VERIFIED: local test/config scan] |
| Quick run command | `npm run lint` (PowerShell may require `npm.cmd run lint`). [VERIFIED: package.json:5-10; local npm probe] |
| Full suite command | `npm run build` (PowerShell may require `npm.cmd run build`). [VERIFIED: package.json:5-10; local npm probe] |

No separate unit-test command currently exists in the manifest. Do not silently add an unverified testing package; the minimal plan can use the existing lint/build gates plus the manual behavioral matrix. If adding a test framework becomes a planned task, first run the package-legitimacy gate for the selected package(s). [VERIFIED: package.json:5-10] [ASSUMED]

### Phase Requirements → Test Map

| Req ID | Behavior | Test Type | Automated Command | File Exists? |
|--------|----------|-----------|-------------------|-------------|
| LOC-01, LOC-02, LOC-03 | Both custom suggestions select readable address + coordinates across requested Indian regions; verify no one-city restriction. | Manual live | Browser dev server + valid Places key | ❌ Wave 0/manual checklist |
| LOC-04 | Type after selecting; previous endpoint, route and fare clear; typed text alone cannot advance. | Manual | Browser dev server | ❌ Wave 0/manual checklist |
| LOC-05 | Permission allow, deny, timeout, unavailable position, invalid coordinate; manual selection stays usable. | Manual | Browser dev server + browser geolocation settings | ❌ Wave 0/manual checklist |
| LOC-06 | Swap selected endpoints; labels/coordinates exchange and new ordered pair route appears. | Manual | Browser dev server + Routes key | ❌ Wave 0/manual checklist |
| ROUTE-01, ROUTE-02 | Actual Google driving distance/duration shown; network, invalid coordinate, Google 4xx/5xx and unusable response produce error with no stale/fallback fare. | Manual live/fault injection | Browser dev server + valid Routes key; use Network tools to simulate failure | ❌ Wave 0/manual checklist |
| ROUTE-03 | Rapid edit/swap/new request and duplicate same-pair actions; stale response cannot win and identical concurrent request is deduplicated. | Manual race check | Browser dev server + throttled Network | ❌ Wave 0/manual checklist |
| ROUTE-04 | Step 1 and final submission remain blocked until the route is successful for the current endpoint pair. | Manual | Browser dev server | ❌ Wave 0/manual checklist |
| FARE-01, FARE-02, FARE-03 | Configured zero/missing and positive rates/allowances; 130-km floor, ceil and rounded charge; route km/time distinct from billable km; changing vehicle makes no extra Routes call. | Manual / arithmetic fixtures | Browser dev server; compare values to tariff fixture | ❌ Wave 0/manual checklist |
| FARE-04, FARE-05 | Both trip tabs use one route, one-way rate and one allowance; extra-charge notice contains no invented amount. | Manual | Browser dev server | ❌ Wave 0/manual checklist |
| BOOK-01 | Preserve name/phone/date/time/return date, active vehicle, enquiry payload/response and WhatsApp text/opening. | Manual regression | Browser dev server + test enquiry backend | ❌ Wave 0/manual checklist |
| UX-01 | Suggestions, GPS/swap/error/fare UI at narrow/mobile and desktop widths; theme/layout/animation preserved. | Manual responsive | Browser dev tools or device | ❌ Wave 0/manual checklist |
| SEC-01, TEST-02 | Browser key is referrer/API restricted; Routes key is server-only and API-restricted; live Places and Routes requests succeed; inspect client bundle/network for no Routes key. | Manual security/live | Build + browser Network inspection + Google Cloud credential configuration | ❌ Wave 0/release gate |

### Sampling Rate

- **Per task commit:** `npm.cmd run lint` for quick static validation. [VERIFIED: package.json:10; local npm probe]
- **Per wave merge:** `npm.cmd run build`. [VERIFIED: package.json:7]
- **Phase gate:** full build green, manual checklist complete, and successful real Places plus Routes requests before `/gsd-verify-work` completion is reported. [CITED: .planning/REQUIREMENTS.md]

### Wave 0 Gaps

- [ ] No automated test files/framework were found in the inspected project tree; add focused tests only if a runner is deliberately selected and package legitimacy is checked. [VERIFIED: local test/config scan] [ASSUMED]
- [ ] Prepare non-secret local server Routes key configuration and valid browser referrer key restrictions before live integration tests. [VERIFIED: local environment name/presence probe] [CITED: https://developers.google.com/maps/api-security-best-practices]
- [ ] Execute a manual test matrix for selections, invalidation, GPS outcomes, swap, race behavior, route failures, fare combinations, responsive behavior, enquiry and WhatsApp. [CITED: .planning/REQUIREMENTS.md]

## Security Domain

Security enforcement is enabled in `.planning/config.json`; the required Google credentials and public routing endpoint make this phase security-relevant. [VERIFIED: .planning/config.json:49]

### Applicable ASVS Categories

OWASP identifies ASVS as a basis for testing technical security controls in web applications and services; the following category mapping is scoped to this phase, not a full application assessment. [CITED: https://asvs.owasp.org/]

| ASVS Category | Applies | Standard Control |
|---------------|---------|-----------------|
| V2 Authentication | No new user authentication is in scope; do not invent an auth flow for the quote form. [CITED: .planning/phases/01-google-maps-quote-integration/01-CONTEXT.md] | Keep this endpoint narrowly scoped; confirm whether existing middleware imposes site-wide controls before changing access behavior. [ASSUMED] |
| V3 Session Management | No authenticated application session is added; Places session tokens are Google billing/session grouping tokens, not user-auth sessions. [CITED: https://developers.google.com/maps/documentation/javascript/place-autocomplete-data] | Generate a distinct Places token per autocomplete session; never reuse it after selection. [CITED: https://developers.google.com/maps/documentation/javascript/place-autocomplete-data] |
| V4 Access Control | Limited applicability: public same-origin route consumes a billable upstream service. [ASSUMED] | Validate JSON/body size and coordinate ranges; consider rate limiting/quota alerting at the hosting/API edge if available. [ASSUMED] |
| V5 Input Validation | Yes: endpoint coordinates and upstream response fields are untrusted inputs. [ASSUMED] | Validate finite latitude/longitude bounds, expected body shape, response status/fields; only call a fixed Google URL. [ASSUMED] |
| V6 Cryptography | No custom cryptography should be introduced. [ASSUMED] | Use HTTPS to Google and keep key values in server-only configuration; never implement custom key protection or encryption. [CITED: https://developers.google.com/maps/api-security-best-practices] [CITED: https://nextjs.org/docs/14/app/building-your-application/configuring/environment-variables] |

### Known Threat Patterns for Next.js + Google Maps

| Pattern | STRIDE | Standard Mitigation |
|---------|--------|---------------------|
| Exposed server Maps key | Information Disclosure / Elevation of Privilege | Never use a client component or `NEXT_PUBLIC_` variable for the Routes key; restrict separate browser/server keys by application and API. [CITED: https://developers.google.com/maps/api-security-best-practices] [CITED: https://nextjs.org/docs/14/app/building-your-application/configuring/environment-variables] |
| Public endpoint abuse causing Maps charges | Denial of Service / Financial abuse | Validate small coordinate payloads, enforce sensible request limits/rate controls where deployment supports them, and configure quotas/alerts. [ASSUMED] |
| User-controlled URL or malformed coordinates | Server-Side Request Forgery / Tampering | Hard-code the Routes API host/path; validate numeric lat/lng; do not accept arbitrary URLs or address strings from client as upstream URL inputs. [ASSUMED] |
| Error detail or key leaks in response/logs | Information Disclosure | Return sanitized status text; never echo upstream headers/key. Avoid new request logging. The current enquiry endpoint logs the submitted body, so ensure route key/request internals are never added to that payload. [VERIFIED: app/api/enquiry/route.ts:19-20] |

## Assumptions Log

| # | Claim | Section | Risk if Wrong |
|---|-------|---------|---------------|
| A1 | Use Places Autocomplete request `region: "in"` to bias/rank results for India, without imposing a city or country restriction. | Architecture Patterns / LOC-03 | Region signal may not rank destinations as expected; validate Tamil Nadu, Puducherry, Kerala, Karnataka, Andhra Pradesh, and other India test queries against configured key. |
| A2 | Use `GOOGLE_MAPS_ROUTES_API_KEY` as the canonical unprefixed server environment variable name. | Environment Availability / SEC-01 | Deployment/local settings must use the exact same name; live credential presence and success remain blocking verification items. |
| A3 | Use a basic non-traffic-aware duration estimate unless traffic at pickup time is explicitly required. | Routes duration decision | Duration semantics may not match the business expectation for scheduled departures; avoid advertising traffic-aware prediction without choosing traffic model/time input. |
| A4 | A focused manual behavioral matrix plus existing lint/build gates is the minimal compliant test strategy; no test framework is added in this phase. | Validation Architecture | Race/edge cases may be harder to regress automatically; if automation is required, add a selected test runner as a separate audited planning item. |
| A5 | Public route endpoint rate control can be handled by hosting/API-edge controls if available. | Security Domain | A public attacker could exhaust quota/cost if deployment has no rate limits; verify hosting controls and Maps quota alerts. |

## Resolved Questions / Execution Checkpoints

**STATUS: RESOLVED / DISPOSITIONED**

1. **Production route-key restriction — DISPOSITIONED:** exact hosting restriction configuration is deferred to the Plan 03 blocking human verification checkpoint. The implementation and patterns keep the Routes credential server-only and do not expose it to the browser. [CITED: https://developers.google.com/maps/api-security-best-practices] [LOCKED DISPOSITION: Plan 03 verification]
2. **Live credential setup — DISPOSITIONED:** the canonical server-only variable is `GOOGLE_MAPS_ROUTES_API_KEY`. Live setup, successful Places/Routes calls, key restriction verification, and no-server-key-client-exposure remain blocking conditions in Plan 03; no credential success is claimed in planning. [VERIFIED: local environment name/presence probe] [LOCKED DISPOSITION: Plan 03 verification]
3. **Scheduled trip duration — RESOLVED:** use the Google basic route duration estimate, explicitly label it as an estimated duration, and do not add scheduled departure-time or traffic-aware semantics. [VERIFIED: components/TaxiQuoteForm.tsx:387-401] [CITED: https://developers.google.com/maps/documentation/routes/traffic-opt] [LOCKED DISPOSITION: basic estimate only]
4. **Persisted quote evidence — RESOLVED:** keep the existing Enquiry schema and do not persist route distance or coordinates. WhatsApp/payload behavior is bounded by Plan 03: preserve existing enquiry fields and add only quote details compatible with the existing handoff, with no schema/API changes. [VERIFIED: models/Enquiry.ts:15-24; app/api/enquiry/route.ts:33-57] [CITED: .planning/phases/01-google-maps-quote-integration/01-CONTEXT.md] [LOCKED DISPOSITION: no route persistence]

## Sources

### Primary — Official documentation (retrieved with built-in web fetch; seam tier LOW)

- [Google Maps JavaScript Places Autocomplete Data API](https://developers.google.com/maps/documentation/javascript/place-autocomplete-data) — custom predictions, selection, `fetchFields`, and session tokens.
- [Google Maps JavaScript Autocomplete Data API reference](https://developers.google.com/maps/documentation/javascript/reference/autocomplete-data) — `region`, `locationBias`, `locationRestriction`, `includedRegionCodes`, and token semantics.
- [Google Maps JavaScript Place Autocomplete (New) widget](https://developers.google.com/maps/documentation/javascript/place-autocomplete-new) — widget vs custom Data API integration.
- [Google Places Autocomplete (New) web service](https://developers.google.com/maps/documentation/places/web-service/place-autocomplete) — bias versus restriction and region-code behavior.
- [Google Routes API: Compute Routes](https://developers.google.com/maps/documentation/routes/compute_route_directions) — HTTP endpoint, driving request, route distance/duration response fields.
- [Google Routes API: Choose fields](https://developers.google.com/maps/documentation/routes/choose_fields) — mandatory, narrow response field masks.
- [Google Routes API: Understand route response](https://developers.google.com/maps/documentation/routes/understand-route-response) — route-level response structure and duration fields.
- [Google Routes API: Traffic options](https://developers.google.com/maps/documentation/routes/traffic-opt) — traffic choice affects route/time estimate.
- [Google Routes API: Handle errors](https://developers.google.com/maps/documentation/routes/handle-errors) — structured API error response examples.
- [Google Maps Platform API security best practices](https://developers.google.com/maps/api-security-best-practices) — application/API restrictions and client/server key separation.
- [Next.js 14 Environment Variables](https://nextjs.org/docs/14/app/building-your-application/configuring/environment-variables) — `.env.local`, `NEXT_PUBLIC_` bundle exposure, server-only variable behavior.
- [Next.js 14 Route Handlers](https://nextjs.org/docs/14/app/building-your-application/routing/route-handlers) — `app/**/route.ts` HTTP handler convention.
- [OWASP ASVS](https://asvs.owasp.org/) — standard purpose and application-security verification context.

### Secondary — Source of truth in this repository

- `components/TaxiQuoteForm.tsx` — existing client state, Maps loader, routing, fare arithmetic, UI, enquiry request, and WhatsApp handoff. [VERIFIED: source read this session]
- `app/api/vehicles/route.ts` and `models/Vehicle.ts` — current active-vehicle API/model and tariff fields. [VERIFIED: source read this session]
- `app/api/enquiry/route.ts` and `models/Enquiry.ts` — existing enquiry request handling and persisted schema. [VERIFIED: source read this session]
- `.planning/REQUIREMENTS.md`, `.planning/STATE.md`, `.planning/research/SUMMARY.md`, and phase `01-CONTEXT.md` — phase scope, acceptance requirements, prior research and locked user decisions. [CITED: repository planning documents]
- `copilot-instructions.md` — absent at repository root during inspection; no root project-specific directives were found. [VERIFIED: repository root path probe]

## Metadata

**Confidence breakdown:**
- Existing app architecture and source behavior: HIGH for the excerpts directly read and cited by path/line.
- Standard stack/API request/response guidance: LOW per `classify-confidence --provider webfetch --verified`; the cited pages are official Google/Next.js documentation, but external claims remain cited rather than marked verified.
- Deployment key restrictions, local credential validity, live API behavior, and the precise India ranking signal: LOW / not confirmed in this session.

**Research date:** 2026-11-28  
**Valid until:** Recheck Google API docs and cloud key restrictions during implementation; credentials, billing, quotas and hosting egress are environment-specific and must be verified immediately before live tests.
