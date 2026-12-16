import { NextResponse } from "next/server";

export async function GET() {
  return NextResponse.json(
    { error: "This destructive migration endpoint has been disabled." },
    { status: 410 }
  );
}
