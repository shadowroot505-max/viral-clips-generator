import { NextRequest, NextResponse } from "next/server";
import { exec } from "child_process";
import util from "util";
import fs from "fs";
import path from "path";
import crypto from "crypto";
import { RAW_VIDEOS_DIR, OUTPUT_VIDEOS_DIR } from "@/lib/storage";

const execAsync = util.promisify(exec);

export async function POST(req: NextRequest) {
  const tempFiles: string[] = [];
  try {
    const formData = await req.formData();
    const file = formData.get("video") as File;
    const startTime = formData.get("startTime") as string;
    const endTime = formData.get("endTime") as string;
    const crop = formData.get("crop") as string;
    const textOverlay = formData.get("textOverlay") as string;
    const filter = formData.get("filter") as string;
    const normalizeAudio = formData.get("normalizeAudio") === "true";
    const speed = parseFloat(formData.get("speed") as string) || 1.0;
    const fadeIn = formData.get("fadeIn") === "true";
    const fadeOut = formData.get("fadeOut") === "true";
    const volume = parseInt(formData.get("volume") as string) || 100;
    const brightness = parseFloat(formData.get("brightness") as string) || 0;
    const contrast = parseFloat(formData.get("contrast") as string) || 1.0;
    const saturation = parseFloat(formData.get("saturation") as string) || 1.0;
    const kenBurns = formData.get("kenBurns") === "true";
    const pipPosition = formData.get("pipPosition") as string || "bottom";
    const logoPosition = formData.get("logoPosition") as string || "top-right";
    const audioTrackVol = parseInt(formData.get("audioTrackVol") as string) || 50;
    const pipVideoFile = formData.get("pipVideo") as File | null;
    const logoFile = formData.get("logo") as File | null;
    const audioTrackFile = formData.get("audioTrack") as File | null;

    if (!file) {
      return NextResponse.json({ error: "No video file provided" }, { status: 400 });
    }

    // Prepare directories
    if (!fs.existsSync(RAW_VIDEOS_DIR)) fs.mkdirSync(RAW_VIDEOS_DIR, { recursive: true });
    if (!fs.existsSync(OUTPUT_VIDEOS_DIR)) fs.mkdirSync(OUTPUT_VIDEOS_DIR, { recursive: true });

    // Save uploaded file
    const buffer = Buffer.from(await file.arrayBuffer());
    const fileId = crypto.randomBytes(8).toString("hex");
    const inputExt = path.extname(file.name) || ".mp4";
    const inputPath = path.join(RAW_VIDEOS_DIR, `studio_${fileId}${inputExt}`);
    fs.writeFileSync(inputPath, buffer);
    tempFiles.push(inputPath);

    // Save PiP video if provided
    let pipPath = "";
    if (pipVideoFile) {
      const pipBuffer = Buffer.from(await pipVideoFile.arrayBuffer());
      const pipExt = path.extname(pipVideoFile.name) || ".mp4";
      pipPath = path.join(RAW_VIDEOS_DIR, `studio_pip_${fileId}${pipExt}`);
      fs.writeFileSync(pipPath, pipBuffer);
      tempFiles.push(pipPath);
    }

    // Save logo if provided
    let logoPath = "";
    if (logoFile) {
      const logoBuffer = Buffer.from(await logoFile.arrayBuffer());
      const logoExt = path.extname(logoFile.name) || ".png";
      logoPath = path.join(RAW_VIDEOS_DIR, `studio_logo_${fileId}${logoExt}`);
      fs.writeFileSync(logoPath, logoBuffer);
      tempFiles.push(logoPath);
    }

    // Save audio track if provided
    let audioTrackPath = "";
    if (audioTrackFile) {
      const audioBuffer = Buffer.from(await audioTrackFile.arrayBuffer());
      const audioExt = path.extname(audioTrackFile.name) || ".mp3";
      audioTrackPath = path.join(RAW_VIDEOS_DIR, `studio_audio_${fileId}${audioExt}`);
      fs.writeFileSync(audioTrackPath, audioBuffer);
      tempFiles.push(audioTrackPath);
    }

    const outputFileName = `studio_out_${fileId}.mp4`;
    const outputPath = path.join(OUTPUT_VIDEOS_DIR, outputFileName);

    // ── Probe video duration for fade-out timing ──
    let duration = 0;
    try {
      const probeCmd = `ffprobe -v error -show_entries format=duration -of csv=p=0 "${inputPath}"`;
      const { stdout } = await execAsync(probeCmd);
      duration = parseFloat(stdout.trim()) || 0;
      const effectiveStart = Number(startTime) || 0;
      const effectiveEnd = Number(endTime) || duration;
      duration = effectiveEnd - effectiveStart;
    } catch {
      duration = 30;
    }

    // ═══════════════════════════════════════════
    //  Build FFmpeg Command
    // ═══════════════════════════════════════════

    let ffmpegCmd = `ffmpeg -y`;

    // 1. Trimming
    if (startTime && Number(startTime) > 0) ffmpegCmd += ` -ss ${startTime}`;
    if (endTime && Number(endTime) > 0) ffmpegCmd += ` -to ${endTime}`;

    ffmpegCmd += ` -i "${inputPath}"`;

    // Additional inputs
    let inputIdx = 1; // input 0 is the main video
    let pipInputIdx = -1;
    let logoInputIdx = -1;
    let audioTrackInputIdx = -1;

    if (pipPath) {
      ffmpegCmd += ` -i "${pipPath}"`;
      pipInputIdx = inputIdx++;
    }
    if (logoPath) {
      ffmpegCmd += ` -i "${logoPath}"`;
      logoInputIdx = inputIdx++;
    }
    if (audioTrackPath) {
      ffmpegCmd += ` -i "${audioTrackPath}"`;
      audioTrackInputIdx = inputIdx++;
    }

    // ── Use filter_complex when we have multiple inputs ──
    const useFilterComplex = pipPath || logoPath || audioTrackPath;

    let vfFilters: string[] = [];
    let afFilters: string[] = [];
    let filterComplex = "";

    // Current label for video stream in filter_complex
    let currentVideoLabel = "[0:v]";
    let currentAudioLabel = "[0:a]";
    let complexParts: string[] = [];

    // ═══ Picture-in-Picture (Split-Screen) ═══
    if (pipPath && pipInputIdx >= 0) {
      // Create a vertical split-screen (9:16 viral format)
      // Stack main video and PiP video vertically, each taking half the screen
      if (pipPosition === "top") {
        // Main on top, PiP on bottom
        complexParts.push(`[0:v]scale=1080:960:force_original_aspect_ratio=decrease,pad=1080:960:(ow-iw)/2:(oh-ih)/2[main_half]`);
        complexParts.push(`[${pipInputIdx}:v]scale=1080:960:force_original_aspect_ratio=decrease,pad=1080:960:(ow-iw)/2:(oh-ih)/2[pip_half]`);
        complexParts.push(`[main_half][pip_half]vstack=inputs=2[stacked]`);
      } else {
        // PiP on top, Main on bottom
        complexParts.push(`[${pipInputIdx}:v]scale=1080:960:force_original_aspect_ratio=decrease,pad=1080:960:(ow-iw)/2:(oh-ih)/2[pip_half]`);
        complexParts.push(`[0:v]scale=1080:960:force_original_aspect_ratio=decrease,pad=1080:960:(ow-iw)/2:(oh-ih)/2[main_half]`);
        complexParts.push(`[pip_half][main_half]vstack=inputs=2[stacked]`);
      }
      currentVideoLabel = "[stacked]";
      // Use only the main video's audio
      currentAudioLabel = "[0:a]";
    }

    // ═══ Cropping / Framing (applied after PiP if no PiP) ═══
    if (!pipPath) {
      if (crop === "9:16") {
        vfFilters.push("scale=1080:1920:force_original_aspect_ratio=decrease,pad=1080:1920:(ow-iw)/2:(oh-ih)/2");
      } else if (crop === "1:1") {
        vfFilters.push("scale=1080:1080:force_original_aspect_ratio=decrease,pad=1080:1080:(ow-iw)/2:(oh-ih)/2");
      } else if (crop === "16:9") {
        vfFilters.push("scale=1920:1080:force_original_aspect_ratio=decrease,pad=1920:1080:(ow-iw)/2:(oh-ih)/2");
      } else if (crop === "4:5") {
        vfFilters.push("scale=1080:1350:force_original_aspect_ratio=decrease,pad=1080:1350:(ow-iw)/2:(oh-ih)/2");
      }
    }

    // ═══ Color Grading / Filters ═══
    if (filter === "cinematic") {
      vfFilters.push("hqdn3d=3:2:4:4,curves=all='0/0 0.2/0.15 0.8/0.85 1/1',colorbalance=rs=0.05:bs=-0.05:rm=0.05:bm=-0.05,eq=saturation=1.35:gamma=1.05,unsharp=3:3:1.2:3:3:0.2");
    } else if (filter === "vibrant") {
      vfFilters.push("eq=saturation=1.5:contrast=1.1:brightness=0.02,unsharp=5:5:1.0:5:5:0.0");
    } else if (filter === "bw") {
      vfFilters.push("colorchannelmixer=.3:.4:.3:0:.3:.4:.3:0:.3:.4:.3,eq=contrast=1.2");
    } else if (filter === "warm") {
      vfFilters.push("colortemperature=temperature=6500,eq=saturation=1.15:brightness=0.03,unsharp=3:3:0.8:3:3:0.1");
    } else if (filter === "cool") {
      vfFilters.push("colortemperature=temperature=9500,eq=saturation=1.1:contrast=1.05,unsharp=3:3:0.8:3:3:0.1");
    } else if (filter === "vintage") {
      vfFilters.push("curves=r='0/0.1 0.5/0.55 1/0.9':g='0/0.05 0.5/0.5 1/0.85':b='0/0 0.5/0.4 1/0.75',eq=saturation=0.8:contrast=1.15,noise=alls=15:allf=t");
    } else if (filter === "sharpen") {
      vfFilters.push("hqdn3d=2:1:3:3,unsharp=7:7:2.5:7:7:0.0");
    } else if (filter === "denoise") {
      vfFilters.push("hqdn3d=6:4:8:6");
    }

    if (brightness !== 0 || contrast !== 1.0 || saturation !== 1.0) {
      vfFilters.push(`eq=brightness=${brightness.toFixed(2)}:contrast=${contrast.toFixed(2)}:saturation=${saturation.toFixed(2)}`);
    }

    // ═══ Ken Burns Effect (Slow Zoom-In) ═══
    if (kenBurns && duration > 0) {
      // Zoom from 1.0x to 1.15x over the duration. Uses zoompan filter.
      const totalFrames = Math.ceil(duration * 25);
      vfFilters.push(`zoompan=z='min(1.15,1+0.15*on/${totalFrames})':d=1:x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':s=1920x1080:fps=25`);
    }

    // ═══ Text Overlay ═══
    if (textOverlay && textOverlay.trim().length > 0) {
      const escapedText = textOverlay.replace(/'/g, "\\'").replace(/:/g, "\\:");
      vfFilters.push(`drawtext=text='${escapedText}':fontcolor=white:fontsize=72:x=(w-text_w)/2:y=(h-text_h)/2+200:box=1:boxcolor=black@0.5:boxborderw=10`);
    }

    // ═══ Speed Change ═══
    if (speed !== 1.0 && speed > 0) {
      vfFilters.push(`setpts=${(1 / speed).toFixed(4)}*PTS`);
      if (speed >= 0.25 && speed <= 4.0) {
        if (speed > 2.0) {
          afFilters.push(`atempo=2.0,atempo=${(speed / 2.0).toFixed(4)}`);
        } else if (speed < 0.5) {
          afFilters.push(`atempo=0.5,atempo=${(speed / 0.5).toFixed(4)}`);
        } else {
          afFilters.push(`atempo=${speed.toFixed(4)}`);
        }
      }
    }

    // ═══ Fade-In ═══
    if (fadeIn) {
      vfFilters.push("fade=t=in:st=0:d=1");
      afFilters.push("afade=t=in:st=0:d=1");
    }

    // ═══ Fade-Out ═══
    if (fadeOut && duration > 1) {
      const fadeStart = Math.max(0, duration - 1);
      vfFilters.push(`fade=t=out:st=${fadeStart.toFixed(2)}:d=1`);
      afFilters.push(`afade=t=out:st=${fadeStart.toFixed(2)}:d=1`);
    }

    // ═══ Volume Control ═══
    if (volume !== 100) {
      const vol = (volume / 100).toFixed(2);
      afFilters.push(`volume=${vol}`);
    }

    // ═══ Audio Normalization ═══
    if (normalizeAudio) {
      afFilters.push("loudnorm=I=-16:TP=-1.5:LRA=11");
    }

    // ═══ Assemble Command ═══
    if (useFilterComplex) {
      // Build a filter_complex chain
      let fcParts = [...complexParts];

      // Apply vf filters to the video stream
      if (vfFilters.length > 0) {
        fcParts.push(`${currentVideoLabel}${vfFilters.join(',')}[vf_out]`);
        currentVideoLabel = "[vf_out]";
      }

      // Logo overlay (must be done in filter_complex since it references another input)
      if (logoPath && logoInputIdx >= 0) {
        const logoScale = `[${logoInputIdx}:v]scale=120:-1[logo_scaled]`;
        let overlayPos = "W-w-20:20"; // top-right default
        if (logoPosition === "top-left") overlayPos = "20:20";
        else if (logoPosition === "bottom-right") overlayPos = "W-w-20:H-h-20";
        else if (logoPosition === "bottom-left") overlayPos = "20:H-h-20";
        else if (logoPosition === "center") overlayPos = "(W-w)/2:(H-h)/2";

        fcParts.push(logoScale);
        fcParts.push(`${currentVideoLabel}[logo_scaled]overlay=${overlayPos}:format=auto[logo_out]`);
        currentVideoLabel = "[logo_out]";
      }

      // Audio: apply af filters to main audio
      if (afFilters.length > 0) {
        fcParts.push(`${currentAudioLabel}${afFilters.join(',')}[af_out]`);
        currentAudioLabel = "[af_out]";
      }

      // Multi-Track Audio Merging
      if (audioTrackPath && audioTrackInputIdx >= 0) {
        const trackVol = (audioTrackVol / 100).toFixed(2);
        fcParts.push(`[${audioTrackInputIdx}:a]volume=${trackVol}[track_vol]`);
        fcParts.push(`${currentAudioLabel}[track_vol]amix=inputs=2:duration=first:dropout_transition=2[mixed_audio]`);
        currentAudioLabel = "[mixed_audio]";
      }

      ffmpegCmd += ` -filter_complex "${fcParts.join(';')}"`;
      ffmpegCmd += ` -map "${currentVideoLabel}" -map "${currentAudioLabel}"`;
      ffmpegCmd += ` -c:v libx264 -preset fast -c:a aac -shortest "${outputPath}"`;

    } else {
      // Simple mode: no extra inputs
      // Logo overlay without filter_complex is not possible, so handle inline
      if (vfFilters.length > 0) {
        ffmpegCmd += ` -vf "${vfFilters.join(',')}"`;
      }
      if (afFilters.length > 0) {
        ffmpegCmd += ` -af "${afFilters.join(',')}"`;
      }
      ffmpegCmd += ` -c:v libx264 -preset fast -c:a aac "${outputPath}"`;
    }

    console.log("[Studio] Executing:", ffmpegCmd);
    await execAsync(ffmpegCmd, { maxBuffer: 1024 * 1024 * 50 });

    return NextResponse.json({
      success: true,
      url: `/api/media/outputs/${outputFileName}`
    });

  } catch (error: any) {
    console.error("Studio API Error:", error);
    return NextResponse.json({ error: error.message || "Failed to process video in Studio" }, { status: 500 });
  }
}
