import { NextResponse } from "next/server";
import mongoose from "mongoose";
import connectDB from "@/lib/mongodb";
import { normalizePopularRouteInput } from "@/lib/popular-route-input";
import PopularRoute from "@/models/PopularRoute";

type RouteContext = { params: { id: string } };

export async function PUT(request: Request, { params }: RouteContext) {
  if (!mongoose.isValidObjectId(params.id)) {
    return NextResponse.json({ error: "Invalid route ID." }, { status: 400 });
  }

  try {
    const parsed = normalizePopularRouteInput(await request.json());
    if ("error" in parsed) return NextResponse.json({ error: parsed.error }, { status: 400 });

    await connectDB();
    const route = await PopularRoute.findOneAndUpdate(
      { _id: params.id, status: { $ne: "deleted" } },
      parsed.value,
      { new: true, runValidators: true }
    ).select("from to status sortOrder createdAt");
    if (!route) return NextResponse.json({ error: "Popular route not found." }, { status: 404 });
    return NextResponse.json({ success: true, route });
  } catch (error) {
    if (typeof error === "object" && error !== null && "code" in error && error.code === 11000) {
      return NextResponse.json({ error: "That route already exists." }, { status: 409 });
    }
    console.error("Unable to update popular route:", error);
    return NextResponse.json({ error: "Unable to update popular route." }, { status: 500 });
  }
}

export async function DELETE(_request: Request, { params }: RouteContext) {
  if (!mongoose.isValidObjectId(params.id)) {
    return NextResponse.json({ error: "Invalid route ID." }, { status: 400 });
  }

  try {
    await connectDB();
    const route = await PopularRoute.findOneAndUpdate(
      { _id: params.id, status: { $ne: "deleted" } },
      { status: "deleted" },
      { new: true }
    );
    if (!route) return NextResponse.json({ error: "Popular route not found." }, { status: 404 });
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Unable to delete popular route:", error);
    return NextResponse.json({ error: "Unable to delete popular route." }, { status: 500 });
  }
}