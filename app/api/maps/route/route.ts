import { NextResponse } from "next/server";
import { computeDrivingRoute, GoogleRoutesError } from "@/lib/google-routes";

export const runtime = "nodejs";

type RouteLocation =
  | { lat: number; lng: number }
  | { placeId: string }
  | { address: string };

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

const isRouteLocation = (value: unknown): value is RouteLocation => {
  if (!isRecord(value)) return false;
  if (typeof value.placeId === "string") {
    return value.placeId.length > 0 && value.placeId.length <= 200;
  }
  if (typeof value.address === "string") {
    return value.address.trim().length >= 3 && value.address.length <= 200;
  }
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

const toWaypoint = (location: RouteLocation) => {
  if ("placeId" in location) return { placeId: location.placeId };
  if ("address" in location) return { address: location.address.trim() };
  return { latLng: { latitude: location.lat, longitude: location.lng } };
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
    JSON.stringify(body.origin) === JSON.stringify(body.destination)
  ) {
    return NextResponse.json({ error: "Select two valid, different locations." }, { status: 400 });
  }

  try {
    const route = await computeDrivingRoute(
      toWaypoint(body.origin),
      toWaypoint(body.destination)
    );
    return NextResponse.json(route);
  } catch (error) {
    if (error instanceof GoogleRoutesError) {
      if (error.message === "Route calculation is not configured.") {
        return NextResponse.json({ error: error.message }, { status: 503 });
      }
      const message = error.accessDenied
        ? "Google Routes access was denied. Check that Routes API and billing are enabled and the server key allows routes.googleapis.com."
        : error.message;
      console.error("Google Routes request failed.", {
        httpStatus: error.httpStatus,
        providerStatus: error.providerStatus,
      });
      return NextResponse.json(
        { error: message, upstreamStatus: error.httpStatus, providerStatus: error.providerStatus },
        { status: error.httpStatus === 422 ? 422 : 502 }
      );
    }
    console.error("Google Routes request could not be completed.", error);
    return NextResponse.json({ error: "Route calculation is temporarily unavailable." }, { status: 502 });
  }
}
