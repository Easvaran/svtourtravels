import { NextResponse } from "next/server";
import connectDB from "@/lib/mongodb";
import { makePopularRouteKey, normalizePopularRouteInput } from "@/lib/popular-route-input";
import PopularRoute from "@/models/PopularRoute";

export const dynamic = "force-dynamic";

const initialRoutes = [
  { from: "Ooty", to: "Bangalore", sortOrder: 0 },
  { from: "Chennai", to: "Madurai", sortOrder: 1 },
];

const ensureInitialRoutes = async () => {
  if (await PopularRoute.countDocuments({}) > 0) return;

  await Promise.all(initialRoutes.map(async (route) => {
    try {
      await PopularRoute.updateOne(
        { routeKey: makePopularRouteKey(route.from, route.to) },
        {
          $setOnInsert: {
            ...route,
            routeKey: makePopularRouteKey(route.from, route.to),
            status: "active",
          },
        },
        { upsert: true }
      );
    } catch (error) {
      if (typeof error !== "object" || error === null || !("code" in error) || error.code !== 11000) {
        throw error;
      }
    }
  }));
};

export async function GET() {
  try {
    await connectDB();
    await ensureInitialRoutes();
    const routes = await PopularRoute.find({ status: { $ne: "deleted" } })
      .sort({ sortOrder: 1, createdAt: 1 })
      .select("from to status sortOrder createdAt");
    return NextResponse.json(routes);
  } catch (error) {
    console.error("Unable to load popular routes:", error);
    return NextResponse.json({ error: "Unable to load popular routes." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const parsed = normalizePopularRouteInput(await request.json());
    if ("error" in parsed) return NextResponse.json({ error: parsed.error }, { status: 400 });

    await connectDB();
    const route = await PopularRoute.create(parsed.value);
    return NextResponse.json({ success: true, route }, { status: 201 });
  } catch (error) {
    if (typeof error === "object" && error !== null && "code" in error && error.code === 11000) {
      return NextResponse.json({ error: "That route already exists." }, { status: 409 });
    }
    console.error("Unable to create popular route:", error);
    return NextResponse.json({ error: "Unable to create popular route." }, { status: 500 });
  }
}