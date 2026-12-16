export interface RouteWaypoint {
  placeId?: string;
  address?: string;
  latLng?: {
    latitude: number;
    longitude: number;
  };
}

export interface GoogleRouteResult {
  distanceMeters: number;
  durationSeconds: number;
}

export class GoogleRoutesError extends Error {
  constructor(
    message: string,
    readonly httpStatus?: number,
    readonly providerStatus?: string,
    readonly accessDenied = false
  ) {
    super(message);
    this.name = "GoogleRoutesError";
  }
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

const hasValidWaypoint = (waypoint: RouteWaypoint) =>
  Boolean(
    (typeof waypoint.placeId === "string" && waypoint.placeId.length > 0) ||
    (typeof waypoint.address === "string" && waypoint.address.trim().length >= 3 && waypoint.address.length <= 200) ||
    (waypoint.latLng &&
      Number.isFinite(waypoint.latLng.latitude) &&
      waypoint.latLng.latitude >= -90 &&
      waypoint.latLng.latitude <= 90 &&
      Number.isFinite(waypoint.latLng.longitude) &&
      waypoint.latLng.longitude >= -180 &&
      waypoint.latLng.longitude <= 180)
  );

export async function computeDrivingRoute(origin: RouteWaypoint, destination: RouteWaypoint): Promise<GoogleRouteResult> {
  const apiKey = process.env.GOOGLE_MAPS_ROUTES_API_KEY;
  if (!apiKey) throw new GoogleRoutesError("Route calculation is not configured.");
  if (!hasValidWaypoint(origin) || !hasValidWaypoint(destination)) {
    throw new GoogleRoutesError("Two valid route locations are required.");
  }

  const response = await fetch("https://routes.googleapis.com/directions/v2:computeRoutes", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Goog-Api-Key": apiKey,
      "X-Goog-FieldMask": "routes.distanceMeters,routes.duration",
    },
    body: JSON.stringify({
      origin: origin.placeId ? { placeId: origin.placeId } : { location: { latLng: origin.latLng } },
      destination: destination.placeId ? { placeId: destination.placeId } : { location: { latLng: destination.latLng } },
      travelMode: "DRIVE",
      units: "METRIC",
      languageCode: "en-IN",
    }),
    cache: "no-store",
  });

  if (!response.ok) {
    let payload: unknown;
    try {
      payload = await response.json();
    } catch {
      throw new GoogleRoutesError("Google Routes returned an invalid error response.", response.status);
    }

    const error = isRecord(payload) && isRecord(payload.error) ? payload.error : null;
    const details = error && Array.isArray(error.details) ? error.details : [];
    const accessDenied = details.some(
      (detail) =>
        isRecord(detail) &&
        detail.reason === "ACCESS_DENIED" &&
        detail.domain === "googleapis.com" &&
        isRecord(detail.metadata) &&
        detail.metadata.service === "routes.googleapis.com"
    );
    const providerStatus = typeof error?.status === "string" ? error.status : undefined;
    throw new GoogleRoutesError(
      "Google could not calculate a driving route.",
      response.status,
      providerStatus,
      accessDenied || providerStatus === "PERMISSION_DENIED"
    );
  }

  const data: unknown = await response.json();
  const routes = isRecord(data) && Array.isArray(data.routes) ? data.routes : [];
  const route = routes[0];
  const distanceMeters = isRecord(route) ? route.distanceMeters : undefined;
  const duration = isRecord(route) && typeof route.duration === "string" ? route.duration : undefined;
  const durationSeconds = duration ? Number.parseFloat(duration.replace(/s$/, "")) : Number.NaN;

  if (
    typeof distanceMeters !== "number" ||
    !Number.isFinite(distanceMeters) ||
    distanceMeters <= 0 ||
    !Number.isFinite(durationSeconds) ||
    durationSeconds < 0
  ) {
    throw new GoogleRoutesError("Google did not return a valid driving route.", 422);
  }

  return { distanceMeters, durationSeconds };
}
