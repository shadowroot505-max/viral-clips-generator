import { NextRequest, NextResponse } from "next/server";
import { updateDb } from "@/lib/db";
import { RAW_VIDEOS_DIR } from "@/lib/storage";
import { writeFile } from "fs/promises";
import path from "path";
import fs from "fs";

export async function POST(req: NextRequest) {
  try {
    const formData = await req.formData();
    const files = formData.getAll("video") as File[];
    
    if (files.length === 0) {
      return NextResponse.json({ error: "No files uploaded" }, { status: 400 });
    }

    if (!fs.existsSync(RAW_VIDEOS_DIR)) {
      fs.mkdirSync(RAW_VIDEOS_DIR, { recursive: true });
    }

    const addedItems: any[] = [];

    for (const file of files) {
      const bytes = await file.arrayBuffer();
      const buffer = Buffer.from(bytes);
      
      const id = Math.random().toString(36).substring(2, 10);
      const ext = path.extname(file.name) || ".mp4";
      const filename = `${id}${ext}`;
      const filepath = path.join(/*turbopackIgnore: true*/ RAW_VIDEOS_DIR, filename);
      
      await writeFile(filepath, buffer);
      
      addedItems.push({
        id,
        filename,
        originalName: file.name,
        status: "pending" as const,
        progress: 0,
        message: "Waiting in queue...",
        addedAt: Date.now()
      });
    }

    const newState = updateDb((db) => {
      db.queue.push(...addedItems);
    });

    return NextResponse.json({ success: true, queue: newState.queue });
  } catch (error: any) {
    console.error("Upload error:", error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
