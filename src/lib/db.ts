import fs from 'fs';
import path from 'path';
import { DB_PATH } from './storage';

export interface DbState {
  scheduleConfig: {
    daysOfWeek: number[]; // 0=Sun, 1=Mon, etc.
    time: string; // HH:MM
    postToYouTube: boolean;
    postToTikTok: boolean;
    postToInstagram: boolean;
    youtubeTokens: { access_token?: string; refresh_token?: string; expiry_date?: number } | null;
    tiktokTokens: { access_token?: string; refresh_token?: string } | null;
    instagramTokens: { access_token?: string } | null;
  };
  globalSettings: {
    mode: "ai" | "engine";
    captionStyle: "none" | "bold" | "boxed" | "minimal";
    platform: "vertical" | "square" | "landscape";
    enhance: boolean;
    quality: "standard" | "high";
    watermark: string;
    autoZoom: boolean;
    deepgramApiKey?: string;
    enableSilenceRemoval?: boolean;
    enableFaceTracking?: boolean;
    enableHormoziSubs?: boolean;
  };
  queue: {
    id: string;
    filename: string;
    originalName: string;
    status: "pending" | "processing" | "done" | "failed";
    progress: number;
    message: string;
    addedAt: number;
  }[];
}

const DEFAULT_STATE: DbState = {
  scheduleConfig: {
    daysOfWeek: [1], // Monday default
    time: '08:00',
    postToYouTube: false,
    postToTikTok: false,
    postToInstagram: false,
    youtubeTokens: null,
    tiktokTokens: null,
    instagramTokens: null
  },
  globalSettings: {
    mode: "engine",
    captionStyle: "bold",
    platform: "vertical",
    enhance: true,
    quality: "standard",
    watermark: "",
    autoZoom: false,
    deepgramApiKey: "",
    enableSilenceRemoval: true,
    enableFaceTracking: false,
    enableHormoziSubs: false
  },
  queue: []
};

export function getDb(): DbState {
  if (!fs.existsSync(DB_PATH)) {
    const dir = path.dirname(DB_PATH);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(DB_PATH, JSON.stringify(DEFAULT_STATE, null, 2));
    return DEFAULT_STATE;
  }
  try {
    return JSON.parse(fs.readFileSync(DB_PATH, 'utf-8'));
  } catch (err) {
    return DEFAULT_STATE;
  }
}

export function saveDb(state: DbState) {
  const dir = path.dirname(DB_PATH);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(DB_PATH, JSON.stringify(state, null, 2));
}

export function updateDb(updater: (state: DbState) => void) {
  const state = getDb();
  updater(state);
  saveDb(state);
  return state;
}
