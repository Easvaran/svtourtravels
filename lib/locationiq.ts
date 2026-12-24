export interface LocationIQSuggestion {
  placeId: string;
  label: string;
  lat: number;
  lng: number;
}

export class LocationIQError extends Error {
  constructor(
    message: string,
    readonly httpStatus?: number,
    readonly accessDenied = false
  ) {
    super(message);
    this.name = "LocationIQError";
  }
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

const parseCoordinate = (value: unknown, minimum: number, maximum: number) => {
  const coordinate = typeof value === "number" ? value : Number(value);
  return Number.isFinite(coordinate) && coordinate >= minimum && coordinate <= maximum
    ? coordinate
    : null;
};

const parseSuggestion = (value: unknown): LocationIQSuggestion | null => {
  if (!isRecord(value)) return null;
  const lat = parseCoordinate(value.lat, -90, 90);
  const lng = parseCoordinate(value.lon, -180, 180);
  const label = typeof value.display_name === "string" ? value.display_name.trim() : "";
  const placeId = value.place_id === undefined || value.place_id === null
    ? ""
    : String(value.place_id);

  if (lat === null || lng === null || !label || !placeId) return null;
  return { placeId, label, lat, lng };
};

const requestLocationIQ = async (endpoint: "autocomplete" | "search", query: string, limit: number) => {
  const apiKey = process.env.LOCATIONIQ_API_KEY;
  if (!apiKey) throw new LocationIQError("Location search is not configured.");

  const params = new URLSearchParams({
    key: apiKey,
    q: query,
    format: "json",
    limit: String(limit),
    countrycodes: "in",
    normalizeaddress: "1",
  });

  if (endpoint === "autocomplete") params.set("dedupe", "1");

  const response = await fetch(`https://api.locationiq.com/v1/${endpoint}?${params.toString()}`, {
    cache: "no-store",
  });

  if (!response.ok) {
    const accessDenied = response.status === 401 || response.status === 403;
    throw new LocationIQError(
      accessDenied ? "LocationIQ access was denied." : "LocationIQ could not complete the search.",
      response.status,
      accessDenied
    );
  }

  const data: unknown = await response.json();
  if (!Array.isArray(data)) {
    throw new LocationIQError("LocationIQ returned an invalid response.", 502);
  }

  return data
    .map(parseSuggestion)
    .filter((suggestion): suggestion is LocationIQSuggestion => suggestion !== null);
};

export async function autocompleteLocations(query: string, limit = 5) {
  const normalizedQuery = query.trim();
  if (normalizedQuery.length < 2 || normalizedQuery.length > 200) {
    throw new LocationIQError("Enter a longer location search.");
  }
  return requestLocationIQ("autocomplete", normalizedQuery, Math.min(10, Math.max(1, limit)));
}

export async function geocodeLocation(query: string) {
  const normalizedQuery = query.trim();
  if (normalizedQuery.length < 3 || normalizedQuery.length > 200) {
    throw new LocationIQError("Enter a valid location address.");
  }
  const suggestions = await requestLocationIQ("search", normalizedQuery, 1);
  if (suggestions.length === 0) {
    throw new LocationIQError("No coordinates were found for that location.", 422);
  }
  return suggestions[0];
}
