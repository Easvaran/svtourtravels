"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import Script from "next/script";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  ArrowRight,
  BadgeCheck,
  Building2,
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

interface QrCodeResponse {
  id: string;
  image_url: string;
  paid?: boolean;
}

interface CheckoutResponse {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
}

type RazorpayIntentResponse = CheckoutResponse;

interface RazorpayIntentFailure {
  error?: { description?: string };
  description?: string;
}

interface RazorpayIntentInstance {
  on(event: "payment.success", callback: (response: RazorpayIntentResponse) => void): void;
  on(event: "payment.error", callback: (response: RazorpayIntentFailure) => void): void;
  createPayment: (
    payment: {
      amount: number;
      method: "upi";
      contact: string;
      email?: string;
      order_id: string;
    },
    options: { app: "phonepe" }
  ) => void;
}

interface RazorpayIntentConstructor {
  new (options: { key: string }): RazorpayIntentInstance;
}

declare global {
  interface Window {
    RazorpayCustom?: RazorpayIntentConstructor;
  }
}

const RAZORPAY_UPI_INTENT_APPS = ["gpay", "phonepe", "paytm", "cred", "amazonpay", "bhim"] as const;

const devPaymentLog = (event: string, details: Record<string, unknown>) => {
  if (process.env.NODE_ENV === "development") {
    console.log("[payment-flow]", event, details);
  }
};

const paymentMethods: Array<{
  id: PaymentChoiceId;
  label: string;
  detail: string;
  gatewayMethod: GatewayMethod;
  icon: typeof Smartphone | typeof CreditCard | typeof Building2;
  mark?: string;
  accent: string;
}> = [
  { id: "gpay", label: "Google Pay", detail: "UPI app", gatewayMethod: "upi", icon: Smartphone, mark: "G", accent: "text-[#4285f4]" },
  { id: "phonepe", label: "PhonePe", detail: "UPI app", gatewayMethod: "upi", icon: Smartphone, mark: "पे", accent: "text-[#5f259f]" },
  { id: "paytm", label: "Paytm", detail: "UPI app", gatewayMethod: "upi", icon: Smartphone, mark: "P", accent: "text-[#00baf2]" },
  { id: "other-upi", label: "Other UPI", detail: "More UPI apps", gatewayMethod: "upi", icon: Smartphone, accent: "text-[#0870b8]" },
  { id: "card", label: "Cards", detail: "Credit & debit", gatewayMethod: "card", icon: CreditCard, accent: "text-[#0870b8]" },
  { id: "netbanking", label: "Net Banking", detail: "All major banks", gatewayMethod: "netbanking", icon: Building2, accent: "text-[#0870b8]" },
];

const formatRupees = (value: number) =>
  `₹${value.toLocaleString("en-IN", { maximumFractionDigits: 0 })}`;

const formatRate = (value: number) =>
  `₹${value.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;

const optionalPaymentEmail = (value?: string) => {
  const email = value?.trim() || "";
  return email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
    ? email
    : undefined;
};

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
  const [intentScriptSettled, setIntentScriptSettled] = useState(false);
  const [intentScriptReady, setIntentScriptReady] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [preparingPaymentOrder, setPreparingPaymentOrder] = useState(false);
  const [paymentOrderFailed, setPaymentOrderFailed] = useState(false);
  const [paymentOrder, setPaymentOrder] = useState<OrderResponse | null>(null);
  const [qrCode, setQrCode] = useState<QrCodeResponse | null>(null);
  const [creatingQrCode, setCreatingQrCode] = useState(false);
  const [closingQrCode, setClosingQrCode] = useState(false);
  const [customerEmail, setCustomerEmail] = useState("");
  const [error, setError] = useState("");
  const [selectedMethod, setSelectedMethod] = useState<PaymentChoiceId>("gpay");
  const idempotencyKey = useRef("");
  const processingRef = useRef(false);
  const paymentOrderRequest = useRef<Promise<OrderResponse | null> | null>(null);
  const qrCodeRequest = useRef(false);
  const intentTimeout = useRef<ReturnType<typeof setTimeout> | null>(null);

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
  const SelectedPaymentMethodIcon = selectedPaymentMethod.icon;
  const isMobileDevice =
    typeof navigator !== "undefined" && /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
  const isAndroidDevice =
    typeof navigator !== "undefined" && /Android/i.test(navigator.userAgent);
  const phonePeIntentSelected = isAndroidDevice && selectedMethod === "phonepe";
  const desktopPhonePeSelected = !isMobileDevice && selectedMethod === "phonepe";

  const createPaymentOrder = useCallback(async (): Promise<OrderResponse> => {
    if (!booking || !reference || !accessToken) {
      throw new Error("Booking details are not ready for payment.");
    }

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
    return order as OrderResponse;
  }, [accessToken, booking, reference]);

  const preparePaymentOrder = useCallback(async (): Promise<OrderResponse | null> => {
    if (paymentOrder) return paymentOrder;
    if (paymentOrderRequest.current) return paymentOrderRequest.current;

    setPreparingPaymentOrder(true);
    setPaymentOrderFailed(false);
    setError("");
    const request = createPaymentOrder()
      .then((order) => {
        setPaymentOrder(order);
        return order;
      })
      .catch((cause: unknown) => {
        idempotencyKey.current = "";
        setPaymentOrderFailed(true);
        setError(cause instanceof Error ? cause.message : "A secure payment order could not be created.");
        return null;
      });
    paymentOrderRequest.current = request;
    void request.then(() => {
        if (paymentOrderRequest.current === request) {
          paymentOrderRequest.current = null;
          setPreparingPaymentOrder(false);
        }
    });
    return request;
  }, [createPaymentOrder, paymentOrder]);

  const createDesktopQrCode = useCallback(async () => {
    if (qrCode || qrCodeRequest.current || !reference || !accessToken) return;

    qrCodeRequest.current = true;
    setCreatingQrCode(true);
    setError("");
    try {
      const response = await fetch("/api/razorpay/qr-code", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          bookingReference: reference,
          accessToken,
        }),
      });
      const result = await response.json() as Partial<QrCodeResponse> & { error?: string };
      if (!response.ok || !result.id || !result.image_url) {
        throw new Error(result.error || "A Razorpay UPI QR code could not be created.");
      }
      setQrCode({ id: result.id, image_url: result.image_url, paid: result.paid });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "A Razorpay UPI QR code could not be created.");
    } finally {
      qrCodeRequest.current = false;
      setCreatingQrCode(false);
    }
  }, [accessToken, qrCode, reference]);

  const clearIntentTimeout = () => {
    if (intentTimeout.current) {
      clearTimeout(intentTimeout.current);
      intentTimeout.current = null;
    }
  };

  useEffect(() => () => {
    if (intentTimeout.current) clearTimeout(intentTimeout.current);
  }, []);

  const handlePaymentSuccess = async (result: CheckoutResponse) => {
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
    } catch {
      toast.error("We’re checking your payment status securely.");
    }
    processingRef.current = false;
    setProcessing(false);
    router.push(`/payment-success?reference=${encodeURIComponent(reference)}`);
  };

  const launchPhonePeIntent = () => {
    devPaymentLog("phonepe-launch-request", {
      selectedMethod,
      isAndroidDevice,
      customCheckoutLoaded: intentScriptReady && Boolean(window.RazorpayCustom),
      phonePeSupported: RAZORPAY_UPI_INTENT_APPS.includes("phonepe"),
      supportedApps: [...RAZORPAY_UPI_INTENT_APPS],
    });
    if (!isAndroidDevice) {
      devPaymentLog("phonepe-launch-blocked", { reason: "PhonePe Custom Checkout is Android-only" });
      setError("PhonePe UPI Intent is available only on Android. Use the desktop QR or choose another method.");
      return;
    }
    if (!booking || !paymentOrder || processingRef.current) return;
    if (!intentScriptReady || !window.RazorpayCustom) {
      devPaymentLog("phonepe-launch-blocked", { reason: "Razorpay Custom Checkout unavailable" });
      setError("PhonePe could not be opened because Razorpay UPI Intent is unavailable. Try again or choose another method.");
      return;
    }

    const email = optionalPaymentEmail(booking.customer.email);

    processingRef.current = true;
    setProcessing(true);
    setError("");
    try {
      const intentCheckout = new window.RazorpayCustom({ key: paymentOrder.key });
      intentCheckout.on("payment.success", (result) => {
        void handlePaymentSuccess(result);
      });
      intentCheckout.on("payment.error", (result) => {
        devPaymentLog("phonepe-payment-error", {
          description: result.error?.description || result.description || "Unknown PhonePe payment error",
        });
        processingRef.current = false;
        setProcessing(false);
        setError(
          result.error?.description ||
            result.description ||
            "PhonePe could not be opened or the payment was cancelled. Check that the app is installed and try again."
        );
      });
      devPaymentLog("custom-createPayment-call", { app: "phonepe", orderId: paymentOrder.id, amount: paymentOrder.amount });
      intentCheckout.createPayment(
        {
          amount: paymentOrder.amount,
          method: "upi",
          contact: booking.customer.phone,
          email,
          order_id: paymentOrder.id,
        },
        { app: "phonepe" }
      );
    } catch (cause) {
      devPaymentLog("phonepe-launch-error", { message: cause instanceof Error ? cause.message : String(cause) });
      processingRef.current = false;
      setProcessing(false);
      setError(
        cause instanceof Error
          ? `PhonePe could not be opened: ${cause.message}`
          : "PhonePe could not be opened. Check that the app is installed and try again."
      );
    }
  };

  const selectPaymentMethod = async (id: PaymentChoiceId) => {
    if (closingQrCode) return;
    if (qrCode && id !== "phonepe") {
      setClosingQrCode(true);
      setError("");
      try {
        const response = await fetch("/api/razorpay/qr-code", {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ bookingReference: reference, accessToken }),
        });
        const result = await response.json() as { error?: string };
        if (!response.ok) {
          throw new Error(result.error || "The payment QR code could not be cancelled.");
        }
        setQrCode(null);
        setSelectedMethod(id);
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : "The payment QR code could not be cancelled.");
      } finally {
        setClosingQrCode(false);
      }
      return;
    }

    setSelectedMethod(id);
    setError("");
    if (id !== "phonepe") return;
    if (!paymentOrder) {
      void preparePaymentOrder();
      return;
    }
    if (isAndroidDevice) {
      devPaymentLog("phonepe-selected", {
        selectedMethod: id,
        action: "Waiting for explicit Pay button",
        customCheckoutLoaded: intentScriptReady && Boolean(window.RazorpayCustom),
        phonePeSupported: RAZORPAY_UPI_INTENT_APPS.includes("phonepe"),
      });
    } else if (!isMobileDevice) {
      void createDesktopQrCode();
    }
  };

  const startCheckout = async () => {
    if (!booking || !reference || !accessToken) return;
    if (processingRef.current) return;
    devPaymentLog("pay-button-request", {
      selectedMethod,
      isAndroidDevice,
      isMobileDevice,
      customCheckoutLoaded: intentScriptReady && Boolean(window.RazorpayCustom),
    });
    if (selectedMethod === "phonepe") {
      if (isAndroidDevice) {
        launchPhonePeIntent();
        return;
      }
      if (!isMobileDevice) {
        devPaymentLog("phonepe-launch-blocked", { reason: "Desktop uses QR; standard checkout is not allowed" });
        return;
      }
      // iPhone/iPad may use standard Razorpay checkout; Android never falls through here.
    }
    if (!window.Razorpay || !scriptReady) {
      setError("Secure checkout is still loading. Please try again in a moment.");
      return;
    }

    processingRef.current = true;
    setProcessing(true);
    setError("");
    try {
      const order = paymentOrder || await preparePaymentOrder();
      if (!order) {
        processingRef.current = false;
        setProcessing(false);
        return;
      }

      const RazorpayCheckout = window.Razorpay;
      if (!RazorpayCheckout || !scriptReady) {
        throw new Error("Secure checkout is still loading. Please try again.");
      }

      const preferredMethod = paymentMethods.find((method) => method.id === selectedMethod);
      if (!preferredMethod) throw new Error("Choose a payment method to continue.");
      const email = optionalPaymentEmail(booking.customer.email);

      const checkout = new RazorpayCheckout({
        key: order.key,
        amount: order.amount,
        currency: order.currency,
        name: settings.websiteName || "SV Tour & Travels",
        description: `Taxi booking ${reference}`,
        order_id: order.id,
        prefill: {
          name: booking.customer.name,
          contact: booking.customer.phone,
          ...(email ? { email } : {}),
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
        handler: handlePaymentSuccess,
        modal: {
          ondismiss: () => {
            processingRef.current = false;
            setProcessing(false);
          },
        },
      });
      checkout.on("payment.failed", () => {
        processingRef.current = false;
        setProcessing(false);
        router.push(`/payment-failed?reference=${encodeURIComponent(reference)}`);
      });
      devPaymentLog("standard-checkout-open", { selectedMethod, executed: true });
      checkout.open();
    } catch (cause) {
      idempotencyKey.current = "";
      processingRef.current = false;
      setError(cause instanceof Error ? cause.message : "Secure checkout could not be started.");
      setProcessing(false);
    }
  };

  const alreadyPaid = Boolean(
    booking &&
      ["paid", "confirmed"].includes(booking.bookingStatus) &&
      ["partially_paid", "fully_paid"].includes(booking.paymentStatus)
  );

  useEffect(() => {
    if (booking && !alreadyPaid) void preparePaymentOrder();
  }, [alreadyPaid, booking, preparePaymentOrder]);

  useEffect(() => {
    if (!isMobileDevice && selectedMethod === "phonepe" && paymentOrder && !alreadyPaid) {
      void createDesktopQrCode();
    }
  }, [alreadyPaid, createDesktopQrCode, isMobileDevice, paymentOrder, selectedMethod]);

  return (
    <main className="min-h-screen bg-gradient-to-br from-[#edf5fb] via-[#f8fafc] to-[#eaf5f3] px-4 pb-32 pt-5 sm:px-6 sm:pb-32 sm:pt-8 lg:pb-10">
      <Script
        src="https://checkout.razorpay.com/v1/razorpay.js"
        strategy="lazyOnload"
        onReady={() => {
          window.RazorpayCustom = window.Razorpay as unknown as RazorpayIntentConstructor;
          devPaymentLog("custom-checkout-script-loaded", {
            loaded: Boolean(window.RazorpayCustom),
            phonePeSupported: RAZORPAY_UPI_INTENT_APPS.includes("phonepe"),
          });
          setIntentScriptReady(true);
          setIntentScriptSettled(true);
        }}
        onError={() => {
          devPaymentLog("custom-checkout-script-error", { reason: "Razorpay UPI Intent script failed to load" });
          setError("PhonePe UPI Intent could not be loaded. Choose another payment method or refresh the page.");
          setIntentScriptSettled(true);
        }}
      />
      {intentScriptSettled && (
        <Script
          src="https://checkout.razorpay.com/v1/checkout.js"
          strategy="lazyOnload"
          onReady={() => {
            devPaymentLog("standard-checkout-script-loaded", { loaded: Boolean(window.Razorpay) });
            setScriptReady(true);
          }}
          onError={() => setError("Secure checkout could not be loaded. Check your connection and refresh this page.")}
        />
      )}
      <div className="mx-auto max-w-7xl">
        <header className="mb-8 flex items-center justify-between gap-4 sm:mb-10">
          <Link href="/" className="flex items-center gap-3 rounded-xl focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#0870b8]">
            {settings.logoUrl ? (
              <img src={settings.logoUrl} alt={`${settings.websiteName} logo`} className="h-11 max-w-40 object-contain sm:h-12" />
            ) : (
              <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-br from-[#0870b8] to-[#0d9488] text-white shadow-lg shadow-blue-900/15">
                <Car size={22} />
              </span>
            )}
            <span>
              <span className="block text-sm font-black tracking-wide text-[#0d2843] sm:text-base">
                {settings.websiteName || "SV Tour & Travels"}
              </span>
              <span className="mt-0.5 block text-[11px] font-semibold tracking-wide text-slate-500">TAXI BOOKING</span>
            </span>
          </Link>
          <span className="inline-flex shrink-0 items-center gap-2 rounded-full border border-emerald-200/80 bg-white/85 px-3 py-2 text-[11px] font-bold text-emerald-800 shadow-sm sm:px-4 sm:text-xs">
            <span className="flex h-6 w-6 items-center justify-center rounded-full bg-emerald-50">
              <LockKeyhole size={13} />
            </span>
            <span>Secure checkout</span>
          </span>
        </header>

        {loadingBooking ? (
          <section className="rounded-[28px] border border-white/80 bg-white/90 p-10 text-center shadow-[0_24px_70px_-44px_rgba(13,40,67,0.35)] sm:p-14">
            <Loader2 className="mx-auto mb-4 animate-spin text-[#0870b8]" size={34} />
            <h1 className="text-xl font-black text-slate-900">Loading your booking</h1>
            <p className="mt-2 text-sm text-slate-500">Getting your journey and payment summary ready.</p>
          </section>
        ) : error && !booking ? (
          <section className="mx-auto max-w-xl rounded-[28px] border border-white/80 bg-white/90 p-7 text-center shadow-[0_24px_70px_-44px_rgba(13,40,67,0.35)] sm:p-12">
            <div className="mx-auto mb-5 flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-50 text-amber-700 ring-1 ring-amber-100">
              <ShieldCheck size={26} />
            </div>
            <h1 className="text-2xl font-black text-slate-900">Payment page unavailable</h1>
            <p className="mt-3 text-sm leading-6 text-slate-600">{error}</p>
            <Link href="/" className="mt-7 inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#0870b8] to-[#0d9488] px-5 py-3 text-sm font-black text-white shadow-lg shadow-blue-900/15 transition-all duration-200 hover:-translate-y-0.5 hover:shadow-xl">
              <ArrowLeft size={16} /> Return to booking
            </Link>
          </section>
        ) : booking ? (
          <>
            <div className="mb-6 flex flex-col gap-4 sm:mb-8 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <p className="mb-2 text-[11px] font-black uppercase tracking-[0.2em] text-[#0870b8]">Review &amp; pay</p>
                <h1 className="text-[30px] font-black leading-tight tracking-[-0.04em] text-[#0d2843] sm:text-4xl lg:text-[42px]">
                  Your journey, ready to go.
                </h1>
                <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-600 sm:text-[15px]">
                  Check your trip details and fare, then continue with your preferred secure payment method.
                </p>
              </div>
              <div className="flex items-center gap-2 self-start rounded-xl border border-white/80 bg-white/75 px-3.5 py-2.5 text-xs font-semibold text-slate-600 shadow-sm sm:self-auto">
                <ShieldCheck size={16} className="shrink-0 text-emerald-600" />
                <span>Verified securely by our server</span>
              </div>
            </div>

            <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1.25fr)_minmax(360px,0.75fr)] lg:gap-7">
              <section className="overflow-hidden rounded-[26px] border border-white/90 bg-white shadow-[0_24px_70px_-44px_rgba(13,40,67,0.38)]">
                <div className="relative overflow-hidden bg-gradient-to-r from-[#0d2843] via-[#123b59] to-[#0870b8] px-5 py-5 text-white sm:px-8 sm:py-6">
                  <div className="absolute -right-10 -top-20 h-48 w-48 rounded-full border border-white/10" aria-hidden="true" />
                  <div className="absolute -right-2 -top-12 h-32 w-32 rounded-full border border-white/10" aria-hidden="true" />
                  <div className="relative flex items-start justify-between gap-4">
                    <div className="min-w-0">
                      <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-blue-100/80">Booking reference</p>
                      <p className="mt-2 break-all text-lg font-black tracking-wide text-white sm:text-xl">{booking.bookingReference}</p>
                    </div>
                    <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-white/15 bg-white/10 px-3 py-1.5 text-[10px] font-bold text-white backdrop-blur-sm sm:text-xs">
                      <Car size={13} />
                      {booking.paymentType === "advance" ? "10% advance" : "Full payment"}
                    </span>
                  </div>
                </div>

                <div className="p-5 sm:p-8">
                  <div className="mb-5 flex items-center justify-between gap-3">
                    <div>
                      <p className="text-[10px] font-black uppercase tracking-[0.18em] text-[#0870b8]">Your route</p>
                      <p className="mt-1 text-xs font-medium text-slate-500">Trip overview</p>
                    </div>
                    {booking.journey.distanceKm > 0 && (
                      <span className="rounded-full bg-slate-50 px-3 py-1.5 text-[11px] font-bold text-slate-600 ring-1 ring-slate-200/80">
                        {booking.journey.distanceKm} km
                      </span>
                    )}
                  </div>

                  <div className="relative grid gap-5 sm:grid-cols-[minmax(0,1fr)_76px_minmax(0,1fr)] sm:items-center sm:gap-3">
                    <div className="absolute bottom-9 left-[18px] top-9 border-l-2 border-dashed border-slate-200 sm:hidden" aria-hidden="true" />
                    <div className="flex min-w-0 items-start gap-3.5">
                      <span className="relative z-10 mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[#eaf4fb] text-[#0870b8] ring-4 ring-white">
                        <MapPin size={19} />
                      </span>
                      <div className="min-w-0 pt-0.5">
                        <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-slate-400">Pickup</p>
                        <p className="mt-1.5 break-words text-sm font-black leading-5 text-[#0d2843] sm:text-[15px]">{booking.journey.pickup}</p>
                      </div>
                    </div>
                    <div className="hidden items-center sm:flex" aria-hidden="true">
                      <span className="h-px flex-1 border-t-2 border-dashed border-slate-200" />
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-slate-50 text-[#0870b8] ring-1 ring-slate-200/80">
                        <ArrowRight size={15} />
                      </span>
                      <span className="h-px flex-1 border-t-2 border-dashed border-slate-200" />
                    </div>
                    <div className="flex min-w-0 items-start gap-3.5">
                      <span className="relative z-10 mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[#e8f6f2] text-[#0d9488] ring-4 ring-white">
                        <MapPin size={19} />
                      </span>
                      <div className="min-w-0 pt-0.5">
                        <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-slate-400">Drop-off</p>
                        <p className="mt-1.5 break-words text-sm font-black leading-5 text-[#0d2843] sm:text-[15px]">{booking.journey.destination}</p>
                      </div>
                    </div>
                  </div>

                  <div className="mt-7 grid grid-cols-2 gap-2.5 border-t border-slate-100 pt-5 sm:grid-cols-3 sm:gap-3 sm:pt-6">
                    <SummaryItem label="Travel date" value={booking.journey.travelDate || "To be confirmed"} />
                    <SummaryItem label="Departure" value={booking.journey.time || "To be confirmed"} />
                    <SummaryItem label="Trip" value={booking.journey.tripType || "One way"} />
                    {booking.journey.returnDate && <SummaryItem label="Return date" value={booking.journey.returnDate} />}
                    <SummaryItem label="Passengers" value={String(booking.journey.passengers)} />
                    <SummaryItem label="Vehicle" value={booking.journey.vehicle || "Taxi"} />
                  </div>
                </div>
              </section>

              <aside className="h-fit rounded-[26px] border border-white/90 bg-white p-5 shadow-[0_24px_70px_-44px_rgba(13,40,67,0.38)] sm:p-7 lg:sticky lg:top-6">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[#eaf4fb] text-[#0870b8]">
                      <ShieldCheck size={20} />
                    </span>
                    <div>
                      <h2 className="text-base font-black text-[#0d2843] sm:text-lg">Fare &amp; payment</h2>
                      <p className="mt-0.5 text-[11px] font-medium text-slate-500">Your confirmed trip estimate</p>
                    </div>
                  </div>
                  <BadgeCheck size={19} className="shrink-0 text-emerald-600" />
                </div>

                <div className="mt-5 space-y-3.5 border-b border-slate-100 pb-5">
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
                </div>
                <div className="mt-4 rounded-2xl border border-[#dcecf5] bg-gradient-to-r from-[#eff7fc] to-[#eff9f6] p-4 sm:p-5">
                  <PriceRow
                    label={booking.paymentType === "advance" && booking.fare.paidAmount === 0 ? "Payable now · 10% advance" : "Payable now"}
                    value={formatRupees(payableAmount)}
                    prominent
                  />
                </div>

                <fieldset className="mt-6">
                  <legend className="mb-3.5 text-xs font-black uppercase tracking-[0.14em] text-slate-600">Choose a payment method</legend>
                  <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 sm:gap-3 lg:grid-cols-2">
                    {paymentMethods.map(({ id, label, detail, icon: Icon, mark, accent }) => {
                      const selected = selectedMethod === id;
                      const phonePeDetail = id !== "phonepe"
                        ? detail
                        : isMobileDevice
                          ? preparingPaymentOrder
                            ? "Preparing secure payment…"
                            : !intentScriptReady
                              ? "Preparing PhonePe…"
                              : "Tap to open PhonePe"
                          : creatingQrCode
                            ? "Creating secure QR…"
                            : qrCode
                              ? "QR code ready to scan"
                              : "Tap to get a UPI QR code";
                      return (
                        <button
                          key={id}
                          type="button"
                          disabled={
                            processing ||
                            creatingQrCode ||
                            closingQrCode ||
                            (Boolean(qrCode) && id !== "phonepe") ||
                            (id === "phonepe" && (
                              preparingPaymentOrder ||
                              (Boolean(booking) && !paymentOrder && !paymentOrderFailed) ||
                              (isMobileDevice && Boolean(paymentOrder) && !intentScriptReady)
                            ))
                          }
                          aria-pressed={selected}
                          onClick={() => void selectPaymentMethod(id)}
                          className={`group relative flex min-h-[96px] flex-col justify-between rounded-2xl border p-3.5 text-left transition-all duration-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0870b8] sm:min-h-[100px] ${
                            selected
                              ? "border-[#0870b8] bg-gradient-to-br from-[#f0f8fd] to-white shadow-[0_8px_24px_-16px_rgba(8,112,184,0.7)] ring-1 ring-[#0870b8]/25"
                              : "border-slate-200/90 bg-white hover:-translate-y-0.5 hover:border-[#9ec9df] hover:bg-slate-50/80 hover:shadow-md"
                          }`}
                        >
                          <span className="flex w-full items-start justify-between gap-2">
                            <span className={`flex h-9 min-w-9 items-center justify-center rounded-xl bg-white px-1.5 text-sm font-black shadow-sm ring-1 ring-slate-100 ${accent}`}>
                              {mark || <Icon size={17} />}
                            </span>
                            {selected ? (
                              <span className="flex h-5 w-5 items-center justify-center rounded-full bg-[#0870b8] text-white">
                                <Check size={12} strokeWidth={3} />
                              </span>
                            ) : (
                              <span className="mt-1 h-3.5 w-3.5 rounded-full border border-slate-300 transition-colors group-hover:border-[#0870b8]" />
                            )}
                          </span>
                          <span className="mt-3 block text-xs font-black leading-4 text-[#0d2843] sm:text-[13px]">{label}</span>
                          <span className="mt-0.5 block text-[10px] font-medium leading-4 text-slate-500">{phonePeDetail}</span>
                        </button>
                      );
                    })}
                  </div>
                </fieldset>

                <div className="mt-4 flex items-center justify-between gap-3 rounded-2xl border border-slate-200/80 bg-slate-50/80 px-3.5 py-3">
                  <div className="flex min-w-0 items-center gap-3">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white text-[#0870b8] shadow-sm ring-1 ring-slate-200/80">
                      <SelectedPaymentMethodIcon size={16} />
                    </span>
                    <div className="min-w-0">
                      <p className="text-[9px] font-bold uppercase tracking-[0.16em] text-slate-500">Selected method</p>
                      <p className="mt-0.5 truncate text-xs font-black text-[#0d2843]">{selectedPaymentMethod.label}</p>
                    </div>
                  </div>
                  <span className="shrink-0 rounded-full bg-white px-2.5 py-1 text-[10px] font-bold text-slate-600 ring-1 ring-slate-200">
                    {selectedPaymentMethod.gatewayMethod === "upi" ? "UPI" : selectedPaymentMethod.label}
                  </span>
                </div>

                {selectedPaymentMethod.gatewayMethod === "upi" && (
                  <p className="mt-3 rounded-xl bg-blue-50/70 px-3.5 py-3 text-[10px] leading-5 text-slate-600">
                    {isMobileDevice
                      ? "Tap PhonePe to open the app directly. Payment is confirmed only after server verification."
                      : "Tap PhonePe to create a Razorpay UPI QR code and scan it with your payment app."}
                  </p>
                )}

                {desktopPhonePeSelected && (
                  <div className="mt-4 rounded-2xl border border-slate-200 bg-slate-50 p-4 text-center">
                    {creatingQrCode ? (
                      <div className="flex items-center justify-center gap-2 py-6 text-sm font-semibold text-slate-600">
                        <Loader2 size={18} className="animate-spin" /> Creating secure UPI QR…
                      </div>
                    ) : qrCode ? (
                      <>
                        {!qrCode.paid && (
                          <img
                            src={qrCode.image_url}
                            alt={`Razorpay UPI QR code for ${formatRupees(payableAmount)}`}
                            className="mx-auto h-52 w-52 rounded-lg bg-white object-contain"
                          />
                        )}
                        <p className="mt-3 text-sm font-black text-[#0d2843]">
                          {qrCode.paid ? "Payment received · verifying securely" : `Scan to pay ${formatRupees(payableAmount)}`}
                        </p>
                        <p className="mt-1 text-[11px] leading-5 text-slate-600">
                          {qrCode.paid
                            ? "Your booking will show paid only after Razorpay confirms the payment to our server."
                            : "After paying, check status to confirm your booking with our server."}
                        </p>
                        <button
                          type="button"
                          onClick={() => router.push(`/payment-success?reference=${encodeURIComponent(reference)}`)}
                          className="mt-4 w-full rounded-xl bg-[#0870b8] px-4 py-3 text-sm font-black text-white"
                        >
                          {qrCode.paid ? "Check verified status" : "I’ve paid · Check status"}
                        </button>
                        <button
                          type="button"
                          disabled={closingQrCode}
                          onClick={() => void selectPaymentMethod("gpay")}
                          className="mt-2 w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-xs font-bold text-slate-700 disabled:opacity-50"
                        >
                          {closingQrCode ? "Cancelling QR…" : "Cancel QR and choose another method"}
                        </button>
                      </>
                    ) : (
                      <p className="py-4 text-xs leading-5 text-slate-600">
                        Select PhonePe to create a one-time Razorpay QR for this booking.
                      </p>
                    )}
                  </div>
                )}

                {error && <p role="alert" className="mt-4 rounded-xl border border-red-100 bg-red-50 p-3 text-xs leading-5 text-red-700">{error}</p>}

                {!desktopPhonePeSelected && <button
                  type="button"
                  disabled={processing || preparingPaymentOrder || alreadyPaid || payableAmount <= 0 || (phonePeIntentSelected ? !intentScriptReady : !scriptReady)}
                  onClick={startCheckout}
                  className="mt-5 hidden min-h-14 w-full items-center justify-center gap-2.5 rounded-2xl bg-gradient-to-r from-[#0870b8] to-[#0d9488] px-4 py-3.5 text-sm font-black text-white shadow-[0_12px_28px_-14px_rgba(8,112,184,0.8)] transition-all duration-200 hover:-translate-y-0.5 hover:shadow-lg focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0870b8] disabled:cursor-not-allowed disabled:opacity-55 lg:flex"
                >
                  {processing || preparingPaymentOrder ? <Loader2 size={18} className="animate-spin" /> : <LockKeyhole size={17} />}
                  <span>{alreadyPaid ? "Payment already received" : preparingPaymentOrder ? "Preparing secure payment…" : !scriptReady ? "Preparing secure checkout…" : `Pay ${formatRupees(payableAmount)}`}</span>
                  {!processing && !alreadyPaid && scriptReady && <ArrowRight size={17} />}
                </button>}

                <p className="mt-4 flex items-start gap-2.5 text-[10px] leading-5 text-slate-500">
                  <ShieldCheck className="mt-0.5 shrink-0 text-emerald-600" size={15} />
                  <span>Payment details stay in Razorpay’s secure checkout. Your booking is confirmed only after our server verifies the payment.</span>
                </p>
              </aside>
            </div>

            <div className="fixed inset-x-0 bottom-0 z-30 border-t border-white/70 bg-white/90 px-4 pb-3 pt-3 shadow-[0_-12px_32px_rgba(13,40,67,0.12)] backdrop-blur-xl lg:hidden">
              <div className="mx-auto flex max-w-7xl items-center gap-3">
                <div className="min-w-0 flex-1">
                  <p className="text-[9px] font-bold uppercase tracking-[0.14em] text-slate-500">Payable now</p>
                  <p className="truncate text-lg font-black leading-6 tabular-nums text-[#0d2843]">{formatRupees(payableAmount)}</p>
                  <p className="truncate text-[10px] font-semibold text-slate-500">via {selectedPaymentMethod.label}</p>
                </div>
                {!desktopPhonePeSelected && <button
                  type="button"
                  disabled={processing || preparingPaymentOrder || alreadyPaid || payableAmount <= 0 || (phonePeIntentSelected ? !intentScriptReady : !scriptReady)}
                  onClick={startCheckout}
                  className="flex min-h-12 min-w-0 flex-[1.15] items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-[#0870b8] to-[#0d9488] px-3 py-3 text-xs font-black text-white shadow-lg shadow-blue-900/15 transition-all duration-200 active:scale-[0.98] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0870b8] disabled:cursor-not-allowed disabled:opacity-55"
                >
                  {processing || preparingPaymentOrder ? <Loader2 size={16} className="animate-spin" /> : <LockKeyhole size={15} />}
                  <span className="truncate">{alreadyPaid ? "Already paid" : preparingPaymentOrder ? "Preparing…" : !scriptReady ? "Preparing…" : `Pay ${formatRupees(payableAmount)}`}</span>
                </button>}
              </div>
            </div>

            <div className="mt-7 flex items-center justify-center gap-2 text-[11px] font-semibold text-slate-500">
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
    <div className="min-w-0 rounded-2xl border border-slate-100 bg-slate-50/75 p-3 sm:p-3.5">
      <p className="text-[9px] font-bold uppercase tracking-[0.12em] text-slate-400 sm:text-[10px]">{label}</p>
      <p className="mt-1 truncate text-xs font-bold text-slate-800 sm:text-sm">{value}</p>
    </div>
  );
}

function PriceRow({ label, value, prominent = false }: { label: string; value: string; prominent?: boolean }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className={`text-xs leading-5 sm:text-sm ${prominent ? "font-bold text-[#0d2843]" : "font-medium text-slate-500"}`}>{label}</span>
      <span className={`${prominent ? "text-xl font-black text-[#0870b8] sm:text-2xl" : "text-xs font-bold text-slate-700 sm:text-sm"} shrink-0 text-right tabular-nums`}>
        {value}
      </span>
    </div>
  );
}
