import connectDB from "@/lib/mongodb";
import { getRazorpayInstance } from "@/lib/razorpay";
import Enquiry from "@/models/Enquiry";
import Payment from "@/models/Payment";
import { sendTaxiPaymentNotifications } from "@/lib/whatsapp";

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
    remotePayment.id !== paymentId ||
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

  return finalizeCapturedPayment(paymentRecord._id.toString(), bookingReference, paymentId, webhookEventId, orderId);
}

export async function confirmCapturedQrPayment(
  bookingReference: string,
  qrCodeId: string,
  paymentId: string,
  webhookEventId?: string
): Promise<ReconcileResult> {
  await connectDB();
  const paymentRecord = await Payment.findOne({ bookingReference, razorpayQrCodeId: qrCodeId });
  if (!paymentRecord) throw new PaymentReconciliationError("Payment QR code was not found.", 404);
  if (paymentRecord.razorpayPaymentId && paymentRecord.razorpayPaymentId !== paymentId) {
    throw new PaymentReconciliationError("The payment does not match this QR code.", 409);
  }

  const razorpay = getRazorpayInstance();
  const [remotePayment, remoteQrCode, qrPayments] = await Promise.all([
    razorpay.payments.fetch(paymentId),
    razorpay.qrCode.fetch(qrCodeId),
    razorpay.qrCode.fetchAllPayments(qrCodeId),
  ]);
  const paymentBelongsToQr = qrPayments.items.some((payment) => (
    payment.id === paymentId &&
    payment.status === "captured" &&
    payment.amount === paymentRecord.amountPaise &&
    payment.currency === paymentRecord.currency
  ));
  if (
    remoteQrCode.id !== qrCodeId ||
    remoteQrCode.type !== "upi_qr" ||
    remoteQrCode.fixed_amount !== true ||
    remoteQrCode.payment_amount !== paymentRecord.amountPaise ||
    remotePayment.id !== paymentId ||
    remotePayment.status !== "captured" ||
    remotePayment.captured !== true ||
    remotePayment.method !== "upi" ||
    remotePayment.amount !== paymentRecord.amountPaise ||
    remotePayment.currency !== paymentRecord.currency ||
    !paymentBelongsToQr
  ) {
    throw new PaymentReconciliationError("Razorpay has not confirmed the expected captured QR payment.", 409);
  }

  await Payment.updateOne(
    {
      _id: paymentRecord._id,
      $or: [
        { razorpayPaymentId: { $exists: false } },
        { razorpayPaymentId: null },
        { razorpayPaymentId: paymentId },
      ],
    },
    {
      $set: {
        paymentStatus: "success",
        razorpayPaymentId: paymentId,
        capturedAt: new Date(),
        failureReason: "",
      },
    }
  );
  return finalizeCapturedPayment(
    paymentRecord._id.toString(),
    bookingReference,
    paymentId,
    webhookEventId
  );
}

async function finalizeCapturedPayment(
  paymentRecordId: string,
  bookingReference: string,
  paymentId: string,
  webhookEventId?: string,
  orderId?: string
): Promise<ReconcileResult> {
  const refreshedPayment = await Payment.findById(paymentRecordId);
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

  try {
    const notifications = await sendTaxiPaymentNotifications(
      paymentRecordId,
      paymentId,
      "SUCCESS"
    );
    if (notifications.some((notification) => notification.status === "sending")) {
      console.warn("Payment verified; WhatsApp delivery status remains unknown.");
    }
  } catch (error) {
    console.error("Payment verified; WhatsApp payment notifications could not all be sent.", {
      name: error instanceof Error ? error.name : "UnknownError",
    });
  }
  if (webhookEventId) {
    await Payment.updateOne(
      { _id: refreshedPayment._id },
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
