"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, Building2, CreditCard, Loader2, QrCode, ShieldCheck, Smartphone, Wallet } from "lucide-react";
import toast from "react-hot-toast";
import Script from "next/script";
import { useSettings } from "@/lib/SettingsContext";

export interface TaxiBookingDraft {
  name: string;
  phone: string;
  whatsappNumber: string;
  whatsappConsent: boolean;
  email: string;
  pickupCity: string;
  dropCity: string;
  pickupPlaceId: string | null;
  pickupLatitude: number | null;
  pickupLongitude: number | null;
  dropPlaceId: string | null;
  dropLatitude: number | null;
  dropLongitude: number | null;
  date: string;
  time: string;
  tripType: "one-way" | "round-trip";
  returnDate: string;
  passengerCount: number;
  vehicleId: string;
  instructions: string;
}

interface PaymentButtonProps {
  booking: TaxiBookingDraft;
  paymentType?: "advance" | "full";
  paymentPageFlow?: boolean;
  termsAccepted?: boolean;
  onBookingCreated?: () => void;
}

interface BookingSession {
  bookingReference: string;
  accessToken: string;
}

interface OrderResponse {
  id: string;
  amount: number;
  currency: string;
  key: string;
  payableAmount: number;
}

interface RazorpayCheckoutResponse {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
}

interface RazorpayOptions {
  key: string;
  amount: number;
  currency: string;
  name: string;
  description: string;
  image?: string;
  order_id: string;
  prefill: { name: string; email?: string; contact: string };
  theme: { color: string };
  config?: {
    display: {
      blocks: Record<string, { name: string; instruments: Array<{ method: "upi" | "card" | "netbanking" | "wallet" }> }>;
      sequence: string[];
      preferences: { show_default_blocks: boolean };
    };
  };
  handler: (response: RazorpayCheckoutResponse) => void;
  modal: { ondismiss: () => void };
}

interface RazorpayInstance {
  open: () => void;
  on: (event: "payment.failed", callback: (response: { error?: { description?: string } }) => void) => void;
}

declare global {
  interface Window {
    Razorpay?: new (options: RazorpayOptions) => RazorpayInstance;
  }
}

export default function PaymentButton({
  booking,
  paymentType = "advance",
  paymentPageFlow = false,
  termsAccepted = true,
  onBookingCreated = () => {},
}: PaymentButtonProps) {
  const [loading, setLoading] = useState(false);
  const [scriptReady, setScriptReady] = useState(false);
  const [serverBooking, setServerBooking] = useState<BookingSession | null>(null);
  const requestId = useRef("");
  const accessToken = useRef("");
  const idempotencyKey = useRef("");
  const [selectedMethod, setSelectedMethod] = useState<"upi" | "card" | "netbanking" | "wallet">("upi");
  const router = useRouter();
  const { settings } = useSettings();

  const handlePayment = async () => {
    if (!booking.vehicleId || !booking.pickupCity || !booking.dropCity || !booking.date) {
      toast.error("Online checkout is currently available for taxi bookings only.");
      return;
    }
    if (!termsAccepted) {
      toast.error("Please accept the booking terms and cancellation policy.");
      return;
    }
    if (!paymentPageFlow && (!scriptReady || !window.Razorpay)) {
      toast.error("Secure checkout is still loading. Please try again.");
      return;
    }

    setLoading(true);
    try {
      let activeBooking = serverBooking;
      if (!activeBooking) {
        requestId.current ||= crypto.randomUUID();
        if (!accessToken.current) {
          const bytes = crypto.getRandomValues(new Uint8Array(32));
          accessToken.current = btoa(bytes.reduce((value, byte) => value + String.fromCharCode(byte), ""))
            .replace(/\+/g, "-")
            .replace(/\//g, "_")
            .replace(/=+$/, "");
        }
        const bookingResponse = await fetch("/api/bookings", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            ...booking,
            paymentType,
            clientRequestId: requestId.current,
            accessToken: accessToken.current,
          }),
        });
        const bookingData = await bookingResponse.json();
        if (!bookingResponse.ok) throw new Error(bookingData.error || "Could not create the booking.");
        activeBooking = {
          bookingReference: bookingData.bookingReference,
          accessToken: bookingData.accessToken,
        };
        setServerBooking(activeBooking);
        onBookingCreated();
      }

      sessionStorage.setItem(`sv-booking-access:${activeBooking.bookingReference}`, activeBooking.accessToken);
      if (paymentPageFlow) {
        router.push(`/payment?reference=${encodeURIComponent(activeBooking.bookingReference)}`);
        return;
      }

      idempotencyKey.current ||= crypto.randomUUID();
      const orderResponse = await fetch("/api/razorpay/order", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          bookingReference: activeBooking.bookingReference,
          accessToken: activeBooking.accessToken,
          idempotencyKey: idempotencyKey.current,
        }),
      });
      const orderData = await orderResponse.json() as Partial<OrderResponse> & { error?: string };
      if (!orderResponse.ok || !orderData.id || !orderData.amount || !orderData.key || !orderData.currency) {
        throw new Error(orderData.error || "Could not create a secure payment order.");
      }

      const RazorpayCheckout = window.Razorpay;
      if (!RazorpayCheckout || !scriptReady) {
        throw new Error("Secure checkout is still loading. Please try again.");
      }

      const razorpay = new RazorpayCheckout({
        key: orderData.key,
        amount: orderData.amount,
        currency: orderData.currency,
        name: "SV TOUR & TRAVELS",
        description: `Taxi booking ${activeBooking.bookingReference}`,
        ...(settings.logoUrl?.trim() ? { image: settings.logoUrl.trim() } : {}),
        order_id: orderData.id,
        prefill: { name: booking.name, email: booking.email, contact: booking.phone },
        theme: { color: "#0870b8" },
        handler: async (response) => {
          try {
            const verificationResponse = await fetch("/api/razorpay/verify", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                bookingReference: activeBooking.bookingReference,
                accessToken: activeBooking.accessToken,
                razorpay_order_id: response.razorpay_order_id,
                razorpay_payment_id: response.razorpay_payment_id,
                razorpay_signature: response.razorpay_signature,
              }),
            });
            const verification = await verificationResponse.json();
            if (!verificationResponse.ok || verification.success !== true) {
              throw new Error(verification.error || "Payment has not been verified yet.");
            }
            toast.success("Payment verified. Your booking is being confirmed.");
            router.push(`/payment-success?reference=${encodeURIComponent(activeBooking.bookingReference)}`);
          } catch (error) {
            toast.error(error instanceof Error ? error.message : "Payment verification is pending.");
            router.push(`/payment-success?reference=${encodeURIComponent(activeBooking.bookingReference)}`);
          } finally {
            setLoading(false);
          }
        },
        modal: {
          ondismiss: () => setLoading(false),
        },
      });
      razorpay.on("payment.failed", (response) => {
        toast.error(response.error?.description || "Payment was not completed. You can try again.");
        idempotencyKey.current = "";
        setLoading(false);
      });
      razorpay.open();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Payment initialization failed.");
      idempotencyKey.current = "";
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      {paymentPageFlow ? (
        <button
          type="button"
          disabled={loading || !termsAccepted}
          onClick={handlePayment}
          className="flex w-full items-center justify-center gap-2.5 rounded-xl bg-[#0870b8] py-3.5 text-sm font-black text-white shadow-lg shadow-blue-900/10 transition-all hover:bg-blue-700 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50"
        >
          {loading ? (
            <Loader2 size={18} className="animate-spin" />
          ) : (
            <>
              <ShieldCheck size={16} />
              <span>Continue to payment</span>
              <ArrowRight size={16} />
            </>
          )}
        </button>
      ) : (
        <>
          <Script
            src="https://checkout.razorpay.com/v1/checkout.js"
            strategy="lazyOnload"
            onReady={() => setScriptReady(true)}
          />
          <div className="space-y-4 rounded-2xl border border-gray-200 bg-white p-4 shadow-sm">
            <div className="flex items-center justify-between border-b border-gray-100 pb-2.5">
              <div className="flex items-center gap-2 text-[#0870b8] text-[11px] font-black uppercase tracking-wider">
                <ShieldCheck size={15} />
                <span>SV TOUR &amp; TRAVELS · Secure Payment</span>
              </div>
              <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full">
                {paymentType === "advance" ? "10% Advance" : "Full Payment"}
              </span>
            </div>

            <div className="space-y-1.5">
              <p className="text-[10px] font-bold uppercase tracking-wider text-gray-400">Select Payment Method</p>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {[
                  { id: "upi", label: "UPI / QR", icon: QrCode },
                  { id: "card", label: "Cards", icon: CreditCard },
                  { id: "netbanking", label: "Net Banking", icon: Building2 },
                  { id: "wallet", label: "Wallets", icon: Wallet },
                ].map((method) => {
                  const active = selectedMethod === method.id;
                  return (
                    <button
                      key={method.id}
                      type="button"
                      onClick={() => setSelectedMethod(method.id as "upi" | "card" | "netbanking" | "wallet")}
                      className={`flex items-center justify-center gap-1.5 rounded-xl border px-2.5 py-2 text-xs font-bold transition-all ${
                        active
                          ? "border-[#0870b8] bg-[#0870b8]/5 text-[#0870b8] ring-1 ring-[#0870b8]/20"
                          : "border-gray-200 bg-gray-50/50 text-gray-600 hover:border-gray-300"
                      }`}
                    >
                      <method.icon size={14} />
                      <span>{method.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <button
              type="button"
              disabled={loading || !termsAccepted}
              onClick={handlePayment}
              className="flex w-full items-center justify-center gap-2.5 rounded-xl bg-gradient-to-r from-[#0870b8] to-blue-700 py-3 text-sm font-black text-white shadow-lg shadow-blue-900/10 transition-all hover:-translate-y-0.5 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50"
            >
              {loading ? (
                <Loader2 size={18} className="animate-spin" />
              ) : (
                <>
                  <Smartphone size={16} />
                  <span>Proceed to Secure Pay</span>
                  <ArrowRight size={16} />
                </>
              )}
            </button>

            <p className="flex items-center justify-center gap-1.5 border-t border-gray-100 pt-2.5 text-[10px] font-semibold text-gray-400">
              <ShieldCheck size={13} className="text-emerald-500" />
              <span>256-bit SSL encrypted · Processed securely via Razorpay</span>
            </p>
          </div>
        </>
      )}
    </div>
  );
}
