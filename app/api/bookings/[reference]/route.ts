import { NextResponse } from "next/server";
import { calculatePayableAmount } from "@/lib/booking-pricing";
import connectDB from "@/lib/mongodb";
import { hasBookingAccess, isBookingReference } from "@/lib/booking-security";
import Enquiry from "@/models/Enquiry";

export const runtime = "nodejs";

export async function GET(
  request: Request,
  { params }: { params: { reference: string } }
) {
  const { reference } = params;
  if (!isBookingReference(reference)) {
    return NextResponse.json({ error: "Booking not found." }, { status: 404 });
  }

  const token = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "") || "";
  if (!token) {
    return NextResponse.json({ error: "Booking access is required." }, { status: 401 });
  }

  try {
    await connectDB();
    const booking = await Enquiry.findOne({
      bookingReference: reference,
      recordType: "taxi_booking",
    }).lean();
    if (!booking || !hasBookingAccess(token, booking.bookingAccessTokenHash || "")) {
      return NextResponse.json({ error: "Booking not found." }, { status: 404 });
    }

    const amountDueNow = booking.paidAmount > 0
      ? booking.remainingAmount
      : booking.paymentType === "advance" || booking.paymentType === "full"
        ? calculatePayableAmount(booking.totalAmount, booking.paymentType)
        : 0;

    return NextResponse.json({
      bookingReference: booking.bookingReference,
      bookingStatus: booking.bookingStatus,
      paymentStatus: booking.paymentStatus,
      paymentType: booking.paymentType,
      customer: {
        name: booking.name,
        phone: booking.phone,
        whatsappNumber: booking.whatsappNumber,
        email: booking.email,
      },
      journey: {
        pickup: booking.pickupCity,
        destination: booking.dropCity,
        travelDate: booking.travelDate,
        time: booking.time,
        tripType: booking.tripType,
        returnDate: booking.returnDate,
        passengers: booking.people,
        vehicle: booking.vehicleName,
        instructions: booking.message,
        distanceKm: booking.billableDistanceKm,
      },
      fare: {
        totalAmount: booking.totalAmount,
        paidAmount: booking.paidAmount,
        remainingAmount: booking.remainingAmount,
        distanceCharge: typeof booking.billableDistanceKm === "number" && typeof booking.ratePerKm === "number"
          ? Math.round(booking.billableDistanceKm * booking.ratePerKm)
          : null,
        ratePerKm: booking.ratePerKm ?? null,
        driverAllowance: booking.driverAllowance ?? null,
        amountDueNow,
      },
      payment: {
        orderId: booking.razorpayOrderId,
        paymentId: booking.razorpayPaymentId,
      },
      whatsapp: {
        consent: booking.whatsappConsent,
        status: booking.whatsappStatus,
      },
      createdAt: booking.createdAt,
    });
  } catch (error) {
    console.error("Could not retrieve taxi booking.", {
      name: error instanceof Error ? error.name : "UnknownError",
    });
    return NextResponse.json({ error: "Booking details are temporarily unavailable." }, { status: 500 });
  }
}
