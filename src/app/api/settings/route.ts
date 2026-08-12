import { NextRequest, NextResponse } from "next/server";
import { getDb, updateDb } from "@/lib/db";

export async function POST(req: NextRequest) {
  try {
    const data = await req.json();
    
    const newState = updateDb((db) => {
      if (data.scheduleConfig) {
        db.scheduleConfig = { ...db.scheduleConfig, ...data.scheduleConfig };
      }
      if (data.globalSettings) {
        db.globalSettings = { ...db.globalSettings, ...data.globalSettings };
      }
    });

    return NextResponse.json({ success: true, db: newState });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

export async function GET() {
  const db = getDb();
  return NextResponse.json(db);
}
