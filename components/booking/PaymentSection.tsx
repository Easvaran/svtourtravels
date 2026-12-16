"use client";

import { motion } from "framer-motion";
import { ShieldCheck, CreditCard, Send, CheckCircle2, Info } from "lucide-react";
import { cn } from "@/lib/utils";

interface PaymentSectionProps {
  paymentType: "enquiry" | "advance" | "full";
  setPaymentType: (type: "enquiry" | "advance" | "full") => void;
  totalAmount: number;
  disabled?: boolean;
}

export default function PaymentSection({ paymentType, setPaymentType, totalAmount, disabled = false }: PaymentSectionProps) {
  const advanceAmount = Math.round(totalAmount * 0.1);
  const remainingAmount = totalAmount - advanceAmount;

  const options = [
    { 
      id: "enquiry", 
      title: "Send Enquiry Only", 
      subtitle: "No payment required", 
      icon: Send,
      badge: "Free"
    },
    { 
      id: "advance", 
      title: "Pay Advance (10%)", 
      subtitle: `Pay ₹${advanceAmount.toLocaleString()} to block`, 
      icon: CreditCard,
      badge: "Fastest"
    },
    { 
      id: "full", 
      title: "Pay Full Amount", 
      subtitle: `Complete ₹${totalAmount.toLocaleString()} now`, 
      icon: ShieldCheck,
      badge: "Secure"
    },
  ];

  return (
    <div className="bg-gray-50/70 border border-gray-200/80 rounded-xl p-3.5 sm:p-4 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <h5 className="text-xs font-black uppercase tracking-wider text-gray-800">Payment Option</h5>
        <span className="text-[11px] font-medium text-gray-500">Enquiry or instant online booking</span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
        {options.map((opt) => {
          const isSelected = paymentType === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              disabled={disabled}
              onClick={() => setPaymentType(opt.id as "enquiry" | "advance" | "full")}
              className={cn(
                "relative flex sm:flex-col items-center sm:items-start gap-2.5 sm:gap-1.5 p-3 rounded-xl border text-left transition-all",
                isSelected
                  ? "border-primary bg-primary/5 ring-1 ring-primary/20 shadow-sm"
                  : "border-gray-200 bg-white hover:border-gray-300",
                disabled && "cursor-not-allowed opacity-60"
              )}
            >
              <div className="flex items-center justify-between w-full">
                <div
                  className={cn(
                    "w-7 h-7 rounded-lg flex items-center justify-center transition-colors shrink-0",
                    isSelected ? "bg-primary text-white" : "bg-gray-100 text-gray-500"
                  )}
                >
                  <opt.icon size={14} />
                </div>
                {isSelected && (
                  <CheckCircle2 size={15} className="text-primary shrink-0" />
                )}
              </div>
              <div className="min-w-0">
                <p className={cn("font-black text-xs leading-tight", isSelected ? "text-primary" : "text-gray-900")}>
                  {opt.title}
                </p>
                <p className="text-[10px] font-semibold text-gray-500 mt-0.5 leading-tight">
                  {opt.subtitle}
                </p>
              </div>
            </button>
          );
        })}
      </div>

      {paymentType !== "enquiry" && (
        <motion.div
          initial={{ opacity: 0, height: 0 }}
          animate={{ opacity: 1, height: "auto" }}
          className="bg-white rounded-xl p-3 border border-gray-200 grid grid-cols-3 gap-2 text-center sm:text-left"
        >
          <div>
            <p className="text-[10px] font-bold uppercase tracking-wider text-gray-400">Total Trip Price</p>
            <p className="text-sm font-black text-gray-900 mt-0.5">₹{totalAmount.toLocaleString()}</p>
          </div>
          <div>
            <p className="text-[10px] font-bold uppercase tracking-wider text-primary">
              {paymentType === "advance" ? "Payable Now (10%)" : "Payable Now"}
            </p>
            <p className="text-sm font-black text-primary mt-0.5">
              ₹{(paymentType === "advance" ? advanceAmount : totalAmount).toLocaleString()}
            </p>
          </div>
          <div>
            <p className="text-[10px] font-bold uppercase tracking-wider text-gray-400">Remaining</p>
            <p className="text-sm font-bold text-gray-700 mt-0.5">
              ₹{(paymentType === "advance" ? remainingAmount : 0).toLocaleString()}
            </p>
          </div>
        </motion.div>
      )}
    </div>
  );
}
