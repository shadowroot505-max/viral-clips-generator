// SRT subtitle force_style strings for FFmpeg's subtitles filter
// These are ASS override styles applied via force_style parameter

export type CaptionStyleName = "bold" | "boxed" | "minimal" | "none";

export interface CaptionStyleConfig {
  name: string;
  forceStyle: string;
}

export const CAPTION_STYLES: Record<CaptionStyleName, CaptionStyleConfig> = {
  bold: {
    name: "Bold",
    forceStyle:
      "FontName=Arial,FontSize=22,Bold=1,PrimaryColour=&H00FFFFFF,OutlineColour=&H00000000,BorderStyle=1,Outline=3,Shadow=1,Alignment=2,MarginV=40",
  },
  boxed: {
    name: "Boxed",
    forceStyle:
      "FontName=Arial,FontSize=20,Bold=1,PrimaryColour=&H00FFFFFF,BackColour=&HC0000000,BorderStyle=4,Outline=0,Shadow=0,Alignment=2,MarginV=40",
  },
  minimal: {
    name: "Minimal",
    forceStyle:
      "FontName=Arial,FontSize=16,Bold=0,PrimaryColour=&H00FFFFFF,OutlineColour=&H40000000,BorderStyle=1,Outline=1,Shadow=0,Alignment=2,MarginV=50",
  },
  none: {
    name: "None",
    forceStyle: "",
  },
};

// Generate an SRT file string from transcription segments
export function generateSRT(
  segments: { start: number; end: number; text: string }[]
): string {
  return segments
    .map((seg, i) => {
      const startTs = formatSRTTime(seg.start);
      const endTs = formatSRTTime(seg.end);
      return `${i + 1}\n${startTs} --> ${endTs}\n${seg.text}\n`;
    })
    .join("\n");
}

function formatSRTTime(seconds: number): string {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = Math.floor(seconds % 60);
  const ms = Math.floor((seconds % 1) * 1000);
  return `${pad(h)}:${pad(m)}:${pad(s)},${pad3(ms)}`;
}

function pad(n: number): string {
  return n.toString().padStart(2, "0");
}

function pad3(n: number): string {
  return n.toString().padStart(3, "0");
}
