# SV Tour & Travels

## What This Is

SV Tour & Travels is an existing customer-facing travel and taxi booking website for customers arranging vehicle hire and trips in India. Its homepage includes a Get Instant Quote form that collects trip details, offers one-way and round-trip booking, loads configured vehicles and tariffs, submits enquiries, and continues the booking conversation through WhatsApp.

The current project focus is improving that quote flow with reliable Indian location selection, actual Google driving distance and duration, and a transparent fare estimate without rebuilding or redesigning the website.

## Core Value

Customers can enter trip locations easily and receive an accurate, tariff-based quote without disrupting the existing booking experience.

## Business Context

- **Customer**: Travellers arranging taxi and vehicle bookings, especially in South India.
- **Revenue model**: Paid travel and taxi bookings.
- **Success metric**: Customers can complete a quote using selected pickup/drop places and a successful Google road route, with the correct configured fare shown before enquiry submission.
- **Strategy notes**: Preserve the current booking and enquiry channels; this work is scoped to the existing Get Instant Quote flow.

## Requirements

### Validated

- ✓ The existing quote form offers one-way and round-trip trip types.
- ✓ Active vehicles and their tariff fields are loaded from the existing vehicles API and database.
- ✓ The existing form submits enquiries through `/api/enquiry` and opens a WhatsApp booking message after a successful submission.

### Active

- [ ] Pickup and drop inputs use Google Places API (New) and only selected places with valid coordinates can be used for distance and fare calculation.
- [ ] Pickup supports browser geolocation; customers can swap pickup and drop.
- [ ] A server-side Google Routes API request calculates actual road distance and travel duration, with loading/error states and duplicate-request prevention.
- [ ] The quote shows actual Google route distance and duration, and uses the existing 130 km billable minimum for fare calculation.
- [ ] Fare estimates use the configured vehicle rate per km and configured one-time allowance, with zero or missing values treated as zero; retain the existing one-way rate/allowance and single-route fare calculation for both trip types.
- [ ] The quote presents a transparent estimate and prevents quote/booking submission when there is no successful route result.
- [ ] Existing enquiry submission, WhatsApp handoff, trip-type controls, vehicle/tariff configuration, visual theme, responsive behavior, animations, routes, and unrelated homepage sections continue to work.
- [ ] Google API integration is verified with successful real Places and Routes API requests before the feature is reported complete.

### Out of Scope

- Rebuilding or redesigning the website — retain its current layout, theme, typography, animations, and user experience.
- Changing the navbar, homepage sections, application routes, or unrelated booking and enquiry flows — not required for this quote enhancement.
- Replacing or restructuring existing database models, APIs, vehicle configuration, or tariff administration — existing data and interfaces must remain compatible.
- Applying separately configured round-trip rates, doubling route distance/duration, or multiplying driver allowance by trip days — the requested integration preserves the current quote calculation.
- Adding fixed or guessed vehicle prices, a straight-line distance fallback, or a quote from unselected typed text — these would make the estimate misleading.

## Context

- Brownfield Next.js 14 App Router application using React 18, TypeScript, Tailwind CSS, Framer Motion, MongoDB, and Mongoose.
- The main quote experience is implemented in `components/TaxiQuoteForm.tsx`; it currently initializes legacy Google Places Autocomplete and Distance Matrix, starts with a hardcoded 158 km distance, and applies a 130 km billable minimum.
- Vehicle tariffs are persisted in the existing Mongoose `Vehicle` model and exposed by `/api/vehicles`. Admin configuration includes distinct one-way and round-trip rates and allowances.
- The existing quote calculation uses the one-way rate and allowance for both trip types, bills a single pickup-to-drop route, and adds the allowance once. The request explicitly preserves this behavior.
- The current form substitutes a hardcoded ₹400 allowance when the configured one-way allowance is zero or missing. This fallback must be removed so the estimate uses configured values only.
- Fare summary should show billable distance only; a separate route result should display Google’s actual distance and estimated duration.
- Google Places/Routes credentials must remain server-side or be appropriately referrer/API-restricted. The owner has a Google Cloud project and can configure a local server-side key for real-request testing without sharing it in chat.
- The real API test is a release gate. If Google Routes fails or a location is invalid, show the error and do not present a stale or fabricated fare.

## Constraints

- **Compatibility**: Modify the existing Get Instant Quote experience only; preserve current enquiry API, database contracts, vehicle settings, booking flow, and WhatsApp handoff.
- **Pricing**: Use only existing configured vehicle tariff values. Preserve the existing 130 km billable minimum and one-way fare logic for both trip types.
- **Location integrity**: Distance and fare require selected Places with validated coordinates; manually typed, unselected text is not a valid route endpoint.
- **Google APIs**: Use Places API (New) and Routes API; do not use deprecated legacy APIs or Haversine distance as the final road distance.
- **Credential security**: Keep server API credentials in environment variables; never expose an unrestricted server key in frontend code.
- **Verification**: Do not claim completion until real Google API requests succeed and the existing booking/WhatsApp flow has been regression-tested.

## Key Decisions

| Decision | Rationale | Outcome |
|----------|-----------|---------|
| Keep the existing one-way rate and allowance for both trip types. | Preserve the current quote calculation and avoid an unrequested fare-model change. | — Pending |
| Preserve one pickup-to-drop route for round trips; do not double distance or duration. | The existing form models and bills a single route, and no return location is collected. | — Pending |
| Keep the 130 km billable minimum for both trip types. | Preserve the existing minimum billing rule. | — Pending |
| Add the configured allowance once; zero or missing means ₹0. | Retain existing allowance behavior while removing the hardcoded ₹400 fallback. | — Pending |
| Show actual Google distance/duration in the route result, and billable distance in the fare summary. | Make the route result accurate while retaining the existing billing display. | — Pending |
| Require a successful Google route before quote or booking submission. | Avoid stale, static, or fabricated fares when routing fails. | — Pending |
| Use the existing Places/Routes integration only in the quote flow, with server-side credentials. | Limit API exposure and avoid redesigning unrelated site features. | — Pending |

## Evolution

This document evolves at phase transitions and milestone boundaries.

**After each phase transition**:
1. Move invalidated requirements to Out of Scope with a reason.
2. Move verified requirements to Validated with a phase reference.
3. Add newly discovered requirements and decisions.
4. Confirm that the project description and core value remain accurate.

**After each milestone**:
1. Review all sections and the core value.
2. Reassess out-of-scope decisions and constraints.
3. Update context with current implementation and validation results.

---
*Last updated: 2026-11-28 after project initialization*
