import { NextRequest, NextResponse } from "next/server";
import { writeFile, mkdir, unlink, readdir } from "fs/promises";
import { join } from "path";
import { GoogleGenAI } from "@google/genai";
import OpenAI from "openai";
import ffmpeg from "fluent-ffmpeg";
import crypto from "crypto";
import fs from "fs";
import { exec } from "child_process";
import { detectHooksHeuristically } from "@/lib/heuristicEngine";
import { CAPTION_STYLES, generateSRT, CaptionStyleName } from "@/lib/captionStyles";

// FFmpeg binary paths (installed via winget)
const FFMPEG_BIN = "C:\\Users\\LENOVO\\AppData\\Local\\Microsoft\\WinGet\\Packages\\Gyan.FFmpeg_Microsoft.Winget.Source_8wekyb3d8bbwe\\ffmpeg-9.0-full_build\\bin";
const FFMPEG_PATH = join(FFMPEG_BIN, "ffmpeg.exe");
const FFPROBE_PATH = join(FFMPEG_BIN, "ffprobe.exe");

ffmpeg.setFfmpegPath(FFMPEG_PATH);
ffmpeg.setFfprobePath(FFPROBE_PATH);

// AI clients
const gemini = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY || "dummy" });
const openRouter = new OpenAI({
  baseURL: "https://openrouter.ai/api/v1",
  apiKey: process.env.OPENROUTER_API_KEY || "dummy",
});

const FREE_VISION_MODELS = [
  "nvidia/nemotron-nano-12b-v2-vl:free",
  "google/gemma-4-26b-a4b-it:free",
  "google/gemma-4-31b-it:free",
];

const HOOK_PROMPT = `You are analyzing frames extracted from a video. The frames are evenly spaced across the video's timeline.
Identify the most engaging, viral "hooks" (moments that grab attention, have high energy, dramatic action, or emotional impact).
The number of hooks you extract should depend on the length of the video and how many truly viral moments exist. Do not arbitrarily limit it to 2.
Each hook should dynamically capture the entire powerful statement or viral moment, lasting anywhere from 15 to 60 seconds. Do not cut off important context.

IMPORTANT: The video is {DURATION} seconds long. There are {FRAME_COUNT} frames, evenly spaced. Frame 1 is at 0 seconds, and the last frame is near the end.

Return ONLY a valid JSON array of objects, where each object has:
- "start_time" (in seconds, like 15.5)
- "end_time" (in seconds, like 30.5)
- "reason" (a short sentence explaining why it's a good hook)

Output ONLY the raw JSON array, no markdown, no explanation.`;

const GEMINI_VIDEO_PROMPT = `Watch this video and identify the most engaging, viral "hooks" (moments that grab attention).
The number of hooks you extract should depend on the length of the video and how many truly viral moments exist. Do not arbitrarily limit it to 2.
Each hook should dynamically capture the entire powerful statement or viral moment, lasting anywhere from 15 to 60 seconds. Ensure the full context of the powerful statement is preserved and not cut off.
Return ONLY a valid JSON array of objects, where each object has:
- "start_time" (in seconds, like 15.5)
- "end_time" (in seconds, like 30.5)
- "reason" (a short sentence explaining why it's a good hook)
Output nothing but the JSON array.`;

const TRANSCRIBE_PROMPT = `Transcribe the speech in this audio. Return a JSON array where each element represents a short caption segment (2-6 words each). Each element must have:
- "start": start time in seconds (number)
- "end": end time in seconds (number)
- "text": the spoken words

Keep segments short for a caption/subtitle effect. If there is no speech, return an empty array [].
Output ONLY the raw JSON array.`;

// ============== HELPER: Safe JSON extraction from AI response ==============

function extractJSON(raw: string): any[] {
  let text = raw || "[]";
  text = text.replace(/```json/gi, "").replace(/```/g, "").trim();
  const match = text.match(/\[[\s\S]*\]/);
  if (match) {
    text = match[0];
  }
  return JSON.parse(text);
}

// ============== SSE Helper ==============

type SSESender = (data: { progress: number; step: string; message: string }) => void;

// ============== MAIN HANDLER (SSE Streaming) ==============

export async function POST(req: NextRequest) {
  const encoder = new TextEncoder();

  // Parse form data BEFORE creating the stream (cannot read body twice)
  const formData = await req.formData();
  const file = formData.get("video") as File;
  const mode = formData.get("mode") as string || "engine";
  const captionStyle = (formData.get("captionStyle") as CaptionStyleName) || "none";
  const platform = formData.get("platform") as string || "vertical";
  const enhance = formData.get("enhance") === "true";
  const quality = formData.get("quality") as string || "standard";
  const watermark = formData.get("watermark") as string || "";
  const autoZoom = formData.get("autoZoom") === "true";
  const silenceRemoval = formData.get("silenceRemoval") === "true";
  const faceTracking = formData.get("faceTracking") === "true";
  const hormoziSubs = formData.get("hormoziSubs") === "true";
  const bgMusicFile = formData.get("bgMusic") as File | null;

  if (!file) {
    return NextResponse.json({ error: "No video file provided" }, { status: 400 });
  }

  const stream = new ReadableStream({
    async start(controller) {
      const send = (data: any) => {
        try {
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(data)}\n\n`));
        } catch (e) {
          // Stream may have been closed
        }
      };

      let videoPath = "";
      const tempFiles: string[] = [];

      try {
        send({ progress: 5, step: "upload", message: "Saving video to server..." });

        console.log(`\n=== Processing Video ===`);
        console.log(`Mode: ${mode} | Captions: ${captionStyle} | Platform: ${platform} | Enhance: ${enhance}`);

        const bytes = await file.arrayBuffer();
        const buffer = Buffer.from(bytes);

        const uploadsDir = join(process.cwd(), "public", "uploads");
        const outputsDir = join(process.cwd(), "public", "outputs");
        await mkdir(uploadsDir, { recursive: true });
        await mkdir(outputsDir, { recursive: true });

        const fileId = crypto.randomBytes(8).toString("hex");
        const originalFilename = file.name.replace(/[^a-zA-Z0-9.]/g, "");
        videoPath = join(uploadsDir, `${fileId}_${originalFilename}`);
        await writeFile(videoPath, buffer);
        tempFiles.push(videoPath);

        let bgMusicPath = "";
        if (bgMusicFile && bgMusicFile.size > 0) {
          const bgBytes = await bgMusicFile.arrayBuffer();
          bgMusicPath = join(uploadsDir, `bgm_${fileId}.mp3`);
          await writeFile(bgMusicPath, Buffer.from(bgBytes));
          tempFiles.push(bgMusicPath);
        }

        send({ progress: 10, step: "metadata", message: "Reading video metadata..." });

        // Get video metadata
        const metadata: any = await new Promise((resolve, reject) => {
          ffmpeg.ffprobe(videoPath, (err, data) => {
            if (err) return reject(err);
            resolve(data);
          });
        });

        const duration = metadata.format.duration || 0;
        const videoStream = metadata.streams.find((s: any) => s.codec_type === "video");
        const inputWidth = videoStream?.width || 1920;
        const inputHeight = videoStream?.height || 1080;
        console.log(`Video: ${inputWidth}x${inputHeight}, duration: ${duration}s`);

        // ============== STEP 1: DETECT HOOKS ==============
        send({ progress: 15, step: "analyzing", message: mode === "engine" ? "Running heuristic engine..." : "AI is analyzing your video..." });

        let timestamps: any[] = [];

        if (mode === "engine") {
          timestamps = await detectHooksHeuristically(videoPath);
        } else {
          timestamps = await detectHooksAI(videoPath, file.type, duration, fileId);
        }

        if (!timestamps || timestamps.length === 0) {
          throw new Error("No viral hooks identified.");
        }

        // Validate and clamp timestamps
        timestamps = timestamps.map(t => ({
          ...t,
          start_time: Math.max(0, typeof t.start_time === "string" ? parseFloat(t.start_time) : t.start_time),
          end_time: Math.min(duration, typeof t.end_time === "string" ? parseFloat(t.end_time) : t.end_time),
        })).filter(t => t.end_time > t.start_time);

        console.log("Validated timestamps:", timestamps);
        send({ progress: 40, step: "hooks_found", message: `Found ${timestamps.length} viral moments! Cutting clips...` });

        // ============== STEP 2: CUT ALL RAW CLIPS IN PARALLEL ==============
        const rawClipPaths: string[] = [];
        const cutPromises = timestamps.map((hook, i) => {
          const clipDuration = (hook.end_time - hook.start_time) || 15;
          const rawClipPath = join(uploadsDir, `raw_${fileId}_${i}.mp4`);
          rawClipPaths.push(rawClipPath);
          tempFiles.push(rawClipPath);

          return runFFmpegCommand([
            "-ss", hook.start_time.toString(),
            "-i", videoPath,
            "-t", clipDuration.toString(),
            "-c", "copy",
            "-y", rawClipPath,
          ]).then(() => console.log(`  Raw clip ${i + 1} cut ✅`));
        });

        await Promise.all(cutPromises);
        send({ progress: 55, step: "clips_cut", message: "Raw clips extracted! Generating captions..." });

        // ============== STEP 3: GENERATE CAPTIONS IN PARALLEL ==============
        const srtPaths: (string | null)[] = new Array(timestamps.length).fill(null);

        if (captionStyle !== "none") {
          const captionPromises = timestamps.map(async (hook, i) => {
            const clipDuration = (hook.end_time - hook.start_time) || 15;
            const srtPath = join(uploadsDir, `subs_${fileId}_${i}.srt`);
            tempFiles.push(srtPath);

            try {
              const segments = await transcribeAudio(rawClipPaths[i], clipDuration, fileId, i);
              if (segments.length > 0) {
                const srtContent = generateSRT(segments);
                await writeFile(srtPath, srtContent, "utf-8");
                console.log(`  Captions for clip ${i + 1} generated (${segments.length} segments) ✅`);
                srtPaths[i] = srtPath;
              } else {
                console.log(`  No speech detected in clip ${i + 1}, skipping captions.`);
              }
            } catch (captionErr: any) {
              console.error(`  Caption generation for clip ${i + 1} failed:`, captionErr.message);
            }
          });

          await Promise.all(captionPromises);
        }

        send({ progress: 75, step: "rendering", message: "Rendering final clips with effects..." });

        // ============== STEP 4: RENDER ALL FINAL CLIPS IN PARALLEL ==============
        const renderPromises = timestamps.map(async (hook, i) => {
          const outputFilename = `clip_${fileId}_${i}.mp4`;
          const outputPath = join(outputsDir, outputFilename);

          const filterParts: string[] = [];
          let currentV = "0:v";
          let currentA = "0:a?";

          // Auto-Zoom Filter
          if (autoZoom) {
            filterParts.push(`[${currentV}]zoompan=z='min(zoom+0.0005,1.5)':d=1:x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)'[zoomed]`);
            currentV = "zoomed";
          }

          // Framing Filter
          if (platform === "vertical") {
            filterParts.push(`[${currentV}]scale=-2:1920,crop=1080:1920[framed]`);
          } else if (platform === "square") {
            filterParts.push(`[${currentV}]scale=-2:1080,crop=1080:1080[framed]`);
          } else {
            filterParts.push(`[${currentV}]scale=1920:1080:force_original_aspect_ratio=decrease,pad=1920:1080:(ow-iw)/2:(oh-ih)/2[framed]`);
          }
          currentV = "framed";

          // Cinematic Enhancement Filter (Denoise, S-Curve, Color Balance, Saturation, Sharpen)
          if (enhance) {
            filterParts.push(`[${currentV}]hqdn3d=3:2:4:4,curves=all='0/0 0.2/0.15 0.8/0.85 1/1',colorbalance=rs=0.05:bs=-0.05:rm=0.05:bm=-0.05,eq=saturation=1.35:gamma=1.05:brightness=0.01,unsharp=3:3:1.2:3:3:0.2[enhanced]`);
            currentV = "enhanced";
          }

          // Subtitles Filter
          const srtPath = srtPaths[i];
          if (srtPath && fs.existsSync(srtPath)) {
            const style = CAPTION_STYLES[captionStyle];
            const escapedSrtPath = srtPath.replace(/\\/g, "/").replace(/:/g, "\\:");
            filterParts.push(`[${currentV}]subtitles='${escapedSrtPath}':force_style='${style.forceStyle}'[captioned]`);
            currentV = "captioned";
          }

          // Watermark Filter
          if (watermark) {
            const escapedWm = watermark.replace(/'/g, "").replace(/:/g, ""); // basic sanitize
            filterParts.push(`[${currentV}]drawtext=text='${escapedWm}':fontcolor=white@0.5:fontsize=48:x=w-tw-20:y=h-th-20[watermarked]`);
            currentV = "watermarked";
          }
          
          // Connect final video output
          filterParts.push(`[${currentV}]null[final_v]`);

          // Background Music Mixing
          let ffmpegArgs = ["-i", rawClipPaths[i]];
          if (bgMusicPath) {
            ffmpegArgs.push("-i", bgMusicPath);
            filterParts.push(`[1:a]volume=0.1[bgm];[0:a][bgm]amix=inputs=2:duration=first:dropout_transition=2[final_a]`);
            currentA = "final_a";
          }

          const filterGraph = filterParts.join(";");
          ffmpegArgs.push("-filter_complex", filterGraph);
          ffmpegArgs.push("-map", "[final_v]");
          ffmpegArgs.push("-map", bgMusicPath ? "[final_a]" : "0:a?");
          
          // Quality and Codec settings
          const crf = quality === "high" ? "18" : "23";
          ffmpegArgs.push(
            "-c:v", "libx264",
            "-preset", "veryfast",
            "-crf", crf,
            "-c:a", "aac",
            "-b:a", "128k",
            "-r", "30",
            "-y", outputPath
          );

          await runFFmpegCommand(ffmpegArgs);
          console.log(`  Final render clip ${i + 1} complete ✅`);

          // Send per-clip progress
          const clipProgress = 75 + Math.round((i + 1) / timestamps.length * 20);
          send({ progress: clipProgress, step: "rendering", message: `Rendered clip ${i + 1} of ${timestamps.length}...` });

          return {
            url: `/outputs/${outputFilename}`,
            reason: hook.reason || "High engagement potential detected.",
          };
        });

        const results = await Promise.all(renderPromises);

        // Cleanup temp files
        for (const tmp of tempFiles) {
          await unlink(tmp).catch(() => {});
        }

        console.log(`\n=== Done! Generated ${results.length} clips ===\n`);
        send({ progress: 100, step: "done", message: "All clips ready!", clips: results });

      } catch (error: any) {
        console.error("Video processing error:", error);
        for (const tmp of tempFiles) {
          await unlink(tmp).catch(() => {});
        }
        send({ progress: -1, step: "error", message: error.message || "Failed to process video" });
      }

      controller.close();
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      "Connection": "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}

// ============== AI HOOK DETECTION ==============

async function detectHooksAI(
  videoPath: string,
  mimeType: string,
  duration: number,
  fileId: string
): Promise<any[]> {
  // Try Gemini first
  try {
    console.log("Attempting Gemini (gemini-2.0-flash)...");

    const uploadResponse = await gemini.files.upload({
      file: videoPath,
      config: { mimeType: mimeType || "video/mp4" }
    });

    let isReady = false;
    let attempts = 0;
    while (!isReady && attempts < 20) {
      const fileInfo = await gemini.files.get({ name: uploadResponse.name! });
      if (fileInfo.state === "ACTIVE") {
        isReady = true;
      } else if (fileInfo.state === "FAILED") {
        throw new Error("Gemini file processing failed.");
      } else {
        await new Promise(r => setTimeout(r, 1500));
        attempts++;
      }
    }
    if (!isReady) throw new Error("Timeout waiting for Gemini.");

    const response = await gemini.models.generateContent({
      model: "gemini-2.0-flash",
      contents: [{
        role: "user",
        parts: [
          { fileData: { fileUri: uploadResponse.uri!, mimeType: uploadResponse.mimeType! } },
          { text: GEMINI_VIDEO_PROMPT },
        ],
      }],
      config: { responseMimeType: "application/json" },
    });

    const timestamps = extractJSON(response.text || "[]");
    console.log("✅ Gemini extracted timestamps:", timestamps);
    return timestamps;
  } catch (geminiError: any) {
    console.error("❌ Gemini failed:", geminiError.message);
  }

  // Fallback: OpenRouter with compressed frames
  console.log("Falling back to OpenRouter...");
  const framesDir = join(process.cwd(), "public", "uploads", `frames_${fileId}`);
  await mkdir(framesDir, { recursive: true });

  const frameCount = 5;
  const interval = Math.max(1, Math.floor(duration / frameCount));

  await runFFmpegCommand([
    "-y",
    "-i", videoPath,
    "-vf", `fps=1/${interval},scale=512:-1`,
    "-q:v", "8",
    "-frames:v", frameCount.toString(),
    join(framesDir, "frame_%04d.jpg"),
  ]);

  const frameFiles = await readdir(framesDir);
  const sortedFrames = frameFiles.sort().slice(0, frameCount);

  const promptText = HOOK_PROMPT
    .replace("{DURATION}", duration.toFixed(1))
    .replace("{FRAME_COUNT}", sortedFrames.length.toString());

  const contentParts: any[] = [{ type: "text", text: promptText }];
  for (const frameFile of sortedFrames) {
    const frameBuffer = await fs.promises.readFile(join(framesDir, frameFile));
    contentParts.push({
      type: "image_url",
      image_url: { url: `data:image/jpeg;base64,${frameBuffer.toString("base64")}` },
    });
  }

  for (const modelId of FREE_VISION_MODELS) {
    try {
      console.log(`  Trying model: ${modelId}`);
      const completion = await openRouter.chat.completions.create({
        model: modelId,
        messages: [{ role: "user", content: contentParts }],
      });

      const timestamps = extractJSON(completion.choices[0].message.content || "[]");
      console.log(`✅ OpenRouter (${modelId}) extracted timestamps:`, timestamps);

      await fs.promises.rm(framesDir, { recursive: true, force: true });
      return timestamps;
    } catch (modelError: any) {
      console.error(`  ❌ ${modelId} failed:`, modelError.message);
    }
  }

  await fs.promises.rm(framesDir, { recursive: true, force: true });
  throw new Error("All AI providers failed. Try the Heuristic Engine mode.");
}

// ============== CAPTION TRANSCRIPTION ==============

async function transcribeAudio(
  clipPath: string,
  clipDuration: number,
  fileId: string,
  clipIndex: number
): Promise<{ start: number; end: number; text: string }[]> {
  const audioPath = join(
    process.cwd(), "public", "uploads", `audio_${fileId}_${clipIndex}.wav`
  );

  await runFFmpegCommand([
    "-i", clipPath,
    "-vn",
    "-acodec", "pcm_s16le",
    "-ar", "16000",
    "-ac", "1",
    "-y", audioPath,
  ]);

  // ---- Try Gemini with inline data (fastest) ----
  try {
    console.log(`  Transcribing clip ${clipIndex + 1} audio with Gemini (inline)...`);

    const audioBuffer = await fs.promises.readFile(audioPath);
    const base64Audio = audioBuffer.toString("base64");

    const response = await gemini.models.generateContent({
      model: "gemini-2.0-flash",
      contents: [{
        role: "user",
        parts: [
          { inlineData: { mimeType: "audio/wav", data: base64Audio } },
          { text: TRANSCRIBE_PROMPT },
        ],
      }],
      config: { responseMimeType: "application/json" },
    });

    const segments = extractJSON(response.text || "[]");
    console.log(`  ✅ Gemini transcribed ${segments.length} segments (inline)`);

    await unlink(audioPath).catch(() => {});
    return segments;
  } catch (err: any) {
    console.error(`  ❌ Gemini inline transcription failed:`, err.message);
  }

  // ---- Fallback: Gemini with file upload ----
  try {
    console.log(`  Retrying Gemini with file upload...`);

    const uploadResponse = await gemini.files.upload({
      file: audioPath,
      config: { mimeType: "audio/wav" }
    });

    let isReady = false;
    let attempts = 0;
    while (!isReady && attempts < 10) {
      const fileInfo = await gemini.files.get({ name: uploadResponse.name! });
      if (fileInfo.state === "ACTIVE") {
        isReady = true;
      } else if (fileInfo.state === "FAILED") {
        throw new Error("Audio processing failed.");
      } else {
        await new Promise(r => setTimeout(r, 1500));
        attempts++;
      }
    }
    if (!isReady) throw new Error("Timeout waiting for audio processing.");

    const response = await gemini.models.generateContent({
      model: "gemini-2.0-flash",
      contents: [{
        role: "user",
        parts: [
          { fileData: { fileUri: uploadResponse.uri!, mimeType: "audio/wav" } },
          { text: TRANSCRIBE_PROMPT },
        ],
      }],
      config: { responseMimeType: "application/json" },
    });

    const segments = extractJSON(response.text || "[]");
    console.log(`  ✅ Gemini transcribed ${segments.length} segments (file upload)`);

    await unlink(audioPath).catch(() => {});
    return segments;
  } catch (err: any) {
    console.error("  ❌ Gemini file upload transcription failed:", err.message);
  }

  // ---- Fallback: OpenRouter ----
  try {
    console.log("  Falling back to OpenRouter for caption generation...");
    const fallbackModel = "google/gemma-4-26b-a4b-it:free";

    const audioBuffer = await fs.promises.readFile(audioPath);
    const base64Audio = audioBuffer.toString("base64");

    const capPrompt = `Transcribe the speech in this audio. Return a JSON array where each element represents a short caption segment (2-6 words each). Each element must have:
- "start": start time in seconds (number)
- "end": end time in seconds (number)
- "text": the spoken words

Keep segments short for a caption/subtitle effect. If there is no speech, return an empty array [].
Output ONLY the raw JSON array.`;

    const completion = await openRouter.chat.completions.create({
      model: fallbackModel,
      messages: [{
        role: "user",
        content: [
          { type: "text", text: capPrompt },
          {
            type: "image_url",
            image_url: { url: `data:audio/wav;base64,${base64Audio}` }
          }
        ]
      }],
    });

    const segments = extractJSON(completion.choices[0].message.content || "[]");
    console.log(`    ✅ OpenRouter generated ${segments.length} caption segments`);

    await unlink(audioPath).catch(() => {});
    return segments;
  } catch (fallbackErr: any) {
    console.error("  ❌ OpenRouter caption fallback failed:", fallbackErr.message);
  }

  // ---- Fallback: Local Whisper ----
  try {
    console.log("  Falling back to Local Whisper Model...");

    const { pipeline } = await import('@xenova/transformers');
    const transcriber = await pipeline('automatic-speech-recognition', 'Xenova/whisper-tiny.en');

    const output = await transcriber(audioPath, {
      chunk_length_s: 30,
      stride_length_s: 5,
      return_timestamps: "word",
    }) as any;

    const segments: { start: number; end: number; text: string }[] = [];
    if (output && output.chunks) {
      let currentSegment: any = { start: 0, end: 0, text: "" };
      let wordCount = 0;

      for (const chunk of output.chunks) {
        if (!chunk.timestamp) continue;
        const [start, end] = chunk.timestamp;

        if (wordCount === 0) {
          currentSegment.start = start;
          currentSegment.text = chunk.text;
          currentSegment.end = end;
          wordCount++;
        } else {
          currentSegment.text += " " + chunk.text.trim();
          currentSegment.end = end;
          wordCount++;
        }

        if (wordCount >= 4 || chunk.text.includes('.') || chunk.text.includes('?') || chunk.text.includes('!')) {
          segments.push({ ...currentSegment });
          currentSegment = { start: 0, end: 0, text: "" };
          wordCount = 0;
        }
      }
      if (wordCount > 0) {
        segments.push({ ...currentSegment });
      }
    }

    console.log(`    ✅ Local Whisper generated ${segments.length} caption segments`);
    await unlink(audioPath).catch(() => {});
    return segments;
  } catch (localErr: any) {
    console.error("  ❌ Local Whisper fallback failed:", localErr.message);
  }

  await unlink(audioPath).catch(() => {});
  console.log("  ⚠️ All caption generation methods failed. Proceeding without captions.");
  return [];
}

// ============== FFMPEG COMMAND RUNNER ==============

function runFFmpegCommand(args: string[]): Promise<void> {
  return new Promise((resolve, reject) => {
    const cmd = `"${FFMPEG_PATH}" ${args.map(a => `"${a}"`).join(" ")}`;

    exec(cmd, { timeout: 120000, windowsHide: true, maxBuffer: 1024 * 1024 * 10 }, (error, stdout, stderr) => {
      if (error) {
        const lastArg = args[args.length - 1];
        if (lastArg && fs.existsSync(lastArg)) {
          resolve();
        } else {
          reject(new Error(`FFmpeg command failed: ${stderr?.toString().slice(-200) || error.message}`));
        }
      } else {
        resolve();
      }
    });
  });
}
