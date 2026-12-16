import { NextResponse } from "next/server";
import mongoose from "mongoose";
import connectDB from "@/lib/mongodb";
import Enquiry from "@/models/Enquiry";

export const runtime = "nodejs";

export async function PATCH(
  request: Request,
  { params }: { params: { id: string } }
) {
  const { id } = params;
  if (!mongoose.isValidObjectId(id)) {
    return NextResponse.json({ error: "Taxi booking not found." }, { status: 404 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "A valid status update is required." }, { status: 400 });
  }
  if (!body || typeof body !== "object" || !("bookingStatus" in body)) {
    return NextResponse.json({ error: "A valid status update is required." }, { status: 400 });
  }
  const status = (body as { bookingStatus: unknown }).bookingStatus;
  if (status !== "confirmed" && status !== "cancelled") {
    return NextResponse.json({ error: "Only confirmation or cancellation can be set manually." }, { status: 400 });
  }

  try {
    await connectDB();
    const booking = await Enquiry.findOne({ _id: id, recordType: "taxi_booking" });
    if (!booking) return NextResponse.json({ error: "Taxi booking not found." }, { status: 404 });
    if (status === "confirmed" && !["partially_paid", "fully_paid"].includes(booking.paymentStatus)) {
      return NextResponse.json({ error: "A booking can only be confirmed after a verified payment." }, { status: 409 });
    }
    if (status === "cancelled" && booking.bookingStatus === "payment_pending") {
      return NextResponse.json({ error: "A booking with an active payment order cannot be cancelled here." }, { status: 409 });
    }
    if (status === "cancelled" && booking.paidAmount > 0) {
      return NextResponse.json({ error: "A paid booking cannot be cancelled here. Handle the refund first." }, { status: 409 });
    }

    booking.bookingStatus = status;
    await booking.save();
    return NextResponse.json({ success: true, bookingStatus: booking.bookingStatus });
  } catch (error) {
    console.error("Could not update taxi booking status.", {
      name: error instanceof Error ? error.name : "UnknownError",
    });
    return NextResponse.json({ error: "Booking status could not be updated." }, { status: 500 });
  }
}
