import { NextResponse } from "next/server";
import connectDB from "@/lib/mongodb";
import Enquiry from "@/models/Enquiry";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const query = searchParams.get("q")?.trim().slice(0, 100) || "";
  const status = searchParams.get("status") || "";
  const filter: Record<string, unknown> = { recordType: "taxi_booking" };

  if (status && ["pending", "payment_pending", "paid", "confirmed", "failed", "cancelled"].includes(status)) {
    filter.bookingStatus = status;
  }
  if (query) {
    const escaped = query.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const pattern = new RegExp(escaped, "i");
    filter.$or = [
      { bookingReference: pattern },
      { phone: pattern },
      { name: pattern },
    ];
  }

  try {
    await connectDB();
    const bookings = await Enquiry.find(filter)
      .select("-bookingAccessTokenHash -clientRequestId")
      .sort({ createdAt: -1 })
      .limit(250)
      .lean();
    return NextResponse.json(bookings);
  } catch (error) {
    console.error("Could not retrieve taxi bookings.", {
      name: error instanceof Error ? error.name : "UnknownError",
    });
    return NextResponse.json({ error: "Taxi bookings are temporarily unavailable." }, { status: 500 });
  }
}
