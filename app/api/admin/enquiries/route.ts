import { NextResponse } from "next/server";
import connectDB from "@/lib/mongodb";
import Enquiry from "@/models/Enquiry";

export async function GET() {
  try {
    await connectDB();
    const enquiries = await Enquiry.find({
      recordType: { $ne: "taxi_booking" },
      hiddenFromDashboard: { $ne: true },
    }).sort({ createdAt: -1 });
    return NextResponse.json(enquiries);
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
