"use client";

import { motion } from "framer-motion";
import { useEffect, useState } from "react";
import { XCircle, ArrowLeft, MessageCircle, RefreshCw, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { useSettings } from "@/lib/SettingsContext";

export default function PaymentFailedPage() {
  const { settings } = useSettings();
  const [retryHref, setRetryHref] = useState("/");

  useEffect(() => {
    const reference = new URLSearchParams(window.location.search).get("reference");
    if (reference && sessionStorage.getItem(`sv-booking-access:${reference}`)) {
      setRetryHref(`/payment?reference=${encodeURIComponent(reference)}`);
    }
  }, []);

  return (
    <main className="min-h-screen bg-slate-50 flex items-center justify-center p-4 py-10">
      <motion.div 
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        className="max-w-xl w-full bg-white rounded-3xl p-7 md:p-12 text-center shadow-xl shadow-slate-200/70 border border-slate-200 space-y-7"
      >
        <div className="flex items-center justify-center gap-3 border-b border-slate-100 pb-5">
          {settings.logoUrl ? (
            <img src={settings.logoUrl} alt={`${settings.websiteName} logo`} className="h-11 max-w-36 object-contain" />
          ) : (
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#0870b8] text-white">
              <ShieldCheck size={22} />
            </div>
          )}
          <div className="text-left">
            <p className="text-sm font-black uppercase tracking-wide text-slate-900">{settings.websiteName || "SV Tour & Travels"}</p>
            <p className="text-xs font-semibold text-slate-500">Secure booking status</p>
          </div>
        </div>

        <div className="space-y-4">
          <div className="flex h-16 w-16 items-center justify-center rounded-full bg-amber-50 text-amber-600 mx-auto">
            <XCircle size={34} />
          </div>
          <h1 className="text-3xl font-black text-slate-900 leading-tight">Payment not confirmed</h1>
          <p className="text-sm leading-6 text-slate-600">
            We could not confirm this payment. If your bank shows a debit, please wait while the status updates or contact our team before trying again.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
          <Link 
            href={retryHref}
            className="flex items-center justify-center gap-2 bg-[#0870b8] text-white py-3.5 rounded-xl text-sm font-black hover:bg-blue-700 transition-colors"
          >
            <RefreshCw size={18} />
            <span>Try payment again</span>
          </Link>
          <a 
            href={`https://wa.me/918668076871`}
            target="_blank"
            rel="noreferrer"
            className="flex items-center justify-center gap-2 border border-slate-200 bg-white text-slate-800 py-3.5 rounded-xl text-sm font-black hover:bg-slate-50 transition-colors"
          >
            <MessageCircle size={18} />
            <span>Contact our team</span>
          </a>
        </div>

        <Link 
          href="/"
          className="inline-flex items-center gap-2 text-xs font-bold text-slate-500 hover:text-[#0870b8] transition-colors"
        >
          <ArrowLeft size={14} />
          <span>Back to home</span>
        </Link>
      </motion.div>
    </main>
  );
}
