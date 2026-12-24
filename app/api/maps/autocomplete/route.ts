import { NextResponse } from "next/server";
import { autocompleteLocations, LocationIQError } from "@/lib/locationiq";

export const runtime = "nodejs";

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

export async function POST(request: Request) {
  const requestOrigin = request.headers.get("origin");
  const allowedOrigins = new Set([new URL(request.url).origin]);
  if (process.env.NEXT_PUBLIC_BASE_URL) {
    try {
      allowedOrigins.add(new URL(process.env.NEXT_PUBLIC_BASE_URL).origin);
    } catch {
      return NextResponse.json({ error: "Location search is not configured correctly." }, { status: 500 });
    }
  }

  if (!requestOrigin || !allowedOrigins.has(requestOrigin)) {
    return NextResponse.json({ error: "Cross-origin location requests are not allowed." }, { status: 403 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "A valid location search is required." }, { status: 400 });
  }

  if (!isRecord(body) || typeof body.query !== "string" || body.query.trim().length < 2 || body.query.length > 200) {
    return NextResponse.json({ error: "Enter a longer location search." }, { status: 400 });
  }

  try {
    const suggestions = await autocompleteLocations(body.query);
    return NextResponse.json({ suggestions });
  } catch (error) {
    if (error instanceof LocationIQError) {
      if (error.message === "Location search is not configured.") {
        return NextResponse.json({ error: error.message }, { status: 503 });
      }
      console.error("LocationIQ autocomplete request failed.", {
        httpStatus: error.httpStatus,
        accessDenied: error.accessDenied,
      });
      return NextResponse.json(
        { error: error.message, upstreamStatus: error.httpStatus },
        { status: error.httpStatus === 422 ? 422 : 502 }
      );
    }
    console.error("LocationIQ autocomplete request could not be completed.", error);
    return NextResponse.json({ error: "Location search is temporarily unavailable." }, { status: 502 });
  }
}
