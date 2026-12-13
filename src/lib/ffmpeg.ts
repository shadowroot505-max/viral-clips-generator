import fs from "fs";
import path from "path";

const WINGET_FFMPEG_BIN =
  "C:\\Users\\LENOVO\\AppData\\Local\\Microsoft\\WinGet\\Packages\\Gyan.FFmpeg_Microsoft.Winget.Source_8wekyb3d8bbwe\\ffmpeg-9.0-full_build\\bin";

export function getFfmpegPath(): string {
  if (process.env.FFMPEG_PATH) return process.env.FFMPEG_PATH;
  if (process.platform === "win32") {
    const winGetPath = path.join(WINGET_FFMPEG_BIN, "ffmpeg.exe");
    if (fs.existsSync(winGetPath)) return winGetPath;
  }
  return "ffmpeg";
}

export function getFfprobePath(): string {
  if (process.env.FFPROBE_PATH) return process.env.FFPROBE_PATH;
  if (process.platform === "win32") {
    const winGetPath = path.join(WINGET_FFMPEG_BIN, "ffprobe.exe");
    if (fs.existsSync(winGetPath)) return winGetPath;
  }
  return "ffprobe";
}
