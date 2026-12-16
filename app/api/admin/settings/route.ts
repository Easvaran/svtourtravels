import { NextResponse } from "next/server";
import connectDB from "@/lib/mongodb";
import Settings from "@/models/Settings";

export const runtime = "nodejs";

const toSafeAdminSettings = (settings: { toObject: () => Record<string, unknown> }) => {
  const data = settings.toObject();
  delete data.adminPassword;
  delete data.adminPasswordHash;
  delete data.resetOtp;
  delete data.resetOtpExpires;
  return data;
};

export async function GET() {
  try {
    await connectDB();
    let settings = await Settings.findOne();
    
    if (!settings) {
      settings = await Settings.create({});
    }
    
    return NextResponse.json(
      {
        success: true,
        message: "Settings fetched successfully",
        data: toSafeAdminSettings(settings)
      },
      {
        status: 200,
        headers: { "Content-Type": "application/json; charset=utf-8" }
      }
    );
  } catch (error) {
    console.error("GET ERROR:", error);
    return NextResponse.json(
      {
        success: false,
        message: "Failed to load settings"
      },
      {
        status: 500,
        headers: { "Content-Type": "application/json; charset=utf-8" }
      }
    );
  }
}

async function handleUpdate(request: Request) {
  try {
    await connectDB();
    
    const body = await request.json();
    
    const updatedSettings = await Settings.findOneAndUpdate(
      {},
      body,
      { new: true, upsert: true }
    );
    
    return NextResponse.json(
      {
        success: true,
        message: "Settings updated successfully",
        data: toSafeAdminSettings(updatedSettings)
      },
      {
        status: 200,
        headers: { "Content-Type": "application/json; charset=utf-8" }
      }
    );
  } catch (error) {
    console.error("UPDATE ERROR:", error);
    return NextResponse.json(
      {
        success: false,
        message: "Failed to update settings"
      },
      {
        status: 500,
        headers: { "Content-Type": "application/json; charset=utf-8" }
      }
    );
  }
}

export async function PUT(request: Request) {
  return handleUpdate(request);
}

export async function POST(request: Request) {
  return handleUpdate(request);
}
