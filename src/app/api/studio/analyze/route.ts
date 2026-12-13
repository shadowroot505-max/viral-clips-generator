import { NextRequest, NextResponse } from "next/server";
import { exec } from "child_process";
import util from "util";
import fs from "fs";
import path from "path";
import crypto from "crypto";
import { RAW_VIDEOS_DIR, OUTPUT_VIDEOS_DIR } from "@/lib/storage";
import { saveUploadedFile } from "@/lib/saveUpload";

const execAsyncRaw = util.promisify(exec);
const execAsync = (cmd: string) => execAsyncRaw(cmd, { maxBuffer: 1024 * 1024 * 50 });

// Analyze an uploaded video: probe metadata, extract audio, generate waveform
export async function POST(req: NextRequest) {
  try {
    const formData = await req.formData();
    const file = formData.get("video") as File;

    if (!file) {
      return NextResponse.json({ error: "No video file provided" }, { status: 400 });
    }

    // Prepare directories
    if (!fs.existsSync(RAW_VIDEOS_DIR)) fs.mkdirSync(RAW_VIDEOS_DIR, { recursive: true });
    if (!fs.existsSync(OUTPUT_VIDEOS_DIR)) fs.mkdirSync(OUTPUT_VIDEOS_DIR, { recursive: true });

    // Clean up stale studio_* files older than 1 hour to prevent ENOSPC
    const now = Date.now();
    for (const dir of [RAW_VIDEOS_DIR, OUTPUT_VIDEOS_DIR]) {
      try {
        for (const f of fs.readdirSync(dir)) {
          if (!f.startsWith("studio_")) continue;
          const p = path.join(dir, f);
          const st = fs.statSync(p);
          if (now - st.mtimeMs > 3600000) {
            fs.unlinkSync(p);
          }
        }
      } catch {}
    }

    // Save uploaded file by streaming to disk (avoids OOM on large videos)
    const fileId = crypto.randomBytes(8).toString("hex");
    const inputExt = path.extname(file.name) || ".mp4";
    const inputPath = path.join(RAW_VIDEOS_DIR, `studio_${fileId}${inputExt}`);
    await saveUploadedFile(file, inputPath);

    // 1. Probe video metadata (duration, resolution, codecs)
    const probeCmd = `ffprobe -v error -show_entries format=duration,size,bit_rate:stream=codec_type,codec_name,width,height,r_frame_rate,sample_rate,channels -of json "${inputPath}"`;
    const { stdout: probeOut } = await execAsync(probeCmd);
    const probeData = JSON.parse(probeOut);

    const duration = parseFloat(probeData.format?.duration || "0");
    const fileSize = parseInt(probeData.format?.size || "0");
    const bitRate = parseInt(probeData.format?.bit_rate || "0");

    let videoStream: any = null;
    let audioStream: any = null;
    for (const stream of probeData.streams || []) {
      if (stream.codec_type === "video" && !videoStream) videoStream = stream;
      if (stream.codec_type === "audio" && !audioStream) audioStream = stream;
    }

    // 2, 3, 4: Run audio extraction, waveform generation, and thumbnails in parallel
    const audioFileName = `studio_audio_${fileId}.aac`;
    const audioPath = path.join(OUTPUT_VIDEOS_DIR, audioFileName);

    const waveformFileName = `studio_waveform_${fileId}.png`;
    const waveformPath = path.join(OUTPUT_VIDEOS_DIR, waveformFileName);

    const audioTask = audioStream
      ? execAsync(`ffmpeg -y -i "${inputPath}" -vn -c:a aac -b:a 192k "${audioPath}"`)
          .then(() => true)
          .catch(() => false)
      : Promise.resolve(false);

    const waveformTask = audioStream
      ? execAsync(
          `ffmpeg -y -i "${inputPath}" -filter_complex "aformat=channel_layouts=mono,showwavespic=s=1200x120:colors=#3b82f6" -frames:v 1 "${waveformPath}"`
        )
          .then(() => true)
          .catch(() => false)
      : Promise.resolve(false);

    const thumbCount = duration > 0 ? Math.min(8, Math.max(4, Math.floor(duration / 5))) : 0;
    const interval = thumbCount > 0 ? duration / thumbCount : 0;
    const thumbTasks = Array.from({ length: thumbCount }, (_, i) => {
      const ts = (interval * i + interval / 2).toFixed(2);
      const thumbName = `studio_thumb_${fileId}_${i}.jpg`;
      const thumbPath = path.join(OUTPUT_VIDEOS_DIR, thumbName);
      return execAsync(
        `ffmpeg -y -ss ${ts} -i "${inputPath}" -frames:v 1 -vf "scale=160:-1" -q:v 5 "${thumbPath}"`
      )
        .then(() => `/api/media/outputs/${thumbName}`)
        .catch(() => null);
    });

    const [hasAudio, hasWaveform, thumbResults] = await Promise.all([
      audioTask,
      waveformTask,
      Promise.all(thumbTasks),
    ]);
    const thumbnails = thumbResults.filter((t): t is string => t !== null);

    // Parse frame rate
    let fps = 0;
    if (videoStream?.r_frame_rate) {
      const parts = videoStream.r_frame_rate.split("/");
      fps = parts.length === 2 ? Math.round(parseInt(parts[0]) / parseInt(parts[1])) : parseInt(parts[0]);
    }

    return NextResponse.json({
      success: true,
      fileId,
      inputPath: `/api/media/raw/studio_${fileId}${inputExt}`,
      metadata: {
        duration: Math.round(duration * 100) / 100,
        fileSize,
        bitRate,
        width: videoStream?.width || 0,
        height: videoStream?.height || 0,
        fps,
        videoCodec: videoStream?.codec_name || "unknown",
        audioCodec: audioStream?.codec_name || "none",
        audioSampleRate: audioStream?.sample_rate || null,
        audioChannels: audioStream?.channels || 0,
      },
      audio: hasAudio ? `/api/media/outputs/${audioFileName}` : null,
      waveform: hasWaveform ? `/api/media/outputs/${waveformFileName}` : null,
      thumbnails,
    });
  } catch (error: any) {
    console.error("Studio Analyze Error:", error);
    return NextResponse.json({ error: error.message || "Failed to analyze video" }, { status: 500 });
  }
}
