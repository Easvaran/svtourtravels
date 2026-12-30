import { randomBytes } from "crypto";
import { NextResponse } from "next/server";
import mongoose from "mongoose";
import connectDB from "@/lib/mongodb";
import { calculateTaxiFare, normalizeE164Phone } from "@/lib/booking-pricing";
import { createBookingAccessToken, hashBookingAccessToken, hasBookingAccess, isClientRequestId } from "@/lib/booking-security";
import { geocodeLocation, LocationIQError } from "@/lib/locationiq";
import { computeDrivingRoute, OSRMRoutesError } from "@/lib/osrm-routes";
import { sendBookingPendingWhatsAppNotification } from "@/lib/whatsapp";
import Enquiry from "@/models/Enquiry";
import Vehicle from "@/models/Vehicle";

export const runtime = "nodejs";

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

const isText = (value: unknown, minLength: number, maxLength: number): value is string =>
  typeof value === "string" && value.trim().length >= minLength && value.length <= maxLength;

const isValidDate = (value: string) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
};

const isValidTime = (value: string) => {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(value);
  return Boolean(match);
};

const getWaypoint = (address: unknown, latitude: unknown, longitude: unknown) => {
  if (
    typeof latitude === "number" &&
    Number.isFinite(latitude) &&
    latitude >= -90 &&
    latitude <= 90 &&
    typeof longitude === "number" &&
    Number.isFinite(longitude) &&
    longitude >= -180 &&
    longitude <= 180
  ) {
    return { latLng: { latitude, longitude } };
  }
  if (typeof address === "string" && address.trim().length >= 3 && address.length <= 200) {
    return { address: address.trim() };
  }
  return null;
};

const resolveWaypoint = async (waypoint: { latLng: { latitude: number; longitude: number } } | { address: string }) => {
  if ("latLng" in waypoint) return waypoint;
  const suggestion = await geocodeLocation(waypoint.address);
  return { latLng: { latitude: suggestion.lat, longitude: suggestion.lng } };
};

const getBaseFareValue = (value: unknown) => {
  const amount = Number(value);
  return Number.isFinite(amount) && amount >= 0 ? amount : 0;
};

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "A valid booking request is required." }, { status: 400 });
  }

  if (!isRecord(body)) {
    return NextResponse.json({ error: "A valid booking request is required." }, { status: 400 });
  }

  const {
    clientRequestId,
    accessToken,
    name,
    phone,
    whatsappNumber,
    whatsappConsent,
    email,
    pickupCity,
    dropCity,
    pickupPlaceId,
    dropPlaceId,
    pickupLatitude,
    pickupLongitude,
    dropLatitude,
    dropLongitude,
    date,
    time,
    tripType,
    returnDate,
    passengerCount,
    vehicleId,
    instructions,
    paymentType,
  } = body;

  if (!isClientRequestId(clientRequestId) || typeof accessToken !== "string" || accessToken.length < 40) {
    return NextResponse.json({ error: "The booking session is invalid. Please try again." }, { status: 400 });
  }
  if (
    !isText(name, 2, 120) ||
    !isText(phone, 8, 24) ||
    (whatsappNumber !== undefined && !isText(whatsappNumber, 8, 24)) ||
    (email !== undefined && (typeof email !== "string" || email.length > 254 ||
      (email.trim().length > 0 && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())))) ||
    (whatsappConsent !== undefined && whatsappConsent !== true && whatsappConsent !== false) ||
    !isText(pickupCity, 2, 200) ||
    !isText(dropCity, 2, 200) ||
    !isValidDate(String(date || "")) ||
    String(date) < new Date().toISOString().slice(0, 10) ||
    !isValidTime(String(time || "")) ||
    !["one-way", "round-trip"].includes(String(tripType)) ||
    (tripType === "round-trip" &&
      (!isValidDate(String(returnDate || "")) ||
        String(returnDate) < String(date))) ||
    (passengerCount !== undefined &&
      (!Number.isInteger(passengerCount) || Number(passengerCount) < 1 || Number(passengerCount) > 20)) ||
    !mongoose.isValidObjectId(vehicleId) ||
    !["advance", "full"].includes(String(paymentType)) ||
    (instructions !== undefined && (typeof instructions !== "string" || instructions.length > 1000))
  ) {
    return NextResponse.json({ error: "Please check the booking details and try again." }, { status: 400 });
  }

  const effectivePassengerCount = Number.isInteger(passengerCount) ? Number(passengerCount) : 1;
  const effectiveWhatsAppConsent = whatsappConsent === true;
  const effectiveEmail = typeof email === "string" ? email.trim().toLowerCase() : "";

  let normalizedPhone: string;
  let normalizedWhatsApp: string;
  try {
    normalizedPhone = normalizeE164Phone(phone);
    normalizedWhatsApp = typeof whatsappNumber === "string"
      ? normalizeE164Phone(whatsappNumber)
      : normalizedPhone;
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Enter valid international phone numbers." }, { status: 400 });
  }

  const origin = getWaypoint(pickupCity, pickupLatitude, pickupLongitude);
  const destination = getWaypoint(dropCity, dropLatitude, dropLongitude);
  if (!origin || !destination) {
    return NextResponse.json({ error: "Enter a valid pickup and destination." }, { status: 400 });
  }
  if (
    "latLng" in origin &&
    "latLng" in destination &&
    origin.latLng &&
    destination.latLng &&
    Math.abs(origin.latLng.latitude - destination.latLng.latitude) <= 0.000001 &&
    Math.abs(origin.latLng.longitude - destination.latLng.longitude) <= 0.000001
  ) {
    return NextResponse.json({ error: "Pickup and destination must be different locations." }, { status: 400 });
  }

  try {
    await connectDB();

    const existing = await Enquiry.findOne({ clientRequestId, recordType: "taxi_booking" });
    if (existing) {
      if (!hasBookingAccess(accessToken, existing.bookingAccessTokenHash || "")) {
        return NextResponse.json({ error: "This booking request has already been used." }, { status: 409 });
      }
      return NextResponse.json({
        bookingReference: existing.bookingReference,
        accessToken,
        totalAmount: existing.totalAmount,
        paymentType: existing.paymentType,
        bookingStatus: existing.bookingStatus,
      });
    }

    const vehicle = await Vehicle.findOne({ _id: vehicleId, status: "active" }).lean();
    if (!vehicle) {
      return NextResponse.json({ error: "The selected vehicle is no longer available." }, { status: 400 });
    }
    if (Number(vehicle.seats) < effectivePassengerCount) {
      return NextResponse.json({ error: "The selected vehicle does not have enough seats." }, { status: 400 });
    }

    const [resolvedOrigin, resolvedDestination] = await Promise.all([
      resolveWaypoint(origin),
      resolveWaypoint(destination),
    ]);
    const route = await computeDrivingRoute(resolvedOrigin, resolvedDestination);
    const ratePerKm = getBaseFareValue(vehicle.oneWayPrice);
    const driverAllowance = getBaseFareValue(vehicle.oneWayBeta);
    const fare = calculateTaxiFare(route.distanceMeters, ratePerKm, driverAllowance);
    if (!Number.isSafeInteger(fare.totalAmount) || fare.totalAmount <= 0) {
      return NextResponse.json({ error: "A valid fare could not be calculated for the selected vehicle." }, { status: 422 });
    }

    const bookingReference = `SVT-${randomBytes(8).toString("hex").toUpperCase()}`;
    const booking = await Enquiry.create({
      recordType: "taxi_booking",
      bookingReference,
      bookingAccessTokenHash: hashBookingAccessToken(accessToken),
      clientRequestId,
      bookingStatus: "pending",
      name: name.trim(),
      phone: normalizedPhone,
      whatsappNumber: normalizedWhatsApp,
      whatsappConsent: effectiveWhatsAppConsent,
      whatsappConsentAt: effectiveWhatsAppConsent ? new Date() : undefined,
      whatsappStatus: effectiveWhatsAppConsent ? "pending" : "not_requested",
      bookingPendingWhatsAppStatus: effectiveWhatsAppConsent ? "pending" : "not_requested",
      email: effectiveEmail,
      destination: `Taxi from ${pickupCity.trim()} to ${dropCity.trim()}`,
      pickupCity: pickupCity.trim(),
      dropCity: dropCity.trim(),
      pickupPlaceId: typeof pickupPlaceId === "string" ? pickupPlaceId : "",
      dropPlaceId: typeof dropPlaceId === "string" ? dropPlaceId : "",
      travelDate: date,
      time,
      tripType,
      returnDate: tripType === "round-trip" ? returnDate : "",
      people: effectivePassengerCount,
      packageType: "taxi",
      message: typeof instructions === "string" ? instructions.trim() : "",
      vehicleName: vehicle.name,
      vehicleType: vehicle.type,
      vehiclePrice: ratePerKm,
      vehicleSeats: vehicle.seats,
      paymentType,
      totalAmount: fare.totalAmount,
      paidAmount: 0,
      remainingAmount: fare.totalAmount,
      paymentStatus: "pending",
      distanceMeters: route.distanceMeters,
      durationSeconds: route.durationSeconds,
      billableDistanceKm: fare.billableDistanceKm,
      ratePerKm,
      driverAllowance,
    });

    if (effectiveWhatsAppConsent) {
      try {
        await sendBookingPendingWhatsAppNotification(booking);
      } catch {
        console.warn("Booking was saved, but its WhatsApp notification could not be completed.");
      }
    }

    return NextResponse.json({
      bookingReference: booking.bookingReference,
      accessToken,
      totalAmount: fare.totalAmount,
      paymentType,
      bookingStatus: booking.bookingStatus,
    }, { status: 201 });
  } catch (error) {
    if (error instanceof LocationIQError) {
      const status = error.httpStatus === 422 ? 422 : error.message === "Location search is not configured." ? 503 : 502;
      console.error("Taxi booking location lookup failed.", {
        httpStatus: error.httpStatus,
        accessDenied: error.accessDenied,
      });
      return NextResponse.json({ error: error.message }, { status });
    }
    if (error instanceof OSRMRoutesError) {
      const status = error.httpStatus === 422
        ? 422
        : error.message === "Route calculation is not configured." || error.message.includes("public demo OSRM")
          ? 503
          : 502;
      console.error("Taxi booking route calculation failed.", {
        httpStatus: error.httpStatus,
        providerStatus: error.providerStatus,
      });
      return NextResponse.json({
        error: error.accessDenied
          ? "Route calculation is unavailable. Please contact us or try again later."
          : error.message,
      }, { status });
    }
    if (isRecord(error) && error.code === 11000) {
      const existing = await Enquiry.findOne({ clientRequestId, recordType: "taxi_booking" });
      if (existing && hasBookingAccess(accessToken, existing.bookingAccessTokenHash || "")) {
        return NextResponse.json({
          bookingReference: existing.bookingReference,
          accessToken,
          totalAmount: existing.totalAmount,
          paymentType: existing.paymentType,
          bookingStatus: existing.bookingStatus,
        });
      }
      return NextResponse.json({ error: "This booking request was already received. Please reload and try again." }, { status: 409 });
    }
    console.error("Taxi booking could not be created.", {
      name: error instanceof Error ? error.name : "UnknownError",
      code: isRecord(error) && typeof error.code === "number" ? error.code : undefined,
    });
    return NextResponse.json({ error: "We could not save your booking. Please try again." }, { status: 500 });
  }
}
