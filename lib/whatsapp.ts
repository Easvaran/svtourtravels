import connectDB from "@/lib/mongodb";
import { getWhatsAppRetryCutoff, isWhatsAppRetryable } from "@/lib/whatsapp-retry";
import Enquiry from "@/models/Enquiry";

const isE164 = (value: string) => /^\+[1-9]\d{7,14}$/.test(value);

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
      return { status: "failed" as const };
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
