import path from "path";

// On Render, we will set STORAGE_DIR to "/data" (the persistent disk)
// In local dev, it will default to a "data" folder in the project root.
export const STORAGE_DIR = process.env.STORAGE_DIR || path.join(process.cwd(), "data");

export const DB_PATH = path.join(STORAGE_DIR, "db.json");
export const RAW_VIDEOS_DIR = path.join(STORAGE_DIR, "raw");
export const OUTPUT_VIDEOS_DIR = path.join(STORAGE_DIR, "outputs");
