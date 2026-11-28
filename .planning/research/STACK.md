# Stack Research

**Domain:** Existing travel booking website enhancement — Google Maps location selection and road fare estimates
**Researched:** 2026-11-28
**Confidence:** HIGH for Google API behavior; MEDIUM for exact integration choice pending implementation

## Recommended Stack

### Core Technologies

| Technology | Version | Purpose | Why Recommended |
|------------|---------|---------|-----------------|
| Existing Next.js App Router | 14.2.x (repository dependency) | Keep the current server and client application architecture | The integration belongs in the existing client quote form and a narrowly scoped App Router route handler; no framework migration is needed. |
| Google Maps JavaScript API, Places library | Current hosted API | Places Autocomplete (New) suggestions and place details in the browser | Google's Place Autocomplete Data API supports customized suggestion UI and selected-place details through `fetchAutocompleteSuggestions`, `toPlace`, and `fetchFields`. It supports session tokens and country/region biasing. |
| Google Routes API v2 | Current hosted API | Server-side driving route distance and duration | `computeRoutes` accepts coordinate waypoints and returns `routes.distanceMeters` and `routes.duration` under an explicit field mask. |
| Existing React/TypeScript/Tailwind/Framer Motion | Existing versions | Extend form state and maintain current styling/animations | Preserves current UX, dependencies, and visual design. |

### Supporting Libraries

| Library | Version | Purpose | When to Use |
|---------|---------|---------|-------------|
| No new npm dependency recommended | N/A | Use existing browser `fetch`, Google Maps JavaScript libraries, and Next route handlers | Prefer the existing stack; add Google typings only if TypeScript needs an installed Maps declaration rather than a small, properly scoped local type. |

### Development Tools

| Tool | Purpose | Notes |
|------|---------|-------|
| Google Cloud Console | Enable APIs, billing, and credentials | Enable Maps JavaScript API and Places API (New) for the browser credential; enable Routes API for the server credential. |
| Next.js route handler | Keep Routes web-service key server-side | Validate latitude/longitude ranges, make a bounded request, apply a narrow response field mask, and return a small typed result. |

## Installation

No package installation is indicated. The repository already contains Next.js 14, React 18, and TypeScript.

## Alternatives Considered

| Recommended | Alternative | When to Use Alternative |
|-------------|-------------|-------------------------|
| Places Autocomplete Data API from the Maps JavaScript Places library with the existing custom inputs/dropdowns | `PlaceAutocompleteElement` widget | Use the widget when its owned input and prediction UI can be styled/accessibly integrated without compromising the existing custom form. The Data API permits the requested existing-theme dropdown and input controls. |
| Server-side Routes API call through a Next.js route handler | Direct browser REST call to Routes API | Avoid exposing a server-restricted key in browser requests; a browser credential cannot use server IP restrictions. |
| `includedRegionCodes: ['in']` if the intended service area is India-only, or `region: 'in'` as a bias if international destinations must remain available | Fixed Tamil Nadu/Puducherry location restriction | Use the latter only if business policy explicitly excludes other states/countries; a local-only restriction would incorrectly reject supported Indian states. |
| Separate browser and server keys with separate API restrictions | One unrestricted shared key | Use distinct keys so browser requests can be HTTP-referrer restricted and Routes requests can be server-restricted. |

## What NOT to Use

| Avoid | Why | Use Instead |
|-------|-----|-------------|
| Places Autocomplete/Distance Matrix legacy APIs | New work should use current APIs; the existing code currently calls legacy Maps JavaScript Autocomplete and Distance Matrix. | Places API (New) Autocomplete Data API and Routes API `computeRoutes`. |
| Haversine distance as the final fare distance | It is straight-line distance, not a road route. | `routes.distanceMeters` from a successful driving route. |
| A hardcoded default distance or pricing fallback | It can create a success-shaped but inaccurate fare. | Clear unavailable/error states and only calculate fare from a successful route and configured rates. |
| Unrestricted or frontend-exposed server keys | Unrestricted keys may be abused and create billable exposure. | A referrer-restricted Maps JavaScript key and a separately restricted server-side Routes key in environment variables. |
| Requesting every Place or Routes response field | Unneeded fields increase payload and can affect billing tiers. | Explicit Places fields (`displayName`, `formattedAddress`, `location`, and only needed identity) and Routes field mask (`routes.distanceMeters,routes.duration`). |

## Stack Patterns by Variant

**If Indian destinations are the supported service area:**
- Send India region/country constraints with autocomplete and test locations from Tamil Nadu, Puducherry, Kerala, Karnataka, Andhra Pradesh, and other Indian regions.
- Avoid a Puducherry-only viewport restriction that excludes valid Indian destinations.

**If international destinations must remain available:**
- Use India as a region bias rather than an India-only restriction.
- Keep the selected destination place ID and coordinates; do not infer coordinates from query text.

## Version Compatibility

| Package A | Compatible With | Notes |
|-----------|-----------------|-------|
| Next.js 14.2.x | React 18 and TypeScript 5 already in package.json | Use App Router route handlers and client components already present in the project. |
| Maps JavaScript API Places library | Browser JavaScript runtime | Dynamically load once and initialize the Places library after script readiness; avoid duplicate script injection. |
| Routes API v2 | HTTPS server-side `fetch` from a route handler | Use `POST https://routes.googleapis.com/directions/v2:computeRoutes`, API key header, and response field mask. |

## Sources

- [Places API (New) Autocomplete, JavaScript widget](https://developers.google.com/maps/documentation/javascript/place-autocomplete-new) — Places API (New) prerequisites, regional constraints/bias, selection, and requested fields.
- [Places Autocomplete Data API](https://developers.google.com/maps/documentation/javascript/place-autocomplete-data) — `fetchAutocompleteSuggestions`, session-token lifecycle, selected place details, and India region bias.
- [Routes API Compute Routes](https://developers.google.com/maps/documentation/routes/compute_route_directions) — HTTP method, request body, field masks, metric distance, and duration response.
- [Google Maps Platform API security best practices](https://developers.google.com/maps/api-security-best-practices) — application/API restrictions, referrer restrictions, and split client/server keys.
- [Places API (New) Autocomplete web service](https://developers.google.com/maps/documentation/places/web-service/place-autocomplete) — `includedRegionCodes`, `regionCode`, and location-bias semantics.
- [Places API (New) Place Details](https://developers.google.com/maps/documentation/places/web-service/place-details) — selected-place details and required field masks.

---
*Stack research for: Google Maps quote integration*
*Researched: 2026-11-28*
