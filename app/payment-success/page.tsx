"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { CheckCircle2, Home, Loader2, Printer } from "lucide-react";
import { useSettings } from "@/lib/SettingsContext";

interface VerifiedBooking {
  bookingReference: string;
  bookingStatus: string;
  paymentStatus: string;
  customer: { name: string; phone: string; whatsappNumber: string; email: string };
  journey: {
    pickup: string;
    destination: string;
    travelDate: string;
    time: string;
    tripType: string;
    returnDate: string;
    passengers: number;
    vehicle: string;
    distanceKm: number;
  };
  fare: { totalAmount: number; paidAmount: number; remainingAmount: number };
  payment: { orderId?: string; paymentId?: string };
  whatsapp: { consent: boolean; status: string };
}

type ViewState = "loading" | "paid" | "pending" | "error";

export default function PaymentSuccessPage() {
  const { settings } = useSettings();
  const [booking, setBooking] = useState<VerifiedBooking | null>(null);
  const [state, setState] = useState<ViewState>("loading");

  const verifyBooking = useCallback(async () => {
    const reference = new URLSearchParams(window.location.search).get("reference");
    const token = reference ? sessionStorage.getItem(`sv-booking-access:${reference}`) : null;
    if (!reference || !token) {
      setState("error");
      return;
    }

    setState("loading");
    for (let attempt = 0; attempt < 6; attempt += 1) {
      try {
        const response = await fetch(`/api/bookings/${encodeURIComponent(reference)}`, {
          headers: { Authorization: `Bearer ${token}` },
          cache: "no-store",
        });
        const payload = await response.json();
        if (!response.ok) throw new Error(payload.error || "Could not verify the booking.");
        setBooking(payload);
        if (
          ["paid", "confirmed"].includes(payload.bookingStatus) &&
          ["partially_paid", "fully_paid"].includes(payload.paymentStatus)
        ) {
          setState("paid");
          return;
        }
        await new Promise((resolve) => window.setTimeout(resolve, 1500));
      } catch {
        setState("error");
        return;
      }
    }
    setState("pending");
  }, []);

  useEffect(() => {
    void verifyBooking();
  }, [verifyBooking]);

  return (
    <main className="min-h-screen bg-gray-50 px-4 pb-24 pt-6 sm:pt-10">
      <div className="mx-auto w-full max-w-2xl">
        <header className="mb-5 flex items-center justify-between gap-4 rounded-2xl border border-gray-100 bg-white px-4 py-3 shadow-sm">
          <div className="flex min-w-0 items-center gap-3">
            {settings.logoUrl ? (
              <img src={settings.logoUrl} alt={`${settings.websiteName} logo`} className="h-10 max-w-36 object-contain" />
            ) : (
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#0870b8] text-lg font-black text-white">SV</span>
            )}
            <span className="truncate text-sm font-black text-gray-900">{settings.websiteName || "SV Tour & Travels"}</span>
          </div>
          <span className="shrink-0 text-xs font-bold text-emerald-700">Booking status</span>
        </header>
        <div className="w-full rounded-[2rem] border border-gray-100 bg-white p-6 shadow-xl sm:p-10">
        {state === "loading" ? (
          <div className="space-y-4 py-16 text-center">
            <Loader2 className="mx-auto animate-spin text-[#0870b8]" size={40} />
            <h1 className="text-xl font-black text-gray-900">Verifying payment</h1>
            <p className="text-sm text-gray-500">Checking the verified booking status with our server.</p>
          </div>
        ) : state === "pending" ? (
          <div className="space-y-5 py-10 text-center">
            <Loader2 className="mx-auto animate-spin text-amber-500" size={40} />
            <h1 className="text-2xl font-black text-gray-900">Payment verification is pending</h1>
            <p className="text-sm leading-relaxed text-gray-600">
              Do not submit another payment. Razorpay has not yet confirmed this booking. You can refresh this page shortly or contact our team with your booking reference.
            </p>
            {booking?.bookingReference && <p className="font-black text-[#0870b8]">{booking.bookingReference}</p>}
            <button onClick={() => void verifyBooking()} className="rounded-xl bg-gray-900 px-5 py-3 text-sm font-bold text-white">Check again</button>
          </div>
        ) : state === "error" || !booking ? (
          <div className="space-y-5 py-10 text-center">
            <h1 className="text-2xl font-black text-gray-900">Booking status unavailable</h1>
            <p className="text-sm text-gray-600">We cannot show a successful payment confirmation without verified booking details.</p>
            <Link href="/" className="inline-flex items-center gap-2 rounded-xl bg-gray-900 px-5 py-3 text-sm font-bold text-white"><Home size={16} /> Return home</Link>
          </div>
        ) : (
          <>
            <div className="mb-8 text-center">
              <CheckCircle2 className="mx-auto mb-4 text-emerald-500" size={54} />
              <h1 className="text-3xl font-black text-gray-900">Payment verified</h1>
              <p className="mt-2 text-sm text-gray-500">Your booking is recorded. Keep this receipt for your trip.</p>
              <p className="mt-4 inline-block rounded-full bg-emerald-50 px-4 py-2 text-sm font-black text-emerald-700">{booking.bookingReference}</p>
            </div>

            <section className="space-y-4 rounded-2xl bg-gray-50 p-5">
              <h2 className="text-sm font-black uppercase tracking-widest text-gray-500">Journey</h2>
              <Row label="Pickup" value={booking.journey.pickup} />
              <Row label="Destination" value={booking.journey.destination} />
              <Row label="Travel date / time" value={`${booking.journey.travelDate} · ${booking.journey.time}`} />
              {booking.journey.returnDate && <Row label="Return date" value={booking.journey.returnDate} />}
              <Row label="Trip type" value={booking.journey.tripType} />
              <Row label="Passengers" value={String(booking.journey.passengers)} />
              <Row label="Vehicle" value={booking.journey.vehicle || "Taxi"} />
              <Row label="Billable distance" value={`${booking.journey.distanceKm} km`} />
            </section>

            <section className="mt-4 space-y-4 rounded-2xl bg-gray-50 p-5">
              <h2 className="text-sm font-black uppercase tracking-widest text-gray-500">Customer and payment</h2>
              <Row label="Name" value={booking.customer.name} />
              <Row label="Mobile" value={booking.customer.phone} />
              <Row label="WhatsApp" value={booking.customer.whatsappNumber} />
              <Row label="Email" value={booking.customer.email} />
              <Row label="Total fare" value={`₹${booking.fare.totalAmount.toLocaleString("en-IN")}`} />
              <Row label="Amount paid" value={`₹${booking.fare.paidAmount.toLocaleString("en-IN")}`} />
              <Row label="Remaining balance" value={`₹${booking.fare.remainingAmount.toLocaleString("en-IN")}`} />
              <Row label="Payment reference" value={booking.payment.paymentId || "Verified"} />
              <Row label="WhatsApp notification" value={!booking.whatsapp.consent ? "Not requested" : booking.whatsapp.status} />
            </section>

            <div className="mt-6 flex flex-col gap-3 sm:flex-row print:hidden">
              <button onClick={() => window.print()} className="flex flex-1 items-center justify-center gap-2 rounded-xl border border-gray-200 px-4 py-3 text-sm font-bold text-gray-700">
                <Printer size={16} /> Print / Save receipt
              </button>
              <Link href="/" className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-gray-900 px-4 py-3 text-sm font-bold text-white">
                <Home size={16} /> Return home
              </Link>
            </div>
          </>
        )}
        </div>
      </div>
    </main>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-start justify-between gap-4 border-b border-gray-200 pb-2 text-sm last:border-0 last:pb-0">
      <span className="shrink-0 font-semibold text-gray-500">{label}</span>
      <span className="break-all text-right font-bold text-gray-900">{value}</span>
    </div>
  );
}
