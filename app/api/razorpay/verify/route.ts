import { NextResponse } from "next/server";
import { hasBookingAccess, isBookingReference } from "@/lib/booking-security";
import connectDB from "@/lib/mongodb";
import { confirmCapturedPayment, PaymentReconciliationError } from "@/lib/payment-reconciliation";
import { verifyCheckoutSignature } from "@/lib/razorpay-signatures";
import Enquiry from "@/models/Enquiry";

export const runtime = "nodejs";

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "A valid payment verification request is required." }, { status: 400 });
  }
  if (!isRecord(body)) {
    return NextResponse.json({ error: "A valid payment verification request is required." }, { status: 400 });
  }

  const { bookingReference, accessToken, razorpay_order_id, razorpay_payment_id, razorpay_signature } = body;
  if (
    typeof bookingReference !== "string" ||
    !isBookingReference(bookingReference) ||
    typeof accessToken !== "string" ||
    typeof razorpay_order_id !== "string" ||
    !/^order_[A-Za-z0-9]+$/.test(razorpay_order_id) ||
    typeof razorpay_payment_id !== "string" ||
    !/^pay_[A-Za-z0-9]+$/.test(razorpay_payment_id) ||
    typeof razorpay_signature !== "string"
  ) {
    return NextResponse.json({ error: "Payment verification details are invalid." }, { status: 400 });
  }

  const secret = process.env.RAZORPAY_KEY_SECRET;
  if (!secret) {
    return NextResponse.json({ error: "Payment verification is not configured." }, { status: 503 });
  }
  if (!verifyCheckoutSignature(razorpay_order_id, razorpay_payment_id, razorpay_signature, secret)) {
    return NextResponse.json({ error: "Payment signature is invalid." }, { status: 400 });
  }

  try {
    await connectDB();
    const booking = await Enquiry.findOne({ bookingReference, recordType: "taxi_booking" })
      .select("bookingAccessTokenHash")
      .lean();
    if (!booking || !hasBookingAccess(accessToken, booking.bookingAccessTokenHash || "")) {
      return NextResponse.json({ error: "Booking not found." }, { status: 404 });
    }

    const result = await confirmCapturedPayment(
      bookingReference,
      razorpay_order_id,
      razorpay_payment_id
    );
    return NextResponse.json({ success: true, ...result });
  } catch (error) {
    if (error instanceof PaymentReconciliationError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error("Razorpay payment verification failed.", {
      name: error instanceof Error ? error.name : "UnknownError",
    });
    return NextResponse.json({ error: "Payment status could not be verified. Please refresh the confirmation page." }, { status: 502 });
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}
