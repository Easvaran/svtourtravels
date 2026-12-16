"use client";

import { useCallback, useEffect, useState } from "react";
import { Calendar, Car, Loader2, MessageCircle, Search, Users } from "lucide-react";
import toast from "react-hot-toast";
import { isWhatsAppRetryable } from "@/lib/whatsapp-retry";

type TaxiBooking = {
  _id: string;
  bookingReference: string;
  bookingStatus: string;
  paymentStatus: string;
  name: string;
  phone: string;
  whatsappNumber: string;
  whatsappConsent: boolean;
  whatsappStatus: string;
  whatsappMessageId: string;
  whatsappLastAttemptAt?: string;
  email: string;
  pickupCity: string;
  dropCity: string;
  travelDate: string;
  time: string;
  tripType: string;
  returnDate: string;
  people: number;
  vehicleName: string;
  message: string;
  totalAmount: number;
  paidAmount: number;
  remainingAmount: number;
  razorpayOrderId?: string;
  razorpayPaymentId?: string;
};

const bookingStatuses = ["pending", "payment_pending", "paid", "confirmed", "failed", "cancelled"];

export default function AdminTaxiBookingsPage() {
  const [bookings, setBookings] = useState<TaxiBooking[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("all");
  const [busyId, setBusyId] = useState("");

  const loadBookings = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (search.trim()) params.set("q", search.trim());
      if (status !== "all") params.set("status", status);
      const response = await fetch(`/api/admin/bookings?${params.toString()}`);
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "Could not load taxi bookings.");
      setBookings(payload);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not load taxi bookings.");
    } finally {
      setLoading(false);
    }
  }, [search, status]);

  useEffect(() => {
    const timer = window.setTimeout(loadBookings, 250);
    return () => window.clearTimeout(timer);
  }, [loadBookings]);

  const updateStatus = async (booking: TaxiBooking, nextStatus: string) => {
    if (nextStatus === booking.bookingStatus) return;
    setBusyId(booking._id);
    try {
      const response = await fetch(`/api/admin/bookings/${booking._id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ bookingStatus: nextStatus }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "Could not update booking.");
      toast.success("Booking status updated.");
      await loadBookings();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not update booking.");
    } finally {
      setBusyId("");
    }
  };

  const retryWhatsApp = async (booking: TaxiBooking) => {
    const retryUnknownDelivery = booking.whatsappStatus === "sending";
    if (retryUnknownDelivery && !window.confirm(
      "WhatsApp delivery is still unconfirmed. Retrying may send a duplicate message. Continue?"
    )) return;

    setBusyId(booking._id);
    try {
      const response = await fetch(`/api/admin/bookings/${booking._id}/whatsapp`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ retryUnknownDelivery }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "Could not retry WhatsApp confirmation.");
      toast.success(payload.whatsappStatus === "sent" ? "WhatsApp confirmation submitted." : "WhatsApp confirmation is still pending.");
      await loadBookings();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not retry WhatsApp confirmation.");
    } finally {
      setBusyId("");
    }
  };

  return (
    <div className="space-y-6 pb-16">
      <div>
        <h1 className="text-3xl font-black text-gray-900">Taxi Bookings</h1>
        <p className="text-gray-500 font-medium">Payment status and verified booking details</p>
      </div>

      <div className="flex flex-col gap-3 rounded-2xl border border-gray-100 bg-white p-4 sm:flex-row">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" size={18} />
          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search booking reference, customer or mobile"
            className="w-full rounded-xl border border-gray-200 py-3 pl-10 pr-3 text-sm font-medium outline-none focus:border-[#00bcd4]"
          />
        </div>
        <select
          value={status}
          onChange={(event) => setStatus(event.target.value)}
          className="rounded-xl border border-gray-200 px-4 py-3 text-sm font-bold"
        >
          <option value="all">All statuses</option>
          {bookingStatuses.map((value) => <option key={value} value={value}>{value.replace("_", " ")}</option>)}
        </select>
      </div>

      {loading ? (
        <div className="flex justify-center py-16"><Loader2 className="animate-spin text-[#00bcd4]" size={32} /></div>
      ) : bookings.length === 0 ? (
        <div className="rounded-3xl border-2 border-dashed border-gray-200 bg-white p-12 text-center text-gray-500">No taxi bookings found.</div>
      ) : (
        <div className="space-y-4">
          {bookings.map((booking) => (
            <article key={booking._id} className="space-y-5 rounded-3xl border border-gray-100 bg-white p-5 shadow-sm sm:p-7">
              <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
                <div>
                  <p className="text-xs font-black uppercase tracking-widest text-[#00a3b8]">{booking.bookingReference}</p>
                  <h2 className="mt-1 text-xl font-black text-gray-900">{booking.name}</h2>
                  <p className="text-sm text-gray-500">{booking.phone} · {booking.email}</p>
                </div>
                <div className="flex flex-wrap gap-2 text-xs font-bold">
                  <span className="rounded-full bg-sky-50 px-3 py-1.5 text-sky-700">{booking.bookingStatus.replace("_", " ")}</span>
                  <span className="rounded-full bg-emerald-50 px-3 py-1.5 text-emerald-700">{booking.paymentStatus.replace("_", " ")}</span>
                </div>
              </div>

              <div className="grid gap-4 text-sm sm:grid-cols-2 lg:grid-cols-4">
                <div className="flex gap-2"><Car size={16} className="mt-0.5 shrink-0 text-gray-400" /><span>{booking.pickupCity} → {booking.dropCity}</span></div>
                <div className="flex gap-2"><Calendar size={16} className="mt-0.5 shrink-0 text-gray-400" /><span>{booking.travelDate} · {booking.time}</span></div>
                <div className="flex gap-2"><Users size={16} className="mt-0.5 shrink-0 text-gray-400" /><span>{booking.vehicleName} · {booking.people} passenger(s)</span></div>
                <div className="font-bold text-gray-900">₹{booking.paidAmount} paid / ₹{booking.totalAmount} total</div>
              </div>

              <div className="grid gap-2 break-all rounded-xl bg-gray-50 p-4 text-xs text-gray-600 sm:grid-cols-2">
                <p>Razorpay order: {booking.razorpayOrderId || "—"}</p>
                <p>Razorpay payment: {booking.razorpayPaymentId || "—"}</p>
                <p>WhatsApp: {booking.whatsappNumber} · consent {booking.whatsappConsent ? "yes" : "no"}</p>
                <p>Notification status: {booking.whatsappStatus}{booking.whatsappMessageId ? ` · ${booking.whatsappMessageId}` : ""}</p>
              </div>
              {booking.message && <p className="text-sm text-gray-600"><strong>Instructions:</strong> {booking.message}</p>}

              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-center gap-2">
                  <label htmlFor={`status-${booking._id}`} className="text-xs font-bold text-gray-500">Update status</label>
                  <select
                    id={`status-${booking._id}`}
                    value={booking.bookingStatus}
                    disabled={busyId === booking._id}
                    onChange={(event) => updateStatus(booking, event.target.value)}
                    className="rounded-lg border border-gray-200 px-3 py-2 text-xs font-bold"
                  >
                    {Array.from(new Set([booking.bookingStatus, "confirmed", "cancelled"])).map((value) => (
                      <option key={value} value={value}>{value.replace("_", " ")}</option>
                    ))}
                  </select>
                </div>
                <button
                  type="button"
                  disabled={busyId === booking._id || !booking.whatsappConsent || !["paid", "confirmed"].includes(booking.bookingStatus) || !isWhatsAppRetryable(booking.whatsappStatus, booking.whatsappLastAttemptAt)}
                  onClick={() => retryWhatsApp(booking)}
                  className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#16a34a] px-4 py-3 text-xs font-black text-white disabled:cursor-not-allowed disabled:opacity-40"
                >
                  {busyId === booking._id ? <Loader2 className="animate-spin" size={15} /> : <MessageCircle size={15} />}
                  {booking.whatsappStatus === "pending" ? "Send WhatsApp" : "Retry WhatsApp"}
                </button>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
