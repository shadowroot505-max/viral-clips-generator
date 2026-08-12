import { NextRequest, NextResponse } from "next/server";
import { STORAGE_DIR } from "@/lib/storage";
import path from "path";
import fs from "fs";

// This route serves files from the persistent storage directory
// e.g. /api/media/outputs/cron_abc123.mp4 -> STORAGE_DIR/outputs/cron_abc123.mp4
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ path: string[] }> }
) {
  try {
    const { path: segments } = await params;
    const filePath = path.join(STORAGE_DIR, ...segments);

    // Security: prevent path traversal
    const resolved = path.resolve(filePath);
    const storageResolved = path.resolve(STORAGE_DIR);
    if (!resolved.startsWith(storageResolved)) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    if (!fs.existsSync(filePath)) {
      return NextResponse.json({ error: "File not found" }, { status: 404 });
    }

    const fileBuffer = fs.readFileSync(filePath);
    const ext = path.extname(filePath).toLowerCase();
    
    const mimeTypes: Record<string, string> = {
      '.mp4': 'video/mp4',
      '.webm': 'video/webm',
      '.mov': 'video/quicktime',
      '.avi': 'video/x-msvideo',
      '.mkv': 'video/x-matroska',
      '.jpg': 'image/jpeg',
      '.jpeg': 'image/jpeg',
      '.png': 'image/png',
    };

    return new NextResponse(fileBuffer, {
      headers: {
        'Content-Type': mimeTypes[ext] || 'application/octet-stream',
        'Content-Length': fileBuffer.length.toString(),
      },
    });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
