import { NextResponse } from "next/server";
import { geocodeLocation, LocationIQError } from "@/lib/locationiq";
import { computeDrivingRoute, OSRMRoutesError } from "@/lib/osrm-routes";

export const runtime = "nodejs";

type RouteLocation =
  | { lat: number; lng: number }
  | { address: string };

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

const isRouteLocation = (value: unknown): value is RouteLocation => {
  if (!isRecord(value)) return false;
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

const locationsMatch = (origin: RouteLocation, destination: RouteLocation) => {
  if ("lat" in origin && "lat" in destination) {
    return Math.abs(origin.lat - destination.lat) <= 0.000001 &&
      Math.abs(origin.lng - destination.lng) <= 0.000001;
  }
  if ("address" in origin && "address" in destination) {
    return origin.address.trim().toLowerCase() === destination.address.trim().toLowerCase();
  }
  return false;
};

const resolveWaypoint = async (location: RouteLocation) => {
  if ("address" in location) {
    const suggestion = await geocodeLocation(location.address);
    return { latLng: { latitude: suggestion.lat, longitude: suggestion.lng } };
  }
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
    locationsMatch(body.origin, body.destination)
  ) {
    return NextResponse.json({ error: "Select two valid, different locations." }, { status: 400 });
  }

  try {
    const [origin, destination] = await Promise.all([
      resolveWaypoint(body.origin),
      resolveWaypoint(body.destination),
    ]);
    const route = await computeDrivingRoute(origin, destination);
    return NextResponse.json(route);
  } catch (error) {
    if (error instanceof LocationIQError) {
      if (error.message === "Location search is not configured.") {
        return NextResponse.json({ error: error.message }, { status: 503 });
      }
      console.error("LocationIQ geocoding request failed.", {
        httpStatus: error.httpStatus,
        accessDenied: error.accessDenied,
      });
      return NextResponse.json(
        { error: error.message, upstreamStatus: error.httpStatus },
        { status: error.httpStatus === 422 ? 422 : 502 }
      );
    }
    if (error instanceof OSRMRoutesError) {
      if (error.message === "Route calculation is not configured." || error.message.includes("public demo OSRM")) {
        return NextResponse.json({ error: error.message }, { status: 503 });
      }
      const message = error.accessDenied
        ? "OSRM routing access was denied. Check the provider credentials."
        : error.message;
      console.error("OSRM routing request failed.", {
        httpStatus: error.httpStatus,
        providerStatus: error.providerStatus,
        providerHost: error.providerHost,
        providerPath: error.providerPath,
      });
      return NextResponse.json(
        {
          error: message,
          upstreamStatus: error.httpStatus,
          providerStatus: error.providerStatus,
          providerHost: error.providerHost,
          providerPath: error.providerPath,
        },
        { status: error.httpStatus === 422 ? 422 : 502 }
      );
    }
    console.error("Route request could not be completed.", error);
    return NextResponse.json({ error: "Route calculation is temporarily unavailable." }, { status: 502 });
  }
}
