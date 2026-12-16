import { NextResponse } from "next/server";
import { calculatePayableAmount } from "@/lib/booking-pricing";
import { hasBookingAccess, isBookingReference } from "@/lib/booking-security";
import connectDB from "@/lib/mongodb";
import { getRazorpayInstance } from "@/lib/razorpay";
import Enquiry from "@/models/Enquiry";
import Payment from "@/models/Payment";

export const runtime = "nodejs";

const isValidIdempotencyKey = (value: unknown): value is string =>
  typeof value === "string" &&
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "A valid payment request is required." }, { status: 400 });
  }
  if (!body || typeof body !== "object") {
    return NextResponse.json({ error: "A valid payment request is required." }, { status: 400 });
  }

  const { bookingReference, accessToken, idempotencyKey } = body as Record<string, unknown>;
  if (
    typeof bookingReference !== "string" ||
    !isBookingReference(bookingReference) ||
    typeof accessToken !== "string" ||
    !isValidIdempotencyKey(idempotencyKey)
  ) {
    return NextResponse.json({ error: "The booking payment session is invalid." }, { status: 400 });
  }

  let publicKey: string;
  try {
    publicKey = getPublicRazorpayKey();
    getRazorpayInstance();
  } catch {
    return NextResponse.json({ error: "Secure checkout is not configured correctly." }, { status: 503 });
  }

  try {
    await connectDB();
    const booking = await Enquiry.findOne({ bookingReference, recordType: "taxi_booking" });
    if (!booking || !hasBookingAccess(accessToken, booking.bookingAccessTokenHash || "")) {
      return NextResponse.json({ error: "Booking not found." }, { status: 404 });
    }
    const paymentType = booking.paymentType;
    if (paymentType !== "advance" && paymentType !== "full") {
      return NextResponse.json({ error: "This booking is not configured for online payment." }, { status: 400 });
    }
    if (["paid", "confirmed"].includes(booking.bookingStatus) || booking.paymentStatus === "fully_paid") {
      return NextResponse.json({ error: "This booking has already been paid." }, { status: 409 });
    }
    if (booking.bookingStatus === "cancelled") {
      return NextResponse.json({ error: "This booking is cancelled. Please create a new booking." }, { status: 409 });
    }

    const activeAttempt = await Payment.findOne({
      bookingReference,
      paymentStatus: "pending",
      idempotencyKey: { $ne: idempotencyKey },
    }).sort({ createdAt: -1 });
    if (activeAttempt) {
      if (!activeAttempt.razorpayOrderId) {
        return NextResponse.json({ error: "A payment order is already being prepared. Please retry shortly." }, { status: 409 });
      }
      return NextResponse.json({
        id: activeAttempt.razorpayOrderId,
        amount: activeAttempt.amountPaise,
        currency: activeAttempt.currency,
        key: publicKey,
        payableAmount: activeAttempt.paidAmount,
      });
    }

    const existingAttempt = await Payment.findOne({ idempotencyKey });
    if (existingAttempt) {
      if (existingAttempt.bookingReference !== bookingReference) {
        return NextResponse.json({ error: "The payment request key has already been used." }, { status: 409 });
      }
      if (existingAttempt.razorpayOrderId) {
        return NextResponse.json({
          id: existingAttempt.razorpayOrderId,
          amount: existingAttempt.amountPaise,
          currency: existingAttempt.currency,
          key: publicKey,
          payableAmount: existingAttempt.paidAmount,
        });
      }
      return NextResponse.json({ error: "A payment order is already being prepared. Please retry shortly." }, { status: 409 });
    }

    const payableAmount = booking.paidAmount > 0
      ? booking.remainingAmount
      : calculatePayableAmount(booking.totalAmount, paymentType);
    if (!Number.isFinite(payableAmount) || payableAmount <= 0) {
      return NextResponse.json({ error: "This booking has no remaining balance." }, { status: 409 });
    }
    const amountPaise = Math.round(payableAmount * 100);
    if (!Number.isSafeInteger(amountPaise) || amountPaise <= 0) {
      return NextResponse.json({ error: "The booking amount is invalid." }, { status: 422 });
    }

    const payment = await Payment.create({
      customerName: booking.name,
      phone: booking.phone,
      tourName: booking.destination,
      vehicleName: booking.vehicleName,
      travelDate: booking.travelDate,
      paymentType: booking.paymentType,
      totalAmount: booking.totalAmount,
      paidAmount: payableAmount,
      remainingAmount: Math.max(0, booking.remainingAmount - payableAmount),
      paymentStatus: "pending",
      bookingId: booking._id,
      bookingReference,
      idempotencyKey,
      amountPaise,
      currency: "INR",
    });

    try {
      const razorpay = getRazorpayInstance();
      const order = await razorpay.orders.create({
        amount: amountPaise,
        currency: "INR",
        receipt: `${bookingReference}-${payment._id.toString().slice(-12)}`.slice(0, 40),
        notes: { bookingReference, paymentRecordId: payment._id.toString() },
      });

      payment.razorpayOrderId = order.id;
      await payment.save();
      booking.razorpayOrderId = order.id;
      booking.bookingStatus = "payment_pending";
      await booking.save();

      return NextResponse.json({
        id: order.id,
        amount: order.amount,
        currency: order.currency,
        key: publicKey,
        payableAmount,
      }, { status: 201 });
    } catch (error) {
      payment.paymentStatus = "failed";
      payment.failureReason = "Order creation failed";
      await payment.save();
      throw error;
    }
  } catch (error) {
    console.error("Razorpay order creation failed.", {
      name: error instanceof Error ? error.name : "UnknownError",
    });
    return NextResponse.json({ error: "Could not start secure checkout. Please try again." }, { status: 500 });
  }
}

function getPublicRazorpayKey() {
  const keyId = process.env.RAZORPAY_KEY_ID;
  const publicKeyId = process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID;
  if (!keyId || !publicKeyId || keyId !== publicKeyId) {
    throw new Error("Razorpay key IDs are missing or do not match.");
  }
  return publicKeyId;
}
