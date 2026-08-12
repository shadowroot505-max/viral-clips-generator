import { NextRequest, NextResponse } from "next/server";
import { getDb, updateDb } from "@/lib/db";

export async function GET() {
  const db = getDb();
  return NextResponse.json({ queue: db.queue });
}
