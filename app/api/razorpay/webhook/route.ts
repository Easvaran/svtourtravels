import { NextResponse } from "next/server";
import connectDB from "@/lib/mongodb";
import {
  confirmCapturedPayment,
  confirmCapturedQrPayment,
  PaymentReconciliationError,
} from "@/lib/payment-reconciliation";
import { verifyWebhookSignature } from "@/lib/razorpay-signatures";
import { sendTaxiPaymentNotifications } from "@/lib/whatsapp";
import Enquiry from "@/models/Enquiry";
import Payment from "@/models/Payment";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const secret = process.env.RAZORPAY_WEBHOOK_SECRET;
  if (!secret) {
    return NextResponse.json({ error: "Razorpay webhook is not configured." }, { status: 503 });
  }

  const rawBody = await request.text();
  const signature = request.headers.get("x-razorpay-signature") || "";
  if (!verifyWebhookSignature(rawBody, signature, secret)) {
    return NextResponse.json({ error: "Invalid webhook signature." }, { status: 401 });
  }

  let event: unknown;
  try {
    event = JSON.parse(rawBody);
  } catch {
    return NextResponse.json({ error: "Invalid webhook payload." }, { status: 400 });
  }
  if (!isRecord(event) || typeof event.event !== "string" || !isRecord(event.payload)) {
    return NextResponse.json({ error: "Invalid webhook payload." }, { status: 400 });
  }

  const eventId = request.headers.get("x-razorpay-event-id") || "";
  console.info("Razorpay webhook received.", {
    event: event.event,
    eventIdPresent: Boolean(eventId),
  });
  try {
    await connectDB();
    if (event.event === "qr_code.credited") {
      const qrCodeEntity = getQrCodeEntity(event.payload);
      const paymentEntity = getPaymentEntity(event.payload);
      if (
        !qrCodeEntity ||
        typeof qrCodeEntity.id !== "string" ||
        !paymentEntity ||
        typeof paymentEntity.id !== "string"
      ) {
        return NextResponse.json({ error: "Webhook QR payment details are missing." }, { status: 400 });
      }

      const paymentRecord = await Payment.findOne({ razorpayQrCodeId: qrCodeEntity.id });
      if (!paymentRecord) return NextResponse.json({ received: true });
      if (eventId && paymentRecord.webhookEventIds.includes(eventId)) {
        if (
          paymentRecord.paymentStatus === "success" &&
          paymentRecord.razorpayPaymentId === paymentEntity.id
        ) {
          await sendTaxiPaymentNotifications(
            paymentRecord._id.toString(),
            paymentEntity.id,
            "SUCCESS",
            { retryFailed: true }
          );
        }
        return NextResponse.json({ received: true, duplicate: true });
      }

      await confirmCapturedQrPayment(
        paymentRecord.bookingReference,
        qrCodeEntity.id,
        paymentEntity.id,
        eventId || undefined
      );
      return NextResponse.json({ received: true });
    }

    if (event.event === "payment.captured" || event.event === "order.paid") {
      const paymentEntity = getPaymentEntity(event.payload);
      if (!paymentEntity || typeof paymentEntity.id !== "string") {
        return NextResponse.json({ error: "Webhook payment details are missing." }, { status: 400 });
      }
      if (typeof paymentEntity.order_id !== "string") {
        return NextResponse.json({ received: true, ignored: true });
      }

      const paymentRecord = await Payment.findOne({ razorpayOrderId: paymentEntity.order_id });
      if (!paymentRecord) return NextResponse.json({ received: true });
      if (eventId && paymentRecord.webhookEventIds.includes(eventId)) {
        if (
          paymentRecord.paymentStatus === "success" &&
          paymentRecord.razorpayPaymentId === paymentEntity.id
        ) {
          await sendTaxiPaymentNotifications(
            paymentRecord._id.toString(),
            paymentEntity.id,
            "SUCCESS",
            { retryFailed: true }
          );
        }
        return NextResponse.json({ received: true, duplicate: true });
      }

      await confirmCapturedPayment(
        paymentRecord.bookingReference,
        paymentEntity.order_id,
        paymentEntity.id,
        eventId || undefined
      );
      return NextResponse.json({ received: true });
    }

    if (event.event === "payment.failed") {
      const paymentEntity = getPaymentEntity(event.payload);
      if (
        !paymentEntity ||
        typeof paymentEntity.id !== "string" ||
        !/^pay_[A-Za-z0-9]+$/.test(paymentEntity.id) ||
        typeof paymentEntity.order_id !== "string"
      ) {
        return NextResponse.json({ error: "Webhook payment details are missing." }, { status: 400 });
      }
      const payment = await Payment.findOne({ razorpayOrderId: paymentEntity.order_id });
      if (!payment) return NextResponse.json({ received: true });
      if (
        paymentEntity.status !== "failed" ||
        paymentEntity.order_id !== payment.razorpayOrderId ||
        paymentEntity.amount !== payment.amountPaise ||
        paymentEntity.currency !== payment.currency
      ) {
        return NextResponse.json({ error: "Webhook payment details do not match the order." }, { status: 400 });
      }
      if (eventId && payment.webhookEventIds.includes(eventId)) {
        if (payment.paymentStatus !== "success") {
          await sendTaxiPaymentNotifications(
            payment._id.toString(),
            paymentEntity.id,
            "FAILED",
            { retryFailed: true }
          );
        }
        return NextResponse.json({ received: true, duplicate: true });
      }

      if (payment.paymentStatus !== "success") {
        payment.paymentStatus = "failed";
        payment.failureReason = "Razorpay reported a failed payment attempt.";
        await payment.save();
        if (eventId) {
          await Payment.updateOne({ _id: payment._id }, { $addToSet: { webhookEventIds: eventId } });
        }
        const successfulPayment = await Payment.exists({
          bookingReference: payment.bookingReference,
          paymentStatus: "success",
        });
        if (!successfulPayment) {
          await Enquiry.updateOne(
            {
              bookingReference: payment.bookingReference,
              recordType: "taxi_booking",
              razorpayOrderId: payment.razorpayOrderId,
              bookingStatus: "payment_pending",
            },
            { $set: { bookingStatus: "pending" } }
          );
        }
        await sendTaxiPaymentNotifications(
          payment._id.toString(),
          paymentEntity.id,
          "FAILED"
        );
      } else if (eventId) {
        await Payment.updateOne({ _id: payment._id }, { $addToSet: { webhookEventIds: eventId } });
      }
      return NextResponse.json({ received: true });
    }

    return NextResponse.json({ received: true, ignored: true });
  } catch (error) {
    if (error instanceof PaymentReconciliationError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error("Razorpay webhook processing failed.", {
      name: error instanceof Error ? error.name : "UnknownError",
    });
    return NextResponse.json({ error: "Webhook processing failed." }, { status: 500 });
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function getPaymentEntity(payload: Record<string, unknown>) {
  const payment = payload.payment;
  if (!isRecord(payment) || !isRecord(payment.entity)) return null;
  return payment.entity;
}

function getQrCodeEntity(payload: Record<string, unknown>) {
  const qrCode = payload.qr_code;
  if (!isRecord(qrCode) || !isRecord(qrCode.entity)) return null;
  return qrCode.entity;
}
