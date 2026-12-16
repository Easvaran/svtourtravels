"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import Script from "next/script";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  ArrowRight,
  BadgeCheck,
  Car,
  Check,
  CreditCard,
  Loader2,
  LockKeyhole,
  MapPin,
  ShieldCheck,
  Smartphone,
} from "lucide-react";
import toast from "react-hot-toast";
import { useSettings } from "@/lib/SettingsContext";

type PaymentChoiceId = "gpay" | "phonepe" | "paytm" | "other-upi" | "card" | "netbanking";
type GatewayMethod = "upi" | "card" | "netbanking";

interface PaymentBooking {
  bookingReference: string;
  bookingStatus: string;
  paymentStatus: string;
  paymentType: "advance" | "full";
  customer: { name: string; email: string; phone: string };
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
  fare: {
    totalAmount: number;
    paidAmount: number;
    remainingAmount: number;
    distanceCharge: number | null;
    ratePerKm: number | null;
    driverAllowance: number | null;
    amountDueNow: number;
  };
}

interface OrderResponse {
  id: string;
  amount: number;
  currency: string;
  key: string;
  payableAmount: number;
}

interface CheckoutResponse {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
}

const paymentMethods: Array<{
  id: PaymentChoiceId;
  label: string;
  detail: string;
  gatewayMethod: GatewayMethod;
  icon: typeof Smartphone | typeof CreditCard;
  mark?: string;
  accent: string;
}> = [
  { id: "gpay", label: "Google Pay", detail: "UPI app", gatewayMethod: "upi", icon: Smartphone, mark: "G", accent: "text-[#4285f4]" },
  { id: "phonepe", label: "PhonePe", detail: "UPI app", gatewayMethod: "upi", icon: Smartphone, mark: "पे", accent: "text-[#5f259f]" },
  { id: "paytm", label: "Paytm", detail: "UPI app", gatewayMethod: "upi", icon: Smartphone, mark: "P", accent: "text-[#00baf2]" },
  { id: "other-upi", label: "Other UPI", detail: "More UPI apps", gatewayMethod: "upi", icon: Smartphone, accent: "text-[#0870b8]" },
  { id: "card", label: "Cards", detail: "Credit & debit", gatewayMethod: "card", icon: CreditCard, accent: "text-[#0870b8]" },
  { id: "netbanking", label: "Net Banking", detail: "All major banks", gatewayMethod: "netbanking", icon: CreditCard, accent: "text-[#0870b8]" },
];

const formatRupees = (value: number) =>
  `₹${value.toLocaleString("en-IN", { maximumFractionDigits: 0 })}`;

const formatRate = (value: number) =>
  `₹${value.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;

function isPaymentBooking(value: unknown): value is PaymentBooking {
  if (!value || typeof value !== "object") return false;
  const booking = value as Partial<PaymentBooking>;
  return (
    typeof booking.bookingReference === "string" &&
    (booking.paymentType === "advance" || booking.paymentType === "full") &&
    typeof booking.customer?.name === "string" &&
    typeof booking.journey?.pickup === "string" &&
    typeof booking.journey?.destination === "string" &&
    typeof booking.fare?.totalAmount === "number" &&
    typeof booking.fare?.paidAmount === "number" &&
    typeof booking.fare?.remainingAmount === "number" &&
    typeof booking.fare?.amountDueNow === "number"
  );
}

export default function PaymentPage() {
  const router = useRouter();
  const { settings } = useSettings();
  const [reference, setReference] = useState("");
  const [accessToken, setAccessToken] = useState("");
  const [booking, setBooking] = useState<PaymentBooking | null>(null);
  const [loadingBooking, setLoadingBooking] = useState(true);
  const [scriptReady, setScriptReady] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [error, setError] = useState("");
  const [selectedMethod, setSelectedMethod] = useState<PaymentChoiceId>("gpay");
  const idempotencyKey = useRef("");

  useEffect(() => {
    let active = true;
    const activeReference = new URLSearchParams(window.location.search).get("reference") || "";
    const token = activeReference
      ? sessionStorage.getItem(`sv-booking-access:${activeReference}`) || ""
      : "";

    setReference(activeReference);
    setAccessToken(token);
    if (!activeReference || !token) {
      setError("This payment link is incomplete or has expired. Return to your booking and continue again.");
      setLoadingBooking(false);
      return () => {
        active = false;
      };
    }

    fetch(`/api/bookings/${encodeURIComponent(activeReference)}`, {
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
    })
      .then(async (response) => {
        const payload: unknown = await response.json();
        if (!response.ok) {
          const message =
            payload && typeof payload === "object" && "error" in payload && typeof payload.error === "string"
              ? payload.error
              : "Booking details could not be loaded.";
          throw new Error(message);
        }
        if (!isPaymentBooking(payload)) throw new Error("The booking details are incomplete.");
        if (active) setBooking(payload);
      })
      .catch((cause: unknown) => {
        if (active) {
          setError(cause instanceof Error ? cause.message : "Booking details could not be loaded.");
        }
      })
      .finally(() => {
        if (active) setLoadingBooking(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const payableAmount = useMemo(() => {
    return booking?.fare.amountDueNow ?? 0;
  }, [booking]);
  const selectedPaymentMethod = paymentMethods.find((method) => method.id === selectedMethod) ?? paymentMethods[0];

  const startCheckout = async () => {
    if (!booking || !reference || !accessToken) return;
    if (!window.Razorpay || !scriptReady) {
      setError("Secure checkout is still loading. Please try again in a moment.");
      return;
    }

    setProcessing(true);
    setError("");
    try {
      idempotencyKey.current ||= crypto.randomUUID();
      const response = await fetch("/api/razorpay/order", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          bookingReference: reference,
          accessToken,
          idempotencyKey: idempotencyKey.current,
        }),
      });
      const order = await response.json() as Partial<OrderResponse> & { error?: string };
      if (!response.ok || !order.id || !order.amount || !order.key || !order.currency) {
        throw new Error(order.error || "A secure payment order could not be created.");
      }

      const RazorpayCheckout = window.Razorpay;
      if (!RazorpayCheckout || !scriptReady) {
        throw new Error("Secure checkout is still loading. Please try again.");
      }

      const preferredMethod = paymentMethods.find((method) => method.id === selectedMethod);
      if (!preferredMethod) throw new Error("Choose a payment method to continue.");
      const checkout = new RazorpayCheckout({
        key: order.key,
        amount: order.amount,
        currency: order.currency,
        name: settings.websiteName || "SV Tour & Travels",
        description: `Taxi booking ${reference}`,
        order_id: order.id,
        prefill: {
          name: booking.customer.name,
          email: booking.customer.email,
          contact: booking.customer.phone,
        },
        theme: { color: "#0870b8" },
        config: {
          display: {
            blocks: {
              selected: {
                name: preferredMethod.gatewayMethod === "upi"
                  ? "UPI apps"
                  : preferredMethod.label,
                instruments: [{ method: preferredMethod.gatewayMethod }],
              },
            },
            sequence: ["block.selected"],
            preferences: { show_default_blocks: false },
          },
        },
        handler: async (result) => {
          try {
            const verification = await fetch("/api/razorpay/verify", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                bookingReference: reference,
                accessToken,
                razorpay_order_id: result.razorpay_order_id,
                razorpay_payment_id: result.razorpay_payment_id,
                razorpay_signature: result.razorpay_signature,
              }),
            });
            const verificationResult = await verification.json();
            if (!verification.ok || verificationResult.success !== true) {
              toast.error("We’re checking your payment status securely.");
            }
            router.push(`/payment-success?reference=${encodeURIComponent(reference)}`);
          } catch {
            toast.error("We’re checking your payment status securely.");
            router.push(`/payment-success?reference=${encodeURIComponent(reference)}`);
          }
        },
        modal: { ondismiss: () => setProcessing(false) },
      });
      checkout.on("payment.failed", () => {
        setProcessing(false);
        router.push(`/payment-failed?reference=${encodeURIComponent(reference)}`);
      });
      checkout.open();
    } catch (cause) {
      idempotencyKey.current = "";
      setError(cause instanceof Error ? cause.message : "Secure checkout could not be started.");
      setProcessing(false);
    }
  };

  const alreadyPaid = Boolean(
    booking &&
      ["paid", "confirmed"].includes(booking.bookingStatus) &&
      ["partially_paid", "fully_paid"].includes(booking.paymentStatus)
  );

  return (
    <main className="min-h-screen bg-[#f4f8fc] px-4 pb-28 pt-6 sm:py-10 lg:pb-10">
      <Script
        src="https://checkout.razorpay.com/v1/checkout.js"
        strategy="lazyOnload"
        onReady={() => setScriptReady(true)}
        onError={() => setError("Secure checkout could not be loaded. Check your connection and refresh this page.")}
      />
      <div className="mx-auto max-w-6xl">
        <header className="mb-9 flex items-center justify-between gap-4">
          <Link href="/" className="flex items-center gap-3 rounded-xl focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#0870b8]">
            {settings.logoUrl ? (
              <img src={settings.logoUrl} alt={`${settings.websiteName} logo`} className="h-12 max-w-40 object-contain" />
            ) : (
              <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#0870b8] text-white shadow-md shadow-blue-900/15">
                <Car size={22} />
              </span>
            )}
            <span>
              <span className="block text-sm font-black tracking-wide text-slate-900">
                {settings.websiteName || "SV Tour & Travels"}
              </span>
              <span className="block text-xs font-semibold text-slate-500">Taxi booking</span>
            </span>
          </Link>
          <span className="inline-flex items-center gap-2 rounded-full border border-emerald-200 bg-white px-3 py-2 text-xs font-bold text-emerald-700">
            <LockKeyhole size={14} /> Secure payment
          </span>
        </header>

        {loadingBooking ? (
          <section className="rounded-3xl border border-slate-200 bg-white p-12 text-center shadow-sm">
            <Loader2 className="mx-auto mb-4 animate-spin text-[#0870b8]" size={34} />
            <h1 className="text-xl font-black text-slate-900">Loading your booking</h1>
            <p className="mt-2 text-sm text-slate-500">Getting your journey and payment summary ready.</p>
          </section>
        ) : error && !booking ? (
          <section className="mx-auto max-w-xl rounded-3xl border border-slate-200 bg-white p-8 text-center shadow-sm sm:p-12">
            <div className="mx-auto mb-5 flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-50 text-amber-700">
              <ShieldCheck size={26} />
            </div>
            <h1 className="text-2xl font-black text-slate-900">Payment page unavailable</h1>
            <p className="mt-3 text-sm leading-6 text-slate-600">{error}</p>
            <Link href="/" className="mt-7 inline-flex items-center justify-center gap-2 rounded-xl bg-[#0870b8] px-5 py-3 text-sm font-black text-white hover:bg-blue-700">
              <ArrowLeft size={16} /> Return to booking
            </Link>
          </section>
        ) : booking ? (
          <>
            <div className="mb-7">
              <p className="mb-2 text-xs font-black uppercase tracking-[0.18em] text-[#0870b8]">Review &amp; pay</p>
              <h1 className="text-3xl font-black tracking-tight text-slate-950 sm:text-4xl">Your journey, ready to go.</h1>
              <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-600">
                Review your trip and choose how to pay. Razorpay securely processes the selected payment method.
              </p>
            </div>

            <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_390px]">
              <section className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm">
                <div className="bg-[#0d2843] px-6 py-5 text-white sm:px-8">
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <p className="text-xs font-bold uppercase tracking-[0.16em] text-blue-200">Booking summary</p>
                      <p className="mt-2 text-lg font-black text-white">{booking.bookingReference}</p>
                    </div>
                    <span className="rounded-full bg-white/10 px-3 py-1.5 text-xs font-bold text-blue-50">
                      {booking.paymentType === "advance" ? "10% advance" : "Full payment"}
                    </span>
                  </div>
                </div>

                <div className="p-5 sm:p-8">
                  <div className="relative grid gap-5 sm:grid-cols-[1fr_auto_1fr] sm:items-center">
                    <div className="flex gap-3">
                      <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-[#0870b8]">
                        <MapPin size={18} />
                      </span>
                      <div className="min-w-0">
                        <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Pickup</p>
                        <p className="mt-1 break-words text-base font-black text-slate-900">{booking.journey.pickup}</p>
                      </div>
                    </div>
                    <div className="hidden text-slate-300 sm:block"><ArrowRight size={20} /></div>
                    <div className="flex gap-3">
                      <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
                        <MapPin size={18} />
                      </span>
                      <div className="min-w-0">
                        <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Drop-off</p>
                        <p className="mt-1 break-words text-base font-black text-slate-900">{booking.journey.destination}</p>
                      </div>
                    </div>
                  </div>

                  <div className="mt-7 grid grid-cols-2 gap-x-4 gap-y-5 border-t border-slate-100 pt-6 sm:grid-cols-3">
                    <SummaryItem label="Travel date" value={booking.journey.travelDate || "To be confirmed"} />
                    <SummaryItem label="Departure" value={booking.journey.time || "To be confirmed"} />
                    <SummaryItem label="Trip" value={booking.journey.tripType || "One way"} />
                    {booking.journey.returnDate && <SummaryItem label="Return date" value={booking.journey.returnDate} />}
                    <SummaryItem label="Passengers" value={String(booking.journey.passengers)} />
                    <SummaryItem label="Vehicle" value={booking.journey.vehicle || "Taxi"} />
                  </div>
                </div>
              </section>

              <aside className="h-fit rounded-3xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7 lg:sticky lg:top-6">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="text-[#0870b8]" size={19} />
                  <h2 className="text-lg font-black text-slate-900">Fare &amp; payment</h2>
                </div>
                <div className="mt-5 space-y-3 border-b border-slate-100 pb-5">
                  {booking.fare.distanceCharge !== null && booking.journey.distanceKm > 0 && (
                    <PriceRow
                      label={`${booking.journey.distanceKm} km × ${formatRate(booking.fare.ratePerKm ?? 0)}/km`}
                      value={formatRupees(booking.fare.distanceCharge)}
                    />
                  )}
                  {booking.fare.driverAllowance !== null && booking.fare.driverAllowance > 0 && (
                    <PriceRow label="Driver allowance" value={formatRupees(booking.fare.driverAllowance)} />
                  )}
                  <PriceRow label="Total trip fare" value={formatRupees(booking.fare.totalAmount)} />
                  {booking.fare.paidAmount > 0 && (
                    <PriceRow label="Paid so far" value={`− ${formatRupees(booking.fare.paidAmount)}`} />
                  )}
                  <PriceRow
                    label={booking.paymentType === "advance" && booking.fare.paidAmount === 0 ? "10% advance due now" : "Due now"}
                    value={formatRupees(payableAmount)}
                    prominent
                  />
                </div>

                <fieldset className="mt-5">
                  <legend className="mb-3 text-xs font-black uppercase tracking-wider text-slate-500">Select how to pay</legend>
                  <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-2">
                    {paymentMethods.map(({ id, label, detail, icon: Icon, mark, accent }) => {
                      const selected = selectedMethod === id;
                      return (
                        <button
                          key={id}
                          type="button"
                          aria-pressed={selected}
                          onClick={() => setSelectedMethod(id)}
                          className={`min-h-[82px] rounded-2xl border p-3 text-left transition-all focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0870b8] ${
                            selected
                              ? "border-[#0870b8] bg-blue-50/70 shadow-sm ring-1 ring-[#0870b8]/20"
                              : "border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50"
                          }`}
                        >
                          <span className="flex items-center justify-between">
                            <span className={`flex h-7 min-w-7 items-center justify-center rounded-lg bg-white px-1 text-sm font-black shadow-sm ${accent}`}>
                              {mark || <Icon size={16} />}
                            </span>
                            {selected && <Check size={15} className="text-[#0870b8]" />}
                          </span>
                          <span className="mt-2 block text-xs font-black text-slate-900">{label}</span>
                          <span className="mt-0.5 block text-[10px] font-medium text-slate-500">{detail}</span>
                        </button>
                      );
                    })}
                  </div>
                </fieldset>

                <div className="mt-4 flex items-center justify-between gap-3 rounded-xl bg-slate-50 px-3.5 py-3">
                  <div className="min-w-0">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Selected payment method</p>
                    <p className="mt-0.5 truncate text-sm font-black text-slate-900">{selectedPaymentMethod.label}</p>
                  </div>
                  <span className="shrink-0 rounded-full bg-white px-2.5 py-1 text-[10px] font-bold text-slate-600 ring-1 ring-slate-200">
                    {selectedPaymentMethod.gatewayMethod === "upi" ? "UPI" : selectedPaymentMethod.label}
                  </span>
                </div>

                {selectedPaymentMethod.gatewayMethod === "upi" && (
                  <p className="mt-3 text-[11px] leading-5 text-slate-500">
                    Razorpay opens its secure UPI checkout, where you can choose an available app such as Google Pay, PhonePe or Paytm. The selected UPI option here filters checkout to UPI; app availability is confirmed by Razorpay.
                  </p>
                )}

                {error && <p role="alert" className="mt-4 rounded-xl bg-red-50 p-3 text-xs leading-5 text-red-700">{error}</p>}

                <button
                  type="button"
                  disabled={processing || alreadyPaid || payableAmount <= 0 || !scriptReady}
                  onClick={startCheckout}
                  className="mt-5 hidden min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#0870b8] px-4 py-3 text-sm font-black text-white shadow-md shadow-blue-900/10 transition-colors hover:bg-blue-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0870b8] disabled:cursor-not-allowed disabled:opacity-55 lg:flex"
                >
                  {processing ? <Loader2 size={17} className="animate-spin" /> : <LockKeyhole size={16} />}
                  <span>{alreadyPaid ? "Payment already received" : !scriptReady ? "Preparing secure checkout…" : `Pay ${formatRupees(payableAmount)}`}</span>
                  {!processing && !alreadyPaid && scriptReady && <ArrowRight size={16} />}
                </button>

                <p className="mt-4 flex items-start gap-2 text-[11px] leading-5 text-slate-500">
                  <ShieldCheck className="mt-0.5 shrink-0 text-emerald-600" size={15} />
                  <span>Payment details are entered only in Razorpay’s secure checkout. Your booking is confirmed only after our server verifies the payment.</span>
                </p>
              </aside>
            </div>

            <div className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white/95 px-4 py-3 shadow-[0_-8px_24px_rgba(15,23,42,0.08)] backdrop-blur lg:hidden">
              <div className="mx-auto flex max-w-6xl items-center gap-4">
                <div className="min-w-0 flex-1">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Payable now</p>
                  <p className="truncate text-lg font-black text-slate-900">{formatRupees(payableAmount)}</p>
                  <p className="truncate text-[10px] font-semibold text-slate-500">via {selectedPaymentMethod.label}</p>
                </div>
                <button
                  type="button"
                  disabled={processing || alreadyPaid || payableAmount <= 0 || !scriptReady}
                  onClick={startCheckout}
                  className="flex min-h-12 flex-1 items-center justify-center gap-2 rounded-xl bg-[#0870b8] px-4 py-3 text-sm font-black text-white shadow-md shadow-blue-900/10 transition-colors hover:bg-blue-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0870b8] disabled:cursor-not-allowed disabled:opacity-55"
                >
                  {processing ? <Loader2 size={17} className="animate-spin" /> : <LockKeyhole size={16} />}
                  <span>{alreadyPaid ? "Already paid" : !scriptReady ? "Preparing…" : `Pay ${formatRupees(payableAmount)}`}</span>
                </button>
              </div>
            </div>

            <div className="mt-6 flex items-center justify-center gap-2 text-xs font-semibold text-slate-500">
              <BadgeCheck size={15} className="text-emerald-600" />
              <span>Booking and payment status are verified by our server.</span>
            </div>
          </>
        ) : null}
      </div>
    </main>
  );
}

function SummaryItem({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0">
      <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">{label}</p>
      <p className="mt-1 truncate text-sm font-bold text-slate-800">{value}</p>
    </div>
  );
}

function PriceRow({ label, value, prominent = false }: { label: string; value: string; prominent?: boolean }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className={`text-sm ${prominent ? "font-black text-slate-900" : "font-semibold text-slate-500"}`}>{label}</span>
      <span className={`${prominent ? "text-lg font-black text-[#0870b8]" : "text-sm font-bold text-slate-700"}`}>{value}</span>
    </div>
  );
}
