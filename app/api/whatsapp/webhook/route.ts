import { createHmac, timingSafeEqual } from "crypto";
import { NextResponse } from "next/server";
import connectDB from "@/lib/mongodb";
import Enquiry from "@/models/Enquiry";
import Payment from "@/models/Payment";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const mode = searchParams.get("hub.mode");
  const token = searchParams.get("hub.verify_token");
  const challenge = searchParams.get("hub.challenge");
  const expectedToken = process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN;
  if (mode !== "subscribe" || !expectedToken || token !== expectedToken || !challenge) {
    return new NextResponse("Forbidden", { status: 403 });
  }
  return new NextResponse(challenge, { status: 200 });
}

export async function POST(request: Request) {
  const appSecret = process.env.WHATSAPP_APP_SECRET;
  if (!appSecret) {
    return NextResponse.json({ error: "WhatsApp webhook is not configured." }, { status: 503 });
  }
  const rawBody = await request.text();
  const signature = request.headers.get("x-hub-signature-256") || "";
  if (!isValidSignature(rawBody, signature, appSecret)) {
    return NextResponse.json({ error: "Invalid webhook signature." }, { status: 401 });
  }

  let payload: unknown;
  try {
    payload = JSON.parse(rawBody);
  } catch {
    return NextResponse.json({ error: "Invalid webhook payload." }, { status: 400 });
  }

  try {
    const updates = extractStatuses(payload);
    await connectDB();
    for (const update of updates) {
      const lastError = update.status === "failed" && update.errorCode
        ? `WhatsApp delivery failed (${update.errorCode}).`
        : "";
      await Enquiry.updateOne(
        {
          recordType: "taxi_booking",
          whatsappConsent: true,
          whatsappMessageId: update.messageId,
          whatsappStatus: { $in: allowedPreviousStatuses(update.status) },
        },
        {
          $set: {
            whatsappStatus: update.status,
            whatsappLastError: lastError,
          },
        }
      );
      await Payment.updateMany(
        { "whatsappNotifications.messageId": update.messageId },
        {
          $set: {
            "whatsappNotifications.$[notification].status": update.status,
            "whatsappNotifications.$[notification].lastError": lastError,
          },
        },
        {
          arrayFilters: [{
            "notification.messageId": update.messageId,
            "notification.status": { $in: allowedPreviousStatuses(update.status) },
          }],
        }
      );
    }
    return NextResponse.json({ received: true });
  } catch (error) {
    console.error("WhatsApp status webhook processing failed.", {
      name: error instanceof Error ? error.name : "UnknownError",
    });
    return NextResponse.json({ error: "Webhook processing failed." }, { status: 500 });
  }
}

function allowedPreviousStatuses(status: "sent" | "delivered" | "read" | "failed") {
  switch (status) {
    case "sent":
      return ["sending", "sent"];
    case "delivered":
      return ["sending", "sent", "delivered", "failed"];
    case "read":
      return ["sending", "sent", "delivered", "read", "failed"];
    case "failed":
      return ["sending", "sent", "failed"];
  }
}

function isValidSignature(body: string, signature: string, secret: string) {
  const match = /^sha256=([a-f0-9]{64})$/i.exec(signature);
  if (!match) return false;
  const expected = createHmac("sha256", secret).update(body).digest();
  const received = Buffer.from(match[1], "hex");
  return received.length === expected.length && timingSafeEqual(received, expected);
}

function extractStatuses(payload: unknown) {
  const updates: Array<{
    messageId: string;
    status: "sent" | "delivered" | "read" | "failed";
    errorCode?: string;
  }> = [];
  if (!isRecord(payload) || !Array.isArray(payload.entry)) return updates;

  for (const entry of payload.entry) {
    if (!isRecord(entry) || !Array.isArray(entry.changes)) continue;
    for (const change of entry.changes) {
      if (!isRecord(change) || !isRecord(change.value) || !Array.isArray(change.value.statuses)) continue;
      for (const item of change.value.statuses) {
        if (!isRecord(item) || typeof item.id !== "string") continue;
        if (!["sent", "delivered", "read", "failed"].includes(String(item.status))) continue;
        const errorObject = Array.isArray(item.errors) && isRecord(item.errors[0]) ? item.errors[0] : null;
        updates.push({
          messageId: item.id,
          status: item.status as "sent" | "delivered" | "read" | "failed",
          errorCode: typeof errorObject?.code === "number" ? String(errorObject.code) : undefined,
        });
      }
    }
  }
  return updates;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}
