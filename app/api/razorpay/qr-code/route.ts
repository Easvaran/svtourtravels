import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { hasBookingAccess, isBookingReference } from "@/lib/booking-security";
import connectDB from "@/lib/mongodb";
import { getRazorpayInstance } from "@/lib/razorpay";
import Enquiry from "@/models/Enquiry";
import Payment from "@/models/Payment";

export const runtime = "nodejs";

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

  const { bookingReference, accessToken } = body as Record<string, unknown>;
  if (
    typeof bookingReference !== "string" ||
    !isBookingReference(bookingReference) ||
    typeof accessToken !== "string"
  ) {
    return NextResponse.json({ error: "The booking payment session is invalid." }, { status: 400 });
  }

  try {
    await connectDB();
    const booking = await Enquiry.findOne({ bookingReference, recordType: "taxi_booking" });
    if (!booking || !hasBookingAccess(accessToken, booking.bookingAccessTokenHash || "")) {
      return NextResponse.json({ error: "Booking not found." }, { status: 404 });
    }
    if (booking.bookingStatus === "cancelled") {
      return NextResponse.json({ error: "This booking is cancelled. Please create a new booking." }, { status: 409 });
    }
    if (["paid", "confirmed"].includes(booking.bookingStatus) || booking.paymentStatus === "fully_paid") {
      return NextResponse.json({ error: "This booking has already been paid." }, { status: 409 });
    }

    const payment = await Payment.findOne({
      bookingReference,
      paymentStatus: "pending",
      razorpayOrderId: { $exists: true, $ne: "" },
    }).sort({ createdAt: -1 });
    if (!payment || !payment.razorpayOrderId) {
      return NextResponse.json({ error: "The secure payment order is not ready. Please try again." }, { status: 409 });
    }
    if (typeof payment.amountPaise !== "number" || !Number.isSafeInteger(payment.amountPaise) || payment.amountPaise <= 0) {
      return NextResponse.json({ error: "The booking payment amount is invalid." }, { status: 422 });
    }

    const razorpay = getRazorpayInstance();
    if (payment.razorpayQrCodeId) {
      const existingQrCode = await razorpay.qrCode.fetch(payment.razorpayQrCodeId);
      if (existingQrCode.status === "active" && existingQrCode.image_url) {
        return NextResponse.json({ id: existingQrCode.id, image_url: existingQrCode.image_url });
      }
      if (existingQrCode.close_reason === "paid" && existingQrCode.image_url) {
        return NextResponse.json({ id: existingQrCode.id, image_url: existingQrCode.image_url, paid: true });
      }
      return NextResponse.json({ error: "This payment QR code is no longer active." }, { status: 409 });
    }

    const claimToken = randomUUID();
    const staleClaimBefore = new Date(Date.now() - 2 * 60 * 1000);
    const claimedPayment = await Payment.findOneAndUpdate(
      {
        _id: payment._id,
        paymentStatus: "pending",
        razorpayQrCodeId: { $exists: false },
        $or: [
          { razorpayQrCodeCreationStartedAt: { $exists: false } },
          { razorpayQrCodeCreationStartedAt: { $lt: staleClaimBefore } },
        ],
      },
      {
        $set: {
          razorpayQrCodeCreationToken: claimToken,
          razorpayQrCodeCreationStartedAt: new Date(),
        },
      },
      { new: true }
    );
    if (!claimedPayment) {
      const latestPayment = await Payment.findById(payment._id);
      if (latestPayment?.razorpayQrCodeId) {
        const existingQrCode = await razorpay.qrCode.fetch(latestPayment.razorpayQrCodeId);
        if (existingQrCode.status === "active" && existingQrCode.image_url) {
          return NextResponse.json({ id: existingQrCode.id, image_url: existingQrCode.image_url });
        }
        if (existingQrCode.close_reason === "paid" && existingQrCode.image_url) {
          return NextResponse.json({ id: existingQrCode.id, image_url: existingQrCode.image_url, paid: true });
        }
      }

      return NextResponse.json({ error: "A payment QR code is already being prepared. Please retry shortly." }, { status: 409 });
    }

    try {
      const qrCode = await razorpay.qrCode.create({
        type: "upi_qr",
        name: `Taxi booking ${bookingReference}`,
        usage: "single_use",
        fixed_amount: true,
        payment_amount: payment.amountPaise,
        description: `Taxi booking ${bookingReference}`,
        close_by: Math.floor(Date.now() / 1000) + 60 * 60,
        notes: {
          bookingReference,
          paymentRecordId: claimedPayment._id.toString(),
        },
      });

      const savedPayment = await Payment.findOneAndUpdate(
        {
          _id: claimedPayment._id,
          paymentStatus: "pending",
          razorpayQrCodeCreationToken: claimToken,
        },
        {
          $set: { razorpayQrCodeId: qrCode.id },
          $unset: {
            razorpayQrCodeCreationToken: "",
            razorpayQrCodeCreationStartedAt: "",
          },
        },
        { new: true }
      );
      if (!savedPayment) {
        await razorpay.qrCode.close(qrCode.id);
        return NextResponse.json({ error: "The booking payment changed while the QR code was being created. Refresh and check its status." }, { status: 409 });
      }

      return NextResponse.json({ id: qrCode.id, image_url: qrCode.image_url }, { status: 201 });
    } catch (error) {
      await Payment.updateOne(
        { _id: claimedPayment._id, razorpayQrCodeCreationToken: claimToken },
        {
          $unset: {
            razorpayQrCodeCreationToken: "",
            razorpayQrCodeCreationStartedAt: "",
          },
        }
      );
      throw error;
    }
  } catch (error) {
    console.error("Razorpay QR code creation failed.", {
      name: error instanceof Error ? error.name : "UnknownError",
    });
    return NextResponse.json({
      error: "A Razorpay UPI QR code could not be created. Use another payment method or try again later.",
    }, { status: 503 });
  }
}

export async function DELETE(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "A valid payment request is required." }, { status: 400 });
  }
  if (!body || typeof body !== "object") {
    return NextResponse.json({ error: "A valid payment request is required." }, { status: 400 });
  }

  const { bookingReference, accessToken } = body as Record<string, unknown>;
  if (
    typeof bookingReference !== "string" ||
    !isBookingReference(bookingReference) ||
    typeof accessToken !== "string"
  ) {
    return NextResponse.json({ error: "The booking payment session is invalid." }, { status: 400 });
  }

  try {
    await connectDB();
    const booking = await Enquiry.findOne({ bookingReference, recordType: "taxi_booking" });
    if (!booking || !hasBookingAccess(accessToken, booking.bookingAccessTokenHash || "")) {
      return NextResponse.json({ error: "Booking not found." }, { status: 404 });
    }
    if (["paid", "confirmed"].includes(booking.bookingStatus) || booking.paymentStatus === "fully_paid") {
      return NextResponse.json({ error: "This booking has already been paid. Check its verified status." }, { status: 409 });
    }

    const payment = await Payment.findOne({
      bookingReference,
      paymentStatus: "pending",
      razorpayQrCodeId: { $exists: true, $ne: "" },
    });
    if (!payment?.razorpayQrCodeId) return NextResponse.json({ closed: true });

    const razorpay = getRazorpayInstance();
    const qrCode = await razorpay.qrCode.fetch(payment.razorpayQrCodeId);
    let closedQrCode = qrCode;
    if (qrCode.status === "active") {
      closedQrCode = await razorpay.qrCode.close(qrCode.id);
    }
    if (closedQrCode.close_reason === "paid") {
      return NextResponse.json({ error: "This QR code has received a payment. Check the booking status before continuing." }, { status: 409 });
    }
    const qrPayments = await razorpay.qrCode.fetchAllPayments(qrCode.id);
    if (qrPayments.items.some((qrPayment) => !["failed", "refunded"].includes(qrPayment.status))) {
      return NextResponse.json({ error: "A payment attempt has already started for this QR code. Check the booking status before continuing." }, { status: 409 });
    }

    const result = await Payment.updateOne(
      {
        _id: payment._id,
        paymentStatus: "pending",
        razorpayQrCodeId: qrCode.id,
      },
      { $unset: { razorpayQrCodeId: "" } }
    );
    if (result.modifiedCount !== 1) {
      return NextResponse.json({ error: "The payment status changed while cancelling the QR code. Check the booking status." }, { status: 409 });
    }

    return NextResponse.json({ closed: true });
  } catch (error) {
    console.error("Razorpay QR code cancellation failed.", {
      name: error instanceof Error ? error.name : "UnknownError",
    });
    return NextResponse.json({ error: "The payment QR code could not be cancelled. Please try again." }, { status: 503 });
  }
}
