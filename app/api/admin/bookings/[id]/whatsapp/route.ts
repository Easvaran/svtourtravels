import { NextResponse } from "next/server";
import mongoose from "mongoose";
import connectDB from "@/lib/mongodb";
import { sendTaxiBookingConfirmation } from "@/lib/whatsapp";
import Enquiry from "@/models/Enquiry";

export const runtime = "nodejs";

export async function POST(
  request: Request,
  { params }: { params: { id: string } }
) {
  if (!mongoose.isValidObjectId(params.id)) {
    return NextResponse.json({ error: "Taxi booking not found." }, { status: 404 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "A valid WhatsApp retry request is required." }, { status: 400 });
  }
  if (!body || typeof body !== "object" || !("retryUnknownDelivery" in body) ||
      typeof (body as { retryUnknownDelivery: unknown }).retryUnknownDelivery !== "boolean") {
    return NextResponse.json({ error: "A valid WhatsApp retry request is required." }, { status: 400 });
  }

  try {
    await connectDB();
    const booking = await Enquiry.findOne({
      _id: params.id,
      recordType: "taxi_booking",
    }).select("bookingStatus paymentStatus whatsappConsent").lean();
    if (!booking) return NextResponse.json({ error: "Taxi booking not found." }, { status: 404 });
    if (!["paid", "confirmed"].includes(booking.bookingStatus) ||
        !["partially_paid", "fully_paid"].includes(booking.paymentStatus)) {
      return NextResponse.json({ error: "WhatsApp confirmation is only available after verified payment." }, { status: 409 });
    }
    if (!booking.whatsappConsent) {
      return NextResponse.json({ error: "The customer did not consent to WhatsApp notifications." }, { status: 409 });
    }

    const result = await sendTaxiBookingConfirmation(params.id, {
      retryUnknownDelivery: (body as { retryUnknownDelivery: boolean }).retryUnknownDelivery,
    });
    return NextResponse.json({ success: result.status === "sent", whatsappStatus: result.status });
  } catch (error) {
    console.error("WhatsApp confirmation retry failed.", {
      name: error instanceof Error ? error.name : "UnknownError",
    });
    return NextResponse.json({ error: "WhatsApp confirmation could not be retried." }, { status: 500 });
  }
}
