import { NextResponse } from "next/server";
import connectDB from "@/lib/mongodb";
import Tour from "@/models/Tour";
import Package from "@/models/Package";
import Enquiry from "@/models/Enquiry";

export async function GET() {
  try {
    await connectDB();
    const tourCount = await Tour.countDocuments();
    const enquiryFilter = { recordType: { $ne: "taxi_booking" } };
    const enquiryCount = await Enquiry.countDocuments(enquiryFilter);
    
    // Get recent enquiries that are not hidden
    const visibleEnquiries = {
      ...enquiryFilter,
      hiddenFromDashboard: { $ne: true },
    };
    const recentEnquiries = await Enquiry.find(visibleEnquiries).sort({ createdAt: -1 }).limit(5);
    
    // Get stats for last 7 days
    const sevenDaysAgo = new Date();
    sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);
    const recentEnquiryCount = await Enquiry.countDocuments({ 
      createdAt: { $gte: sevenDaysAgo },
      ...visibleEnquiries
    });

    return NextResponse.json({
      tourCount,
      enquiryCount,
      recentEnquiryCount,
      recentEnquiries
    });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
