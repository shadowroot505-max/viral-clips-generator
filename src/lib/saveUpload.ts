import fs from "fs";
import { Readable } from "stream";
import { pipeline } from "stream/promises";

/**
 * Streams a Web File directly to disk without buffering the entire file in RAM.
 */
export async function saveUploadedFile(file: File, destPath: string): Promise<void> {
  const webStream = file.stream();
  const nodeStream = Readable.fromWeb(webStream as unknown as import("stream/web").ReadableStream);
  await pipeline(nodeStream, fs.createWriteStream(destPath));
}
