import { NextResponse } from "next/server";

interface RouteLocation {
  lat: number;
  lng: number;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

const isRouteLocation = (value: unknown): value is RouteLocation => {
  if (!isRecord(value)) return false;
  return (
    typeof value.lat === "number" &&
    Number.isFinite(value.lat) &&
    value.lat >= -90 &&
    value.lat <= 90 &&
    typeof value.lng === "number" &&
    Number.isFinite(value.lng) &&
    value.lng >= -180 &&
    value.lng <= 180
  );
};

export async function POST(request: Request) {
  const requestOrigin = request.headers.get("origin");
  const allowedOrigins = new Set([new URL(request.url).origin]);
  if (process.env.NEXT_PUBLIC_BASE_URL) {
    try {
      allowedOrigins.add(new URL(process.env.NEXT_PUBLIC_BASE_URL).origin);
    } catch {
      return NextResponse.json({ error: "Route service is not configured correctly." }, { status: 500 });
    }
  }

  if (!requestOrigin || !allowedOrigins.has(requestOrigin)) {
    return NextResponse.json({ error: "Cross-origin route requests are not allowed." }, { status: 403 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "A valid route request is required." }, { status: 400 });
  }

  if (
    !isRecord(body) ||
    !isRouteLocation(body.origin) ||
    !isRouteLocation(body.destination) ||
    (body.origin.lat === body.destination.lat && body.origin.lng === body.destination.lng)
  ) {
    return NextResponse.json({ error: "Select two valid, different locations." }, { status: 400 });
  }

  const serverKey = process.env.GOOGLE_MAPS_SERVER_API_KEY;
  if (!serverKey) {
    return NextResponse.json({ error: "Route calculation is not configured." }, { status: 503 });
  }

  try {
    const response = await fetch("https://routes.googleapis.com/directions/v2:computeRoutes", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Goog-Api-Key": serverKey,
        "X-Goog-FieldMask": "routes.distanceMeters,routes.duration",
      },
      body: JSON.stringify({
        origin: {
          location: { latLng: { latitude: body.origin.lat, longitude: body.origin.lng } },
        },
        destination: {
          location: { latLng: { latitude: body.destination.lat, longitude: body.destination.lng } },
        },
        travelMode: "DRIVE",
        units: "METRIC",
        languageCode: "en-IN",
      }),
      cache: "no-store",
    });

    if (!response.ok) {
      console.error("Google Routes request failed with status", response.status);
      return NextResponse.json({ error: "Google could not calculate a driving route for these locations." }, { status: 502 });
    }

    const data: {
      routes?: Array<{ distanceMeters?: number; duration?: string }>;
    } = await response.json();
    const route = data.routes?.[0];
    const distanceMeters = route?.distanceMeters;
    const durationSeconds = route?.duration ? Number.parseFloat(route.duration.replace(/s$/, "")) : Number.NaN;

    if (
      typeof distanceMeters !== "number" ||
      !Number.isFinite(distanceMeters) ||
      distanceMeters <= 0 ||
      !Number.isFinite(durationSeconds) ||
      durationSeconds < 0
    ) {
      return NextResponse.json({ error: "Google did not return a valid driving route." }, { status: 422 });
    }

    return NextResponse.json({ distanceMeters, durationSeconds });
  } catch (error) {
    console.error("Google Routes request could not be completed.", error);
    return NextResponse.json({ error: "Route calculation is temporarily unavailable." }, { status: 502 });
  }
}
