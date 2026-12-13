import { NextRequest, NextResponse } from "next/server";
import { exec } from "child_process";
import util from "util";
import fs from "fs";
import path from "path";
import crypto from "crypto";
import { RAW_VIDEOS_DIR, OUTPUT_VIDEOS_DIR } from "@/lib/storage";
import { saveUploadedFile } from "@/lib/saveUpload";

const execAsync = util.promisify(exec);

export async function POST(req: NextRequest) {
  const tempFiles: string[] = [];
  try {
    const formData = await req.formData();
    const file = formData.get("video") as File | null;
    const existingFileId = formData.get("fileId") as string | null;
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
    const pipPosition = (formData.get("pipPosition") as string) || "bottom";
    const logoPosition = (formData.get("logoPosition") as string) || "top-right";
    const audioTrackVol = parseInt(formData.get("audioTrackVol") as string) || 50;
    const vignette = formData.get("vignette") === "true";
    const flipH = formData.get("flipH") === "true";
    const rotate = (formData.get("rotate") as string) || "0";
    const textPosition = (formData.get("textPosition") as string) || "bottom";
    const blurBg = formData.get("blurBg") === "true";
    const muteAudio = formData.get("muteAudio") === "true";
    const filmGrain = formData.get("filmGrain") === "true";
    const pipVideoFile = formData.get("pipVideo") as File | null;
    const logoFile = formData.get("logo") as File | null;
    const audioTrackFile = formData.get("audioTrack") as File | null;

    // Prepare directories
    if (!fs.existsSync(RAW_VIDEOS_DIR)) fs.mkdirSync(RAW_VIDEOS_DIR, { recursive: true });
    if (!fs.existsSync(OUTPUT_VIDEOS_DIR)) fs.mkdirSync(OUTPUT_VIDEOS_DIR, { recursive: true });

    let fileId = existingFileId || "";
    let inputPath = "";

    // Check if we already have this file on disk from the analyze step
    if (fileId) {
      const existingFiles = fs.readdirSync(RAW_VIDEOS_DIR).filter(f => f.startsWith(`studio_${fileId}`));
      if (existingFiles.length > 0) {
        inputPath = path.join(RAW_VIDEOS_DIR, existingFiles[0]);
      }
    }

    // If no existing file found on disk, save the newly uploaded file
    if (!inputPath) {
      if (!file) {
        return NextResponse.json({ error: "No video file provided" }, { status: 400 });
      }
      fileId = crypto.randomBytes(8).toString("hex");
      const inputExt = path.extname(file.name) || ".mp4";
      inputPath = path.join(RAW_VIDEOS_DIR, `studio_${fileId}${inputExt}`);
      await saveUploadedFile(file, inputPath);
    }

    // Save PiP video if provided
    let pipPath = "";
    if (pipVideoFile && pipVideoFile.size > 0) {
      const pipBuffer = Buffer.from(await pipVideoFile.arrayBuffer());
      const pipExt = path.extname(pipVideoFile.name) || ".mp4";
      pipPath = path.join(RAW_VIDEOS_DIR, `studio_pip_${fileId}${pipExt}`);
      fs.writeFileSync(pipPath, pipBuffer);
      tempFiles.push(pipPath);
    }

    // Save logo if provided
    let logoPath = "";
    if (logoFile && logoFile.size > 0) {
      const logoBuffer = Buffer.from(await logoFile.arrayBuffer());
      const logoExt = path.extname(logoFile.name) || ".png";
      logoPath = path.join(RAW_VIDEOS_DIR, `studio_logo_${fileId}${logoExt}`);
      fs.writeFileSync(logoPath, logoBuffer);
      tempFiles.push(logoPath);
    }

    // Save audio track if provided
    let audioTrackPath = "";
    if (audioTrackFile && audioTrackFile.size > 0) {
      const audioBuffer = Buffer.from(await audioTrackFile.arrayBuffer());
      const audioExt = path.extname(audioTrackFile.name) || ".mp3";
      audioTrackPath = path.join(RAW_VIDEOS_DIR, `studio_audio_${fileId}${audioExt}`);
      fs.writeFileSync(audioTrackPath, audioBuffer);
      tempFiles.push(audioTrackPath);
    }

    const outputFileName = `studio_out_${fileId}.mp4`;
    const outputPath = path.join(OUTPUT_VIDEOS_DIR, outputFileName);

    // Probe video duration for fade-out timing
    let duration = 0;
    try {
      const probeCmd = `ffprobe -v error -show_entries format=duration -of csv=p=0 "${inputPath}"`;
      const { stdout } = await execAsync(probeCmd);
      duration = parseFloat(stdout.trim()) || 0;
      const effectiveStart = Number(startTime) || 0;
      const effectiveEnd = Number(endTime) || duration;
      duration = Math.max(1, effectiveEnd - effectiveStart);
    } catch {
      duration = 30;
    }

    // Build FFmpeg Command
    let ffmpegCmd = `ffmpeg -y`;

    // 1. Trimming
    const startSec = (startTime && startTime.trim() !== "") ? parseFloat(startTime) : NaN;
    const endSec = (endTime && endTime.trim() !== "") ? parseFloat(endTime) : NaN;

    if (!isNaN(startSec) && startSec > 0) {
      ffmpegCmd += ` -ss ${startSec}`;
    }
    if (!isNaN(endSec) && endSec > (isNaN(startSec) ? 0 : startSec)) {
      if (!isNaN(startSec) && startSec > 0) {
        ffmpegCmd += ` -to ${endSec}`;
      } else {
        ffmpegCmd += ` -t ${endSec}`;
      }
    }

    ffmpegCmd += ` -i "${inputPath}"`;

    let nextInputIdx = 1;
    let pipInputIdx = -1;
    let logoInputIdx = -1;
    let audioTrackInputIdx = -1;

    if (pipPath) {
      ffmpegCmd += ` -i "${pipPath}"`;
      pipInputIdx = nextInputIdx++;
    }
    if (logoPath) {
      ffmpegCmd += ` -i "${logoPath}"`;
      logoInputIdx = nextInputIdx++;
    }
    if (audioTrackPath) {
      ffmpegCmd += ` -i "${audioTrackPath}"`;
      audioTrackInputIdx = nextInputIdx++;
    }

    // 2. Video and Audio Filters
    const vfFilters: string[] = [];
    const afFilters: string[] = [];

    // Filter presets
    if (filter === "cinematic") {
      vfFilters.push("hqdn3d=3:2:4:4,curves=all='0/0 0.2/0.15 0.8/0.85 1/1',colorbalance=rs=0.05:bs=-0.05:rm=0.05:bm=-0.05,eq=saturation=1.2:contrast=1.05");
    } else if (filter === "vibrant") {
      vfFilters.push("eq=saturation=1.6:contrast=1.1");
    } else if (filter === "sharpen") {
      vfFilters.push("unsharp=5:5:1.5:5:5:0.5");
    } else if (filter === "denoise") {
      vfFilters.push("hqdn3d=6:4:8:6");
    } else if (filter === "vintage") {
      vfFilters.push("curves=vintage,colorchannelmixer=.393:.769:.189:0:.349:.686:.168:0:.272:.534:.131");
    } else if (filter === "bw") {
      vfFilters.push("hue=s=0");
    } else if (filter === "warm") {
      vfFilters.push("colorbalance=rs=0.2:gs=0.1:bs=-0.2:rm=0.2:gm=0.1:bm=-0.2");
    } else if (filter === "cool") {
      vfFilters.push("colorbalance=rs=-0.2:gs=0:bs=0.2:rm=-0.2:gm=0:bm=0.2");
    } else if (filter === "dramatic") {
      vfFilters.push("curves=strong_contrast,eq=saturation=0.8");
    } else if (filter === "cyberpunk") {
      vfFilters.push("eq=contrast=1.4:saturation=1.8,colorbalance=rs=0.3:bs=0.4:rm=0.2:bm=0.3");
    }

    // Crop (ensure dimensions are guaranteed even for H.264)
    const cropDims: Record<string, [number, number]> = {
      "9:16": [1080, 1920],
      "1:1": [1080, 1080],
      "16:9": [1920, 1080],
      "4:5": [1080, 1350],
    };
    if (cropDims[crop]) {
      const [cw, ch] = cropDims[crop];
      if (blurBg) {
        vfFilters.push(
          `split[bg][fg];[bg]scale=${cw}:${ch}:force_original_aspect_ratio=increase,crop=${cw}:${ch},boxblur=20:5[bg_b];[fg]scale=${cw}:${ch}:force_original_aspect_ratio=decrease[fg_s];[bg_b][fg_s]overlay=(W-w)/2:(H-h)/2`
        );
      } else {
        vfFilters.push(`scale=${cw}:${ch}:force_original_aspect_ratio=increase,crop=${cw}:${ch}`);
      }
    }

    // PiP layout
    let useFilterComplex = false;
    let complexParts: string[] = [];
    let currentVideoLabel = "[0:v]";
    let currentAudioLabel = "[0:a]";

    if (pipPath && pipInputIdx >= 0) {
      useFilterComplex = true;
      if (pipPosition === "top") {
        complexParts.push(
          `[0:v]scale=1080:960:force_original_aspect_ratio=increase,crop=1080:960[pip_main]`,
          `[${pipInputIdx}:v]scale=1080:960:force_original_aspect_ratio=increase,crop=1080:960[pip_sec]`,
          `[pip_sec][pip_main]vstack=inputs=2[pip_stacked]`
        );
      } else {
        complexParts.push(
          `[0:v]scale=1080:960:force_original_aspect_ratio=increase,crop=1080:960[pip_main]`,
          `[${pipInputIdx}:v]scale=1080:960:force_original_aspect_ratio=increase,crop=1080:960[pip_sec]`,
          `[pip_main][pip_sec]vstack=inputs=2[pip_stacked]`
        );
      }
      currentVideoLabel = "[pip_stacked]";
    }

    if (logoPath || audioTrackPath) {
      useFilterComplex = true;
    }

    // Brightness, Contrast, Saturation
    if (brightness !== 0 || contrast !== 1.0 || saturation !== 1.0) {
      vfFilters.push(`eq=brightness=${brightness.toFixed(2)}:contrast=${contrast.toFixed(2)}:saturation=${saturation.toFixed(2)}`);
    }

    // Ken Burns Effect (Slow Zoom-In)
    if (kenBurns && duration > 0) {
      const totalFrames = Math.ceil(duration * 25);
      vfFilters.push(`zoompan=z='min(1.15,1+0.15*on/${totalFrames})':d=1:x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':fps=25`);
    }

    // Text Overlay (specify fontfile on Windows to prevent Fontconfig crash)
    if (textOverlay && textOverlay.trim().length > 0) {
      const escapedText = textOverlay.replace(/'/g, "\\'").replace(/:/g, "\\:");
      const fontOpt = (process.platform === "win32" && fs.existsSync("C:\\Windows\\Fonts\\arial.ttf"))
        ? ":fontfile='C\\:/Windows/Fonts/arial.ttf'"
        : "";
      const yPos = textPosition === "top" ? "80" : textPosition === "center" ? "(h-text_h)/2" : "h-text_h-100";
      vfFilters.push(`drawtext=text='${escapedText}'${fontOpt}:fontcolor=white:fontsize=72:x=(w-text_w)/2:y=${yPos}:box=1:boxcolor=black@0.5:boxborderw=10`);
    }

    // Vignette, Flip Horizontal & Rotation
    if (vignette) {
      vfFilters.push("vignette=PI/4");
    }
    if (flipH) {
      vfFilters.push("hflip");
    }
    if (rotate === "90") {
      vfFilters.push("transpose=1");
    } else if (rotate === "180") {
      vfFilters.push("transpose=2,transpose=2");
    } else if (rotate === "270") {
      vfFilters.push("transpose=2");
    }
    if (filmGrain) {
      vfFilters.push("noise=alls=15:allf=t+u");
    }

    // Speed Change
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

    // Fade-In
    if (fadeIn) {
      vfFilters.push("fade=t=in:st=0:d=1");
      afFilters.push("afade=t=in:st=0:d=1");
    }

    // Fade-Out
    if (fadeOut && duration > 1) {
      const fadeStart = Math.max(0, duration - 1);
      vfFilters.push(`fade=t=out:st=${fadeStart.toFixed(2)}:d=1`);
      afFilters.push(`afade=t=out:st=${fadeStart.toFixed(2)}:d=1`);
    }

    // Volume Control
    if (muteAudio) {
      afFilters.push("volume=0");
    } else if (volume !== 100) {
      const vol = (volume / 100).toFixed(2);
      afFilters.push(`volume=${vol}`);
    }

    // Audio Normalization
    if (normalizeAudio) {
      afFilters.push("loudnorm=I=-16:TP=-1.5:LRA=11");
    }

    // Assemble Command
    if (useFilterComplex) {
      let fcParts = [...complexParts];

      if (vfFilters.length > 0) {
        fcParts.push(`${currentVideoLabel}${vfFilters.join(',')}[vf_out]`);
        currentVideoLabel = "[vf_out]";
      }

      if (logoPath && logoInputIdx >= 0) {
        const logoScale = `[${logoInputIdx}:v]scale=120:-1[logo_scaled]`;
        let overlayPos = "W-w-20:20";
        if (logoPosition === "top-left") overlayPos = "20:20";
        else if (logoPosition === "bottom-right") overlayPos = "W-w-20:H-h-20";
        else if (logoPosition === "bottom-left") overlayPos = "20:H-h-20";
        else if (logoPosition === "center") overlayPos = "(W-w)/2:(H-h)/2";

        fcParts.push(logoScale);
        fcParts.push(`${currentVideoLabel}[logo_scaled]overlay=${overlayPos}:format=auto[logo_out]`);
        currentVideoLabel = "[logo_out]";
      }

      if (afFilters.length > 0) {
        fcParts.push(`${currentAudioLabel}${afFilters.join(',')}[af_out]`);
        currentAudioLabel = "[af_out]";
      }

      if (audioTrackPath && audioTrackInputIdx >= 0) {
        const trackVol = (audioTrackVol / 100).toFixed(2);
        fcParts.push(`[${audioTrackInputIdx}:a]volume=${trackVol}[track_vol]`);
        fcParts.push(`${currentAudioLabel}[track_vol]amix=inputs=2:duration=first:dropout_transition=2[mixed_audio]`);
        currentAudioLabel = "[mixed_audio]";
      }

      ffmpegCmd += ` -filter_complex "${fcParts.join(';')}"`;
      const audioMap = (afFilters.length > 0 || (audioTrackPath && audioTrackInputIdx >= 0)) ? `"${currentAudioLabel}"` : `"0:a?"`;
      ffmpegCmd += ` -map "${currentVideoLabel}" -map ${audioMap}`;
      ffmpegCmd += ` -c:v libx264 -preset ultrafast -threads 0 -pix_fmt yuv420p -c:a aac -movflags +faststart -shortest "${outputPath}"`;

    } else if (vfFilters.length === 0 && afFilters.length === 0) {
      ffmpegCmd += ` -c copy -movflags +faststart "${outputPath}"`;
    } else {
      if (vfFilters.length > 0) {
        ffmpegCmd += ` -vf "${vfFilters.join(',')}"`;
      }
      if (afFilters.length > 0) {
        ffmpegCmd += ` -af "${afFilters.join(',')}"`;
      }
      ffmpegCmd += ` -c:v libx264 -preset ultrafast -threads 0 -pix_fmt yuv420p -c:a aac -movflags +faststart "${outputPath}"`;
    }

    console.log("[Studio] Executing:", ffmpegCmd);
    await execAsync(ffmpegCmd, { maxBuffer: 1024 * 1024 * 100 });

    return NextResponse.json({
      success: true,
      url: `/api/media/outputs/${outputFileName}`
    });

  } catch (error: any) {
    console.error("Studio API Error:", error);
    return NextResponse.json({ error: error.message || "Failed to process video in Studio" }, { status: 500 });
  } finally {
    // Clean up temporary sidecar files (PiP, audio track, logo)
    for (const f of tempFiles) {
      if (fs.existsSync(f)) {
        try { fs.unlinkSync(f); } catch {}
      }
    }
  }
}
