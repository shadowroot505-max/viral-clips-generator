import { NextRequest, NextResponse } from "next/server";
import { getDb, updateDb } from "@/lib/db";
import { publishClip } from "@/lib/publisher";
import { RAW_VIDEOS_DIR, OUTPUT_VIDEOS_DIR } from "@/lib/storage";
import { exec } from "child_process";
import path from "path";
import util from "util";
import fs from "fs";

const execAsync = util.promisify(exec);

export async function POST(req: NextRequest) {
  try {
    const db = getDb();
    const item = db.queue.find((q) => q.status === "pending");
    
    if (!item) {
      return NextResponse.json({ message: "No pending videos" });
    }

    updateDb((state) => {
      const q = state.queue.find(q => q.id === item.id);
      if (q) {
        q.status = "processing";
        q.message = "Cron job started...";
      }
    });

    const inputPath = path.join(RAW_VIDEOS_DIR, item.filename);
    const outputFileName = `cron_${item.id}.mp4`;
    const outputPath = path.join(OUTPUT_VIDEOS_DIR, outputFileName);
    
    // Ensure output directory exists
    if (!fs.existsSync(OUTPUT_VIDEOS_DIR)) fs.mkdirSync(OUTPUT_VIDEOS_DIR, { recursive: true });

    // Process: extract the first 30 seconds as a vertical short
    const ffmpegCmd = `ffmpeg -i "${inputPath}" -t 30 -vf "scale=1080:1920:force_original_aspect_ratio=decrease,pad=1080:1920:(ow-iw)/2:(oh-ih)/2" -c:v libx264 -preset fast -c:a aac -y "${outputPath}"`;
    await execAsync(ffmpegCmd);
    
    // Publish the clip to selected platforms
    const publishResults = await publishClip(`/api/media/outputs/${outputFileName}`, db);

    updateDb((state) => {
      const q = state.queue.find(q => q.id === item.id);
      if (q) {
        q.status = "done";
        q.progress = 100;
        q.message = `Processed and published to ${publishResults.map(r => r.platform).join(', ') || 'No platforms selected'}`;
      }
    });

    return NextResponse.json({ success: true, publishResults });
  } catch (error: any) {
    console.error("Cron run error:", error);
    
    updateDb((state) => {
      const q = state.queue.find(q => q.status === "processing");
      if (q) {
        q.status = "failed";
        q.message = error.message || "Processing failed";
      }
    });

    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
