import { NextResponse } from "next/server";
import connectDB from "@/lib/mongodb";
import Settings from "@/models/Settings";

export async function GET() {
  try {
    await connectDB();
    const settings = await Settings.findOne()
      .select("websiteName logoUrl faviconUrl contactEmail contactPhone whatsappNumber address mapIframe socialLinks tariffNote metaTitle metaDescription logoAltText");
    return NextResponse.json({ success: true, data: settings?.toObject() || null });
  } catch (error) {
    console.error("Public settings request failed.", error);
    return NextResponse.json({ success: false, message: "Failed to load settings." }, { status: 500 });
  }
}
