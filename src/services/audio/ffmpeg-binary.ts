import ffmpegInstaller from "@ffmpeg-installer/ffmpeg";
import ffprobeInstaller from "@ffprobe-installer/ffprobe";
import { execSync } from "child_process";

let cachedFFmpegPath: string | null = null;
let cachedFFprobePath: string | null = null;

/**
 * Returns the path to the ffmpeg executable.
 * First probes system PATH; if unavailable (like on Vercel Serverless),
 * falls back to @ffmpeg-installer/ffmpeg.
 */
export function getFFmpegPath(): string {
  if (cachedFFmpegPath) return cachedFFmpegPath;

  try {
    execSync("ffmpeg -version", { stdio: "ignore" });
    cachedFFmpegPath = "ffmpeg";
    return "ffmpeg";
  } catch {
    // System ffmpeg not available in PATH
  }

  if (ffmpegInstaller && ffmpegInstaller.path) {
    cachedFFmpegPath = ffmpegInstaller.path;
    return cachedFFmpegPath;
  }

  return "ffmpeg";
}

/**
 * Returns the path to the ffprobe executable.
 * First probes system PATH; if unavailable, falls back to @ffprobe-installer/ffprobe.
 */
export function getFFprobePath(): string {
  if (cachedFFprobePath) return cachedFFprobePath;

  try {
    execSync("ffprobe -version", { stdio: "ignore" });
    cachedFFprobePath = "ffprobe";
    return "ffprobe";
  } catch {
    // System ffprobe not available in PATH
  }

  if (ffprobeInstaller && ffprobeInstaller.path) {
    cachedFFprobePath = ffprobeInstaller.path;
    return cachedFFprobePath;
  }

  return "ffprobe";
}
