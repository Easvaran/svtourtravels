export interface RouteWaypoint {
  latLng: {
    latitude: number;
    longitude: number;
  };
}

export interface OSRMRouteResult {
  distanceMeters: number;
  durationSeconds: number;
}

export class OSRMRoutesError extends Error {
  constructor(
    message: string,
    readonly httpStatus?: number,
    readonly providerStatus?: string,
    readonly accessDenied = false,
    readonly providerHost?: string,
    readonly providerPath?: string
  ) {
    super(message);
    this.name = "OSRMRoutesError";
  }
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

const sanitizeProviderResponse = (value: string) => {
  const normalized = value.replace(/\s+/g, " ").trim();
  if (!normalized) return undefined;

  return normalized
    .replace(/(Bearer\s+)[A-Za-z0-9._~-]+/gi, "$1[REDACTED]")
    .replace(/([?&](?:api[_-]?key|key|token)=)[^&\s]+/gi, "$1[REDACTED]")
    .slice(0, 500);
};

const hasValidWaypoint = (waypoint: RouteWaypoint) =>
  Boolean(
    waypoint.latLng &&
    Number.isFinite(waypoint.latLng.latitude) &&
    waypoint.latLng.latitude >= -90 &&
    waypoint.latLng.latitude <= 90 &&
    Number.isFinite(waypoint.latLng.longitude) &&
    waypoint.latLng.longitude >= -180 &&
    waypoint.latLng.longitude <= 180
  );

const getRoutingUrl = () => {
  const configuredUrl = process.env.OSRM_ROUTING_URL?.trim();
  if (!configuredUrl) throw new OSRMRoutesError("Route calculation is not configured.");

  let url: URL;
  try {
    url = new URL(configuredUrl);
  } catch {
    throw new OSRMRoutesError("The OSRM routing URL is invalid.");
  }

  if (url.protocol !== "https:" && url.hostname !== "localhost" && url.hostname !== "127.0.0.1") {
    throw new OSRMRoutesError("The OSRM routing URL must use HTTPS.");
  }
  if (url.hostname === "router.project-osrm.org" || url.hostname === "demo.project-osrm.org") {
    throw new OSRMRoutesError("The public demo OSRM server is not configured for production use.");
  }

  const routePath = "/route/v1/driving";
  url.pathname = url.pathname.replace(/\/+$/, "");
  if (url.pathname.toLowerCase().endsWith(routePath)) {
    url.pathname = url.pathname.replace(/(?:\/route\/v1\/driving)+$/i, routePath);
  } else {
    url.pathname = `${url.pathname}${routePath}`;
  }
  return url;
};

export async function computeDrivingRoute(origin: RouteWaypoint, destination: RouteWaypoint): Promise<OSRMRouteResult> {
  if (!hasValidWaypoint(origin) || !hasValidWaypoint(destination)) {
    throw new OSRMRoutesError("Two valid route locations are required.");
  }

  const url = getRoutingUrl();
  const originCoordinate = `${origin.latLng.longitude},${origin.latLng.latitude}`;
  const destinationCoordinate = `${destination.latLng.longitude},${destination.latLng.latitude}`;
  url.pathname = `${url.pathname}/${originCoordinate};${destinationCoordinate}`;
  url.searchParams.set("overview", "false");
  url.searchParams.set("steps", "false");

  const apiKey = process.env.OSRM_API_KEY?.trim();
  let response: Response;
  try {
    response = await fetch(url.toString(), {
      headers: apiKey ? { Authorization: `Bearer ${apiKey}` } : undefined,
      cache: "no-store",
    });
  } catch (error) {
    throw new OSRMRoutesError(
      "OSRM routing request failed.",
      undefined,
      sanitizeProviderResponse(error instanceof Error ? error.message : String(error)),
      false,
      url.hostname,
      url.pathname
    );
  }
  const responseText = await response.text();

  if (!response.ok) {
    const accessDenied = response.status === 401 || response.status === 403;
    throw new OSRMRoutesError(
      accessDenied ? "OSRM routing access was denied." : "OSRM could not calculate a driving route.",
      response.status,
      sanitizeProviderResponse(responseText),
      accessDenied,
      url.hostname,
      url.pathname
    );
  }

  let data: unknown;
  try {
    data = JSON.parse(responseText);
  } catch {
    throw new OSRMRoutesError("OSRM returned an invalid response.", 502);
  }
  const routes = isRecord(data) && Array.isArray(data.routes) ? data.routes : [];
  const route = routes[0];
  const distanceMeters = isRecord(route) ? route.distance : undefined;
  const durationSeconds = isRecord(route) ? route.duration : undefined;

  if (
    typeof distanceMeters !== "number" ||
    !Number.isFinite(distanceMeters) ||
    distanceMeters <= 0 ||
    typeof durationSeconds !== "number" ||
    !Number.isFinite(durationSeconds) ||
    durationSeconds < 0
  ) {
    throw new OSRMRoutesError("OSRM did not return a valid driving route.", 422);
  }

  return { distanceMeters, durationSeconds };
}
