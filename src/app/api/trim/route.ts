import { NextRequest, NextResponse } from "next/server";
import { exec } from "child_process";
import path from "path";
import crypto from "crypto";

export async function POST(req: NextRequest) {
  try {
    const { videoUrl, startTime, endTime } = await req.json();

    if (!videoUrl || startTime === undefined || endTime === undefined) {
      return NextResponse.json({ error: "Missing parameters" }, { status: 400 });
    }

    // Extract filename from URL (e.g. /outputs/clip_123.mp4 -> clip_123.mp4)
    const filename = videoUrl.split('/').pop();
    if (!filename) throw new Error("Invalid video URL");

    const inputPath = path.join(process.cwd(), "public", "outputs", filename);
    const newFilename = `trimmed_${crypto.randomBytes(4).toString("hex")}_${filename}`;
    const outputPath = path.join(process.cwd(), "public", "outputs", newFilename);

    const ffmpegBin = "C:\\Users\\LENOVO\\AppData\\Local\\Microsoft\\WinGet\\Packages\\Gyan.FFmpeg_Microsoft.Winget.Source_8wekyb3d8bbwe\\ffmpeg-9.0-full_build\\bin\\ffmpeg.exe";

    const duration = endTime - startTime;

    // Fast trim using stream copy since we are just cutting a pre-rendered clip
    const cmd = `"${ffmpegBin}" -ss ${startTime} -i "${inputPath}" -t ${duration} -c copy -y "${outputPath}"`;

    await new Promise((resolve, reject) => {
      exec(cmd, { timeout: 30000, windowsHide: true }, (error, stdout, stderr) => {
        if (error) {
          reject(new Error(stderr || error.message));
        } else {
          resolve(true);
        }
      });
    });

    return NextResponse.json({ url: `/outputs/${newFilename}` });
  } catch (error: any) {
    console.error("Trim error:", error);
    return NextResponse.json({ error: error.message || "Failed to trim clip" }, { status: 500 });
  }
}
