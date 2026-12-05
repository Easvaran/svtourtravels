# Phase 1: Google Maps Quote Integration - Pattern Map

**Mapped:** 2026-11-28
**Files analyzed:** 3
**Analogs found:** 2 / 3

## File Classification

| New/Modified File | Role | Data Flow | Closest Analog | Match Quality |
|-------------------|------|-----------|----------------|---------------|
| `components/TaxiQuoteForm.tsx` | component / quote workflow | request-response, client state | `components/TaxiQuoteForm.tsx` (replace legacy internals in place) | exact |
| `app/api/maps/route/route.ts` | route handler / service proxy | request-response | `app/api/vehicles/route.ts` | role-match |
| `.env.local` | environment config | file-I/O / runtime config | None | no analog |

## Pattern Assignments

### `components/TaxiQuoteForm.tsx` (component, request-response)

**Analog:** `components/TaxiQuoteForm.tsx` itself; this file is modified in place rather than recreated.

**Imports and browser declarations** (lines 1-14):

```tsx
import { useState, useEffect, useRef } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { MapPin, User, Phone, Calendar, Clock, Car, ChevronDown, AlertCircle, Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";
import toast from "react-hot-toast";

declare global {
  interface Window {
    google: any;
  }
}
```

**Existing client loading pattern** (lines 60-71):

```tsx
useEffect(() => {
  if (typeof window === 'undefined' || window.google) return;

  const script = document.createElement("script");
  script.src = `https://maps.googleapis.com/maps/api/js?key=${process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY}&libraries=places`;
  script.async = true;
  script.defer = true;
  document.head.appendChild(script);

  return () => {
    if (document.head.contains(script)) {
      document.head.removeChild(script);
    }
  };
}, []);
```

Keep the browser Maps key under `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY`, but replace the legacy widget setup and `DistanceMatrixService`. Load the Places library with the Maps JavaScript API and keep only browser-facing Maps code in this client component.

**Vehicle loading pattern** (lines 140-150):

```tsx
useEffect(() => {
  fetch("/api/vehicles")
    .then((res) => res.json())
    .then((data) => {
      const activeVehicles = data.filter((v: any) => v.status === "active");
      setVehicles(activeVehicles);
    })
    .catch((err) => console.error("Error fetching vehicles:", err));
}, []);
```

Reuse this fetch-and-filter pattern. The form should continue loading only active vehicles and should derive fare locally when `formData.vehicleId` or successful route state changes.

**Current validation gate** (lines 157-174):

```tsx
const validate = () => {
  const newErrors: Record<string, string> = {};
  if (!formData.pickupCity) newErrors.pickupCity = "Pickup location is required";
  if (!formData.dropCity) newErrors.dropCity = "Drop location is required";
  if (!formData.name) newErrors.name = "Name is required";
  if (!formData.phone) newErrors.phone = "Please enter phone number";
  if (!formData.date) newErrors.date = "Date is required";
  if (!formData.time) newErrors.time = "Time is required";
  if (tripType === "round-trip" && !formData.returnDate) newErrors.returnDate = "Return date is required";
  if (!formData.vehicleId) newErrors.vehicleId = "Please fill the details above first";

  setErrors(newErrors);
  return Object.keys(newErrors).length === 0;
};
```

Extend this with selected-coordinate and successful-current-pair checks; do not treat typed text as a valid route endpoint. Preserve the existing field names and round-trip return-date behavior.

**Existing enquiry submission pattern** (lines 200-262):

```tsx
setLoading(true);
try {
  const selectedVehicle = vehicles.find(v => v._id === formData.vehicleId);
  const distanceCharge = Math.round(distance * (selectedVehicle?.oneWayPrice || 0));
  const driverBeta = selectedVehicle?.oneWayBeta || 400;
  const totalAmount = distanceCharge + driverBeta;

  const submissionData = {
    ...formData,
    tripType,
    vehicleName: selectedVehicle?.name || "",
    destination: `Taxi from ${formData.pickupCity} to ${formData.dropCity}`,
    travelDate: formData.date,
    totalAmount,
    distance,
    packageType: "taxi",
    message: `Trip Type: ${tripType}, Time: ${formData.time}${tripType === "round-trip" ? `, Return Date: ${formData.returnDate}` : ""}`,
  };

  const res = await fetch("/api/enquiry", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(submissionData),
  });

  const data = await res.json();
```

Preserve this `/api/enquiry` contract and the resulting WhatsApp handoff. Replace inline `400` fallback fare arithmetic with the single locally derived quote object; keep `totalAmount`, `message`, existing form fields, and the existing destination string.

**Fare rendering patterns to replace consistently**:

- Vehicle card: lines 496-497 show billable distance and an inline amount.
- Summary table: lines 590-606 repeats billable km, rate, allowance, and total.
- Success estimate: lines 698-704 repeats final fare arithmetic.

Use one pure local fare derivation and reuse its `billableKm`, `distanceCharge`, `allowance`, and `totalAmount` values in all three locations.

**Required fare derivation**:

```ts
const billableKm = Math.max(130, Math.ceil(distanceMeters / 1000));
const rate = Number.isFinite(selectedVehicle?.oneWayPrice)
  ? selectedVehicle.oneWayPrice
  : 0;
const allowance = Number.isFinite(selectedVehicle?.oneWayBeta)
  ? selectedVehicle.oneWayBeta
  : 0;
const distanceCharge = Math.round(billableKm * rate);
const totalAmount = distanceCharge + allowance;
```

Do not use `oneWayBeta || 400`, round-trip fields, or any static route distance.

**Existing extra-charge notice pattern** (lines 633-638):

```tsx
<p className="text-[10px] font-medium text-yellow-800 leading-relaxed">
  <span className="font-black uppercase tracking-widest mr-1">Note:</span>
  Toll Gate, State Permit, Hill Station, Parking, Waiting Time - Charges Extra.
</p>
```

Retain this visual callout and expand the wording to include permit and all unconfigured actual charges explicitly, without adding amounts.

---

### `app/api/maps/route/route.ts` (route handler, request-response)

**Analog:** `app/api/vehicles/route.ts`

**App Router handler pattern** (lines 1-11):

```tsx
import { NextResponse } from "next/server";

export async function GET() {
  try {
    // application logic
    return NextResponse.json(/* result */);
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
```

For the new handler, expose `POST(request: Request)`, validate and parse JSON, set `runtime = "nodejs"`, call Google Routes only with the fixed upstream URL, and return the narrow route result or a sanitized error. Do not echo upstream headers or credentials.

**Existing JSON validation and 400 response pattern** (vehicles lines 16-25):

```tsx
export async function POST(req: Request) {
  try {
    const body = await req.json();

    // Basic validation
    if (!body.name) {
      return NextResponse.json({ error: "Vehicle name is required" }, { status: 400 });
    }
```

Mirror this try/catch and `NextResponse` style for coordinate-pair validation.

**Routes upstream request pattern**:

```tsx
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

Validate finite lat/lng bounds, require `distanceMeters` and a parseable `duration`, and return only fields needed by the client.

**Server key pattern**:

```tsx
const serverKey = process.env.GOOGLE_MAPS_SERVER_API_KEY;
```

The variable name is the research recommendation. Never prefix it with `NEXT_PUBLIC_`. The key must remain absent from client imports and bundles.

---

### `.env.local` (environment config, runtime config)

**Analog:** None. Preserve the existing browser key and add the server-only Routes key.

Existing browser key name:

```dotenv
NEXT_PUBLIC_GOOGLE_MAPS_API_KEY=<browser-maps-key>
```

Add:

```dotenv
GOOGLE_MAPS_SERVER_API_KEY=<server-routes-key>
```

Do not add or document secret values in source or planning files.

## Shared Patterns

### Existing `/api/vehicles` data fetch

**Source:** `components/TaxiQuoteForm.tsx:140-150`

**Apply to:** Quote vehicle state and tariff rendering

```tsx
fetch("/api/vehicles")
  .then((res) => res.json())
  .then((data) => {
    const activeVehicles = data.filter((v: any) => v.status === "active");
    setVehicles(activeVehicles);
  })
  .catch((err) => console.error("Error fetching vehicles:", err));
```

### Fare source

**Source:** `models/Vehicle.ts:13-15,21-23`

**Apply to:** Vehicle card, summary, enquiry, WhatsApp

```ts
oneWayPrice: { type: Number, default: 0 },
oneWayBeta: { type: Number, default: 0 },

status: {
  type: String,
  enum: ["active", "inactive", "deleted"],
  default: "active"
}
```

Use only `oneWayPrice` and `oneWayBeta`; missing or zero values normalize to `0`. Do not use the round-trip rate or beta.

### Enquiry contract

**Source:** `app/api/enquiry/route.ts:25-54`

**Apply to:** Final booking submission

```tsx
const requiredFields = ['name', 'phone', 'destination', 'travelDate'];

const enquiry = await Enquiry.create({
  name: body.name,
  phone: body.phone,
  destination: body.destination,
  travelDate: body.travelDate,
  time: body.time || "",
  tripType: body.tripType || "one-way",
  returnDate: body.returnDate || "",
  message: body.message || "",
  vehicleName: body.vehicleName || "",
  totalAmount: body.totalAmount || 0,
});
```

Do not add route distance or coordinates to the existing schema. Preserve the existing request fields and response handling.

### Enquiry response and error handling

**Source:** `app/api/enquiry/route.ts:113-123`

**Apply to:** Route handler and enquiry UI flows

```tsx
return NextResponse.json(
  { message: "Failed to submit enquiry", success: false, error: error.message },
  { status: 500 }
);
```

For the route handler, prefer a short safe public message and omit upstream credentials or raw upstream header details.

### Tailwind, motion, and loading UI

**Source:** `components/TaxiQuoteForm.tsx:2-7,276-280,520-525`

**Apply to:** Suggestions, GPS/swap controls, route status, and fare UI

```tsx
import { motion, AnimatePresence } from "framer-motion";
import { Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";
```

Reuse the existing emerald/blue/yellow Tailwind palette, rounded cards, `motion.div`, `AnimatePresence`, and `Loader2` spinner conventions.

## No Analog Found

| File | Role | Data Flow | Reason |
|------|------|-----------|--------|
| `app/api/maps/route/route.ts` | route handler | request-response / external API proxy | No Routes or Google Maps server proxy exists yet; closest repository analog is the App Router JSON handler in `app/api/vehicles/route.ts`. |
| `.env.local` | environment config | runtime config | No server-only Routes key/config pattern is currently present. |

## Metadata

**Analog search scope:** `components`, `app/api`, `models`, `lib`, `.planning/phases/01-google-maps-quote-integration`
**Files scanned:** 40 components, 26 API routes, and 6 library files plus the required phase context/research files
**Tracked analog verification:** `components/TaxiQuoteForm.tsx`, `app/api/vehicles/route.ts`, `models/Vehicle.ts`, `app/api/enquiry/route.ts`, `components/admin/VehicleForm.tsx`, and `models/Enquiry.ts` are git-tracked
**Pattern extraction date:** 2026-11-28
