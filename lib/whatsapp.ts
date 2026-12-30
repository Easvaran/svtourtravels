import connectDB from "@/lib/mongodb";
import { getWhatsAppRetryCutoff, isWhatsAppRetryable } from "@/lib/whatsapp-retry";
import Enquiry from "@/models/Enquiry";
import Payment from "@/models/Payment";

const isE164 = (value: string) => /^\+[1-9]\d{7,14}$/.test(value);

type PaymentNotificationStatus = "SUCCESS" | "FAILED";
type PaymentNotificationRecipient = "customer" | "owner";
type DeliveryStatus = "sending" | "sent" | "delivered" | "read" | "failed";

const SV_TOURS_WHATSAPP_NUMBER = "+918668076871";

export async function sendBookingPendingWhatsAppNotification(booking: {
  name: string;
  bookingReference?: string | null;
  whatsappConsent: boolean;
  whatsappNumber: string;
  bookingPendingWhatsAppStatus: string;
  bookingPendingWhatsAppMessageId: string;
  bookingPendingWhatsAppLastAttemptAt?: Date | null;
  bookingPendingWhatsAppLastError: string;
  save: () => Promise<unknown>;
}) {
  if (!booking.whatsappConsent) return { status: "not_requested" as const };
  if (booking.bookingPendingWhatsAppStatus !== "pending") {
    return { status: booking.bookingPendingWhatsAppStatus };
  }

  const bookingReference = typeof booking.bookingReference === "string"
    ? booking.bookingReference.trim()
    : "";
  if (!bookingReference) {
    booking.bookingPendingWhatsAppStatus = "failed";
    booking.bookingPendingWhatsAppLastError = "Booking reference is missing.";
    await booking.save().catch(() => undefined);
    return { status: "failed" as const };
  }

  const phone = typeof booking.whatsappNumber === "string" ? booking.whatsappNumber : "";
  const accessToken = process.env.WHATSAPP_ACCESS_TOKEN;
  const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID;
  const templateName = process.env.WHATSAPP_BOOKING_PENDING_TEMPLATE_NAME;
  const language = process.env.WHATSAPP_TEMPLATE_LANGUAGE || "en";
  if (!isE164(phone) || !accessToken || !phoneNumberId || !templateName) {
    booking.bookingPendingWhatsAppStatus = "failed";
    booking.bookingPendingWhatsAppLastError = !isE164(phone)
      ? "Invalid WhatsApp number."
      : "WhatsApp booking notification is not configured.";
    await booking.save().catch(() => undefined);
    return { status: "failed" as const };
  }

  booking.bookingPendingWhatsAppStatus = "sending";
  booking.bookingPendingWhatsAppLastAttemptAt = new Date();
  booking.bookingPendingWhatsAppLastError = "";
  try {
    await booking.save();
  } catch {
    booking.bookingPendingWhatsAppStatus = "failed";
    booking.bookingPendingWhatsAppLastError = "Could not record the WhatsApp send attempt.";
    return { status: "failed" as const };
  }

  try {
    const response = await fetch(
      `https://graph.facebook.com/v23.0/${encodeURIComponent(phoneNumberId)}/messages`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          messaging_product: "whatsapp",
          to: phone.replace(/^\+/, ""),
          type: "template",
          template: {
            name: templateName,
            language: { code: language },
            components: [{
              type: "body",
              parameters: [booking.name, bookingReference].map((text) => ({
                type: "text",
                text: String(text),
              })),
            }],
          },
        }),
        signal: AbortSignal.timeout(20_000),
        cache: "no-store",
      }
    );
    const payload: unknown = await response.json().catch(() => null);
    if (!response.ok) {
      booking.bookingPendingWhatsAppStatus = "failed";
      booking.bookingPendingWhatsAppLastError = `WhatsApp API returned ${response.status}.`;
      await booking.save().catch(() => undefined);
      const metaError = getBookingPendingMetaError(payload);
      const sensitiveValues = [
        accessToken,
        phone,
        phone.replace(/^\+/, ""),
        booking.name,
        bookingReference,
      ];
      console.error("WhatsApp booking_pending request rejected by Meta.", {
        httpStatus: response.status,
        metaErrorCode: redactBookingPendingMetaValue(metaError.code, sensitiveValues),
        metaErrorSubcode: redactBookingPendingMetaValue(metaError.subcode, sensitiveValues),
        metaErrorMessage: redactBookingPendingMetaValue(metaError.message, sensitiveValues),
        fbtraceId: redactBookingPendingMetaValue(metaError.fbtraceId, sensitiveValues),
      });
      return { status: "failed" as const };
    }

    const messageId = getWhatsAppMessageId(payload);
    booking.bookingPendingWhatsAppStatus = messageId ? "sent" : "sending";
    booking.bookingPendingWhatsAppMessageId = messageId;
    booking.bookingPendingWhatsAppLastError = messageId
      ? ""
      : "Delivery result is unknown; verify WhatsApp status before retrying.";
    await booking.save().catch(() => undefined);
    return { status: booking.bookingPendingWhatsAppStatus as "sent" | "sending" };
  } catch (error) {
    booking.bookingPendingWhatsAppStatus = "sending";
    booking.bookingPendingWhatsAppLastError = "Delivery result is unknown; verify WhatsApp status before retrying.";
    await booking.save().catch(() => undefined);
    console.error("WhatsApp booking notification request failed.", {
      name: error instanceof Error ? error.name : "UnknownError",
    });
    return { status: "sending" as const };
  }
}

export async function sendTaxiBookingConfirmation(
  bookingId: string,
  options: { retryUnknownDelivery?: boolean } = {}
) {
  await connectDB();
  const booking = await Enquiry.findOne({ _id: bookingId, recordType: "taxi_booking" });
  if (!booking) throw new Error("Taxi booking was not found.");
  if (!booking.whatsappConsent) return { status: "not_requested" as const };
  if (["sent", "delivered", "read"].includes(booking.whatsappStatus)) {
    return { status: booking.whatsappStatus };
  }
  const retryingUnknownDelivery = options.retryUnknownDelivery === true &&
    booking.whatsappStatus === "sending" &&
    isWhatsAppRetryable(booking.whatsappStatus, booking.whatsappLastAttemptAt);
  if (
    booking.whatsappStatus === "sending" &&
    !retryingUnknownDelivery
  ) {
    return { status: "sending" as const };
  }

  const phone = typeof booking.whatsappNumber === "string" ? booking.whatsappNumber : "";
  if (!isE164(phone)) {
    booking.whatsappStatus = "failed";
    booking.whatsappLastError = "Invalid WhatsApp number.";
    await booking.save();
    return { status: "failed" as const };
  }

  const accessToken = process.env.WHATSAPP_ACCESS_TOKEN;
  const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID;
  const businessAccountId = process.env.WHATSAPP_BUSINESS_ACCOUNT_ID;
  const templateName = process.env.WHATSAPP_TEMPLATE_NAME;
  const language = process.env.WHATSAPP_TEMPLATE_LANGUAGE || "en";
  if (!accessToken || !phoneNumberId || !businessAccountId || !templateName) {
    booking.whatsappStatus = "failed";
    booking.whatsappLastError = "WhatsApp Cloud API is not configured.";
    await booking.save();
    return { status: "failed" as const };
  }

  const claimStatuses: Record<string, unknown>[] = [
    { whatsappStatus: { $in: ["pending", "failed"] } },
  ];
  if (retryingUnknownDelivery) {
    claimStatuses.push({
      whatsappStatus: "sending",
      whatsappLastAttemptAt: { $lt: getWhatsAppRetryCutoff() },
    });
  }

  const claimed = await Enquiry.findOneAndUpdate(
    {
      _id: booking._id,
      recordType: "taxi_booking",
      whatsappConsent: true,
      $or: claimStatuses,
    },
    {
      $set: {
        whatsappStatus: "sending",
        whatsappLastAttemptAt: new Date(),
        whatsappLastError: "",
      },
      $inc: { whatsappAttemptCount: 1 },
    },
    { new: true }
  );
  if (!claimed) {
    const current = await Enquiry.findById(booking._id).select("whatsappStatus").lean();
    return { status: current?.whatsappStatus || "pending" };
  }

  const amountPaid = Number(claimed.paidAmount).toFixed(2);
  const parameters = [
    claimed.name,
    claimed.bookingReference,
    claimed.pickupCity,
    claimed.dropCity,
    claimed.travelDate,
    claimed.vehicleName || "Taxi",
    `INR ${amountPaid}`,
    claimed.razorpayPaymentId || "Payment verified",
    "SV Tour & Travels: +91 86680 76871",
  ];

  try {
    const response = await fetch(
      `https://graph.facebook.com/v23.0/${encodeURIComponent(phoneNumberId)}/messages`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          messaging_product: "whatsapp",
          to: phone.replace(/^\+/, ""),
          type: "template",
          template: {
            name: templateName,
            language: { code: language },
            components: [{
              type: "body",
              parameters: parameters.map((text) => ({ type: "text", text: String(text) })),
            }],
          },
        }),
        signal: AbortSignal.timeout(20_000),
        cache: "no-store",
      }
    );
    const payload: unknown = await response.json().catch(() => null);
    if (!response.ok) {
      const errorCode = getWhatsAppErrorCode(payload);
      claimed.whatsappStatus = response.status >= 500 ? "sending" : "failed";
      claimed.whatsappLastError = errorCode ? `WhatsApp API error ${errorCode}.` : `WhatsApp API returned ${response.status}.`;
      await claimed.save();
      return { status: claimed.whatsappStatus as "failed" | "sending" };
    }

    const messageId = getWhatsAppMessageId(payload);
    if (!messageId) {
      claimed.whatsappStatus = "sending";
      claimed.whatsappLastError = "Delivery result is unknown; verify WhatsApp status before retrying.";
      await claimed.save();
      return { status: "sending" as const };
    }
    claimed.whatsappMessageId = messageId;
    claimed.whatsappStatus = "sent";
    claimed.whatsappLastError = "";
    await claimed.save();
    return { status: "sent" as const, messageId };
  } catch (error) {
    claimed.whatsappLastError = "Delivery result is unknown; verify WhatsApp status before retrying.";
    await claimed.save();
    console.error("WhatsApp Cloud API request failed.", {
      name: error instanceof Error ? error.name : "UnknownError",
    });
    return { status: "sending" as const };
  }
}

export async function sendTaxiPaymentNotifications(
  paymentRecordId: string,
  razorpayPaymentId: string,
  paymentStatus: PaymentNotificationStatus,
  options: { retryFailed?: boolean } = {}
) {
  await connectDB();
  const payment = await Payment.findById(paymentRecordId);
  if (!payment || !payment.bookingReference) throw new Error("Payment record was not found.");
  const booking = await Enquiry.findOne({
    bookingReference: payment.bookingReference,
    recordType: "taxi_booking",
  });
  if (!booking) throw new Error("Taxi booking was not found for the payment.");
  if (!booking.name?.trim() || !booking.bookingReference?.trim()) {
    throw new Error("Required customer or booking details are missing for WhatsApp notification.");
  }

  const accessToken = process.env.WHATSAPP_ACCESS_TOKEN;
  const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID;
  const templateName = paymentStatus === "SUCCESS"
    ? process.env.WHATSAPP_PAYMENT_SUCCESS_TEMPLATE_NAME
    : process.env.WHATSAPP_PAYMENT_FAILED_TEMPLATE_NAME;
  const configuredOwnerNumber = process.env.WHATSAPP_OWNER_NUMBER?.trim() || "";
  const ownerNumber = normalizeRecipientPhone(configuredOwnerNumber) || SV_TOURS_WHATSAPP_NUMBER;
  const language = process.env.WHATSAPP_TEMPLATE_LANGUAGE || "en";
  if (!accessToken || !phoneNumberId || !templateName) {
    throw new Error("WhatsApp payment notifications are not configured.");
  }
  if (!razorpayPaymentId) throw new Error("Razorpay payment ID is required for WhatsApp notifications.");

  const recipients: Array<{ recipient: PaymentNotificationRecipient; phoneNumber: string }> = [
    { recipient: "owner", phoneNumber: ownerNumber },
  ];
  if (booking.whatsappConsent) {
    const customerNumber = typeof booking.whatsappNumber === "string" && booking.whatsappNumber.trim()
      ? booking.whatsappNumber.trim()
      : booking.phone;
    recipients.push({
      recipient: "customer",
      phoneNumber: normalizeRecipientPhone(customerNumber) || customerNumber,
    });
  }

  const results: Array<{ recipient: PaymentNotificationRecipient; status: string }> = [];
  const amountInRupees = Number(payment.amountPaise) / 100;
  if (!Number.isFinite(amountInRupees) || amountInRupees < 0) {
    throw new Error("The payment amount is invalid for WhatsApp notification.");
  }
  const amount = `INR ${amountInRupees.toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
  const failedAmount = amountInRupees.toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  const parameterValues = paymentStatus === "SUCCESS"
    ? [booking.name, amount, booking.bookingReference, razorpayPaymentId]
    : [booking.name, failedAmount, booking.bookingReference];
  const parameters = parameterValues.map((text) => ({ type: "text", text: String(text) }));
  const templateComponents = paymentStatus === "FAILED"
    ? [
        {
          type: "header",
          parameters: [{
            type: "image",
            image: { link: "https://www.svtourandtravels.com/opengraph-image" },
          }],
        },
        { type: "body", parameters },
      ]
    : [{ type: "body", parameters }];

  for (const target of recipients) {
    const claimed = await claimPaymentNotification(
      paymentRecordId,
      razorpayPaymentId,
      target.recipient,
      target.phoneNumber,
      options.retryFailed === true
    );
    if (!claimed) {
      results.push({ recipient: target.recipient, status: "already_processed" });
      continue;
    }

    const attemptedAt = new Date();
    if (target.recipient === "customer") {
      await Enquiry.updateOne(
        { _id: booking._id },
        {
          $set: {
            whatsappStatus: "sending",
            whatsappMessageId: "",
            whatsappLastAttemptAt: attemptedAt,
            whatsappLastError: "",
          },
          $inc: { whatsappAttemptCount: 1 },
        }
      );
    }

    if (!isE164(target.phoneNumber)) {
      await updatePaymentNotification(
        paymentRecordId,
        razorpayPaymentId,
        target.recipient,
        "failed",
        "",
        "Invalid WhatsApp number."
      );
      if (target.recipient === "customer") {
        await updateCustomerWhatsAppStatus(booking._id, "failed", "", "Invalid WhatsApp number.");
      }
      results.push({ recipient: target.recipient, status: "failed" });
      continue;
    }

    try {
      const response = await fetch(
        `https://graph.facebook.com/v23.0/${encodeURIComponent(phoneNumberId)}/messages`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${accessToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            messaging_product: "whatsapp",
            to: target.phoneNumber.replace(/^\+/, ""),
            type: "template",
            template: {
              name: templateName,
              language: { code: language },
              components: templateComponents,
            },
          }),
          signal: AbortSignal.timeout(20_000),
          cache: "no-store",
        }
      );
      const payload: unknown = await response.json().catch(() => null);
      if (!response.ok) {
        const errorCode = getWhatsAppErrorCode(payload);
        const errorDetails = getWhatsAppErrorDetails(payload);
        const status: DeliveryStatus = response.status >= 500 ? "sending" : "failed";
        const message = errorCode
          ? `WhatsApp API error ${errorCode}.`
          : `WhatsApp API returned ${response.status}.`;
        console.error("WhatsApp payment template API error.", {
          recipient: target.recipient,
          responseStatus: response.status,
          errorCode: errorCode || null,
          errorDetails: errorDetails || null,
        });
        await updatePaymentNotification(paymentRecordId, razorpayPaymentId, target.recipient, status, "", message);
        if (target.recipient === "customer") {
          await updateCustomerWhatsAppStatus(booking._id, status, "", message);
        }
        results.push({ recipient: target.recipient, status });
        continue;
      }

      const messageId = getWhatsAppMessageId(payload);
      const status: DeliveryStatus = messageId ? "sent" : "sending";
      const message = messageId ? "" : "Delivery result is unknown; verify WhatsApp status before retrying.";
      console.info("WhatsApp payment template send result.", {
        recipient: target.recipient,
        responseStatus: response.status,
        status,
        messageIdPresent: Boolean(messageId),
      });
      await updatePaymentNotification(paymentRecordId, razorpayPaymentId, target.recipient, status, messageId, message);
      if (target.recipient === "customer") {
        await updateCustomerWhatsAppStatus(booking._id, status, messageId, message);
      }
      results.push({ recipient: target.recipient, status });
    } catch (error) {
      const message = "Delivery result is unknown; verify WhatsApp status before retrying.";
      await updatePaymentNotification(paymentRecordId, razorpayPaymentId, target.recipient, "sending", "", message);
      if (target.recipient === "customer") {
        await updateCustomerWhatsAppStatus(booking._id, "sending", "", message);
      }
      console.error("WhatsApp payment notification request failed.", {
        name: error instanceof Error ? error.name : "UnknownError",
      });
      results.push({ recipient: target.recipient, status: "sending" });
    }
  }

  if (results.some((result) => result.status === "failed")) {
    throw new Error("One or more WhatsApp payment notifications failed.");
  }
  return results;
}

async function claimPaymentNotification(
  paymentRecordId: string,
  paymentId: string,
  recipient: PaymentNotificationRecipient,
  phoneNumber: string,
  retryFailed: boolean
) {
  if (retryFailed) {
    const retry = await Payment.updateOne(
      {
        _id: paymentRecordId,
        whatsappNotifications: { $elemMatch: { paymentId, recipient, status: "failed" } },
      },
      {
        $set: {
          "whatsappNotifications.$.phoneNumber": phoneNumber,
          "whatsappNotifications.$.status": "sending",
          "whatsappNotifications.$.messageId": "",
          "whatsappNotifications.$.lastError": "",
          "whatsappNotifications.$.attemptedAt": new Date(),
        },
      }
    );
    if (retry.modifiedCount > 0) return true;
  }

  const claim = await Payment.updateOne(
    {
      _id: paymentRecordId,
      whatsappNotifications: { $not: { $elemMatch: { paymentId, recipient } } },
    },
    {
      $push: {
        whatsappNotifications: {
          paymentId,
          recipient,
          phoneNumber,
          status: "sending",
          messageId: "",
          lastError: "",
          attemptedAt: new Date(),
        },
      },
    }
  );
  return claim.modifiedCount > 0;
}

async function updatePaymentNotification(
  paymentRecordId: string,
  paymentId: string,
  recipient: PaymentNotificationRecipient,
  status: DeliveryStatus,
  messageId: string,
  lastError: string
) {
  await Payment.updateOne(
    {
      _id: paymentRecordId,
      whatsappNotifications: { $elemMatch: { paymentId, recipient } },
    },
    {
      $set: {
        "whatsappNotifications.$.status": status,
        "whatsappNotifications.$.messageId": messageId,
        "whatsappNotifications.$.lastError": lastError,
      },
    }
  );
}

async function updateCustomerWhatsAppStatus(
  bookingId: unknown,
  status: DeliveryStatus,
  messageId: string,
  lastError: string
) {
  await Enquiry.updateOne(
    { _id: bookingId },
    {
      $set: {
        whatsappStatus: status,
        whatsappMessageId: messageId,
        whatsappLastError: lastError,
      },
    }
  );
}

function normalizeRecipientPhone(value: string) {
  const compact = value.trim().replace(/[\s()-]/g, "");
  if (/^\+[1-9]\d{7,14}$/.test(compact)) return compact;
  if (/^\d{10}$/.test(compact)) return `+91${compact}`;
  return "";
}

function getWhatsAppMessageId(payload: unknown) {
  if (!payload || typeof payload !== "object") return "";
  const messages = (payload as { messages?: unknown }).messages;
  if (!Array.isArray(messages) || !messages[0] || typeof messages[0] !== "object") return "";
  const id = (messages[0] as { id?: unknown }).id;
  return typeof id === "string" ? id : "";
}

function getWhatsAppErrorCode(payload: unknown) {
  if (!payload || typeof payload !== "object") return "";
  const error = (payload as { error?: unknown }).error;
  if (!error || typeof error !== "object") return "";
  const code = (error as { code?: unknown }).code;
  return typeof code === "number" || typeof code === "string" ? String(code) : "";
}

function getWhatsAppErrorDetails(payload: unknown) {
  if (!payload || typeof payload !== "object") return "";
  const error = (payload as { error?: unknown }).error;
  if (!error || typeof error !== "object") return "";
  const errorData = (error as { error_data?: unknown }).error_data;
  if (!errorData || typeof errorData !== "object") return "";
  const details = (errorData as { details?: unknown }).details;
  return typeof details === "string" ? details : "";
}

function getBookingPendingMetaError(payload: unknown): {
  code: string | number | null;
  subcode: string | number | null;
  message: string | null;
  fbtraceId: string | null;
} {
  const emptyError = { code: null, subcode: null, message: null, fbtraceId: null };
  if (!payload || typeof payload !== "object") return emptyError;
  const error = (payload as { error?: unknown }).error;
  if (!error || typeof error !== "object") return emptyError;
  const metaError = error as {
    code?: unknown;
    error_subcode?: unknown;
    message?: unknown;
    fbtrace_id?: unknown;
  };
  return {
    code: typeof metaError.code === "number" || typeof metaError.code === "string" ? metaError.code : null,
    subcode: typeof metaError.error_subcode === "number" || typeof metaError.error_subcode === "string"
      ? metaError.error_subcode
      : null,
    message: typeof metaError.message === "string" ? metaError.message : null,
    fbtraceId: typeof metaError.fbtrace_id === "string" ? metaError.fbtrace_id : null,
  };
}

function redactBookingPendingMetaValue(value: string | number | null, sensitiveValues: string[]) {
  if (typeof value !== "string") return value;
  return sensitiveValues
    .filter((sensitiveValue) => sensitiveValue.length > 0)
    .sort((left, right) => right.length - left.length)
    .reduce((redacted, sensitiveValue) => redacted.split(sensitiveValue).join("[REDACTED]"), value);
}
