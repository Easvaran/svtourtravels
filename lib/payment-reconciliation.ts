import connectDB from "@/lib/mongodb";
import { getRazorpayInstance } from "@/lib/razorpay";
import Enquiry from "@/models/Enquiry";
import Payment from "@/models/Payment";
import { sendTaxiBookingConfirmation } from "@/lib/whatsapp";

type ReconcileResult = {
  bookingReference: string;
  paymentId: string;
  bookingStatus: string;
  paymentStatus: string;
};

export async function confirmCapturedPayment(
  bookingReference: string,
  orderId: string,
  paymentId: string,
  webhookEventId?: string
): Promise<ReconcileResult> {
  await connectDB();
  const paymentRecord = await Payment.findOne({ bookingReference, razorpayOrderId: orderId });
  if (!paymentRecord) throw new PaymentReconciliationError("Payment order was not found.", 404);
  if (paymentRecord.razorpayPaymentId && paymentRecord.razorpayPaymentId !== paymentId) {
    throw new PaymentReconciliationError("The payment does not match this order.", 409);
  }

  const razorpay = getRazorpayInstance();
  const [remotePayment, remoteOrder] = await Promise.all([
    razorpay.payments.fetch(paymentId),
    razorpay.orders.fetch(orderId),
  ]);
  if (
    remotePayment.order_id !== orderId ||
    remotePayment.status !== "captured" ||
    remotePayment.amount !== paymentRecord.amountPaise ||
    remotePayment.currency !== paymentRecord.currency ||
    remoteOrder.id !== orderId ||
    remoteOrder.status !== "paid" ||
    remoteOrder.amount !== paymentRecord.amountPaise ||
    remoteOrder.currency !== paymentRecord.currency
  ) {
    throw new PaymentReconciliationError("Razorpay has not confirmed the expected captured payment.", 409);
  }

  const paymentUpdate: Record<string, unknown> = {
    paymentStatus: "success",
    razorpayPaymentId: paymentId,
    capturedAt: new Date(),
    failureReason: "",
  };
  await Payment.updateOne(
    {
      _id: paymentRecord._id,
      $or: [
        { razorpayPaymentId: { $exists: false } },
        { razorpayPaymentId: null },
        { razorpayPaymentId: paymentId },
      ],
    },
    { $set: paymentUpdate }
  );

  const refreshedPayment = await Payment.findById(paymentRecord._id);
  if (!refreshedPayment || refreshedPayment.razorpayPaymentId !== paymentId || refreshedPayment.paymentStatus !== "success") {
    throw new PaymentReconciliationError("The payment could not be reconciled.", 409);
  }

  const booking = await Enquiry.findOne({ bookingReference, recordType: "taxi_booking" });
  if (!booking) throw new PaymentReconciliationError("The taxi booking was not found.", 404);
  const successfulPayments = await Payment.aggregate([
    { $match: { bookingReference, paymentStatus: "success" } },
    { $group: { _id: null, totalPaid: { $sum: "$paidAmount" } } },
  ]);
  const totalPaid = Math.min(booking.totalAmount, Number(successfulPayments[0]?.totalPaid || 0));
  booking.paidAmount = totalPaid;
  booking.remainingAmount = Math.max(0, booking.totalAmount - totalPaid);
  booking.paymentStatus = booking.remainingAmount === 0 ? "fully_paid" : "partially_paid";
  booking.bookingStatus = booking.bookingStatus === "confirmed" ? "confirmed" : "paid";
  booking.razorpayOrderId = orderId;
  booking.razorpayPaymentId = paymentId;
  await booking.save();

  if (booking.whatsappConsent && !["sent", "delivered", "read"].includes(booking.whatsappStatus)) {
    try {
      await sendTaxiBookingConfirmation(booking._id.toString());
    } catch (error) {
      console.error("Payment verified; WhatsApp confirmation remains pending.", {
        name: error instanceof Error ? error.name : "UnknownError",
      });
    }
  }
  if (webhookEventId) {
    await Payment.updateOne(
      { _id: paymentRecord._id },
      { $addToSet: { webhookEventIds: webhookEventId } }
    );
  }

  return {
    bookingReference,
    paymentId,
    bookingStatus: booking.bookingStatus,
    paymentStatus: booking.paymentStatus,
  };
}

export class PaymentReconciliationError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
    this.name = "PaymentReconciliationError";
  }
}
