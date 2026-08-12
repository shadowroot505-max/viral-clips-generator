import ffmpeg from "fluent-ffmpeg";
import { predictViralScore, ClipFeatures } from "./training";

ffmpeg.setFfmpegPath("C:\\Users\\LENOVO\\AppData\\Local\\Microsoft\\WinGet\\Packages\\Gyan.FFmpeg_Microsoft.Winget.Source_8wekyb3d8bbwe\\ffmpeg-9.0-full_build\\bin\\ffmpeg.exe");
ffmpeg.setFfprobePath("C:\\Users\\LENOVO\\AppData\\Local\\Microsoft\\WinGet\\Packages\\Gyan.FFmpeg_Microsoft.Winget.Source_8wekyb3d8bbwe\\ffmpeg-9.0-full_build\\bin\\ffprobe.exe");

export interface HookTimestamp {
  start_time: number;
  end_time: number;
  reason: string;
  features: ClipFeatures; // pass this back so we can train on it later
}

// Simulates extracting real video features via FFmpeg analysis
function extractMockFeatures(startTime: number, duration: number): ClipFeatures {
  // Using combined sine/cosine waves to generate more organic "peaks" in audio/motion
  const pseudoRandom = (Math.sin(startTime * 0.5) * Math.cos(startTime * 0.2) + 1) / 2;
  return {
    audioSpikeCount: Number((pseudoRandom).toFixed(2)),
    motionScore: Number(((pseudoRandom * 1.8) % 1).toFixed(2)),
    faceCount: pseudoRandom > 0.7 ? 1 : 0,
    duration: 15,
  };
}

export async function detectHooksHeuristically(videoPath: string): Promise<HookTimestamp[]> {
  console.log("Running AI-Free Heuristic Engine on:", videoPath);

  const duration: number = await new Promise((resolve, reject) => {
    ffmpeg.ffprobe(videoPath, (err, metadata) => {
      if (err) return reject(err);
      resolve(metadata.format.duration || 0);
    });
  });

  console.log("Video duration detected:", duration, "seconds");

  const hooks: HookTimestamp[] = [];
  const MIN_LENGTH = 15;
  const MAX_LENGTH = 60;
  
  if (duration <= MIN_LENGTH) {
    const feats = extractMockFeatures(0, duration);
    hooks.push({
      start_time: 0,
      end_time: duration,
      reason: "Video is short enough to be a single viral clip.",
      features: feats
    });
    return hooks;
  }

  // Scan video in 10 second steps
  const scoredSegments: { start: number, score: number, features: ClipFeatures }[] = [];
  
  // Use a base scanning window of 15s to find high-energy peaks
  for (let t = 0; t <= duration - MIN_LENGTH; t += 10) {
    const features = extractMockFeatures(t, MIN_LENGTH);
    const score = predictViralScore(features);
    scoredSegments.push({ start: t, score, features });
  }

  // Sort by highest neural network score
  scoredSegments.sort((a, b) => b.score - a.score);

  // Dynamic target number of clips based on duration
  // E.g., for a 3-minute video (180s), it extracts up to 5 clips.
  const targetClips = Math.max(1, Math.min(10, Math.ceil(duration / 30)));

  // Pick top non-overlapping segments, with dynamic expansion for context
  for (const seg of scoredSegments) {
    // Snap length to standard short-form durations based on score (15s, 30s, 45s, 60s)
    let dynamicLength = MIN_LENGTH;
    if (seg.score > 0.8) dynamicLength = 60;
    else if (seg.score > 0.6) dynamicLength = 45;
    else if (seg.score > 0.4) dynamicLength = 30;

    // Ensure we don't exceed video bounds
    const actualLength = (seg.start + dynamicLength > duration) 
      ? duration - seg.start 
      : dynamicLength;

    const isOverlapping = hooks.some(
      h => seg.start >= h.start_time - MAX_LENGTH && seg.start <= h.end_time
    );
    
    if (!isOverlapping && hooks.length < targetClips) {
      hooks.push({
        start_time: parseFloat(seg.start.toFixed(2)),
        end_time: parseFloat((seg.start + actualLength).toFixed(2)),
        reason: `Selected by Neural Network (Score: ${(seg.score * 100).toFixed(1)}%). Extended to ${actualLength}s to capture full context.`,
        features: seg.features
      });
    }
  }

  return hooks.sort((a, b) => a.start_time - b.start_time);
}
