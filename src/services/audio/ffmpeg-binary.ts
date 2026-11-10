/**
 * Safe Audio Binary Resolver
 * Probes system PATH for ffmpeg/ffprobe without crashing serverless environments.
 * Returns null if no binary is present so services can cleanly use pure JS DSP fallbacks.
 */

let cachedFFmpegPath: string | null = null;
let cachedFFprobePath: string | null = null;

export function getFFmpegPath(): string | null {
  if (cachedFFmpegPath) return cachedFFmpegPath;

  // 1. First probe if system ffmpeg is available in PATH
  try {
    const { execSync } = require("child_process");
    execSync("ffmpeg -version", { stdio: "ignore" });
    cachedFFmpegPath = "ffmpeg";
    return "ffmpeg";
  } catch {
    // System ffmpeg not available in PATH
  }

  // 2. Safe optional require (will not throw at module load)
  try {
    const installer = require("@ffmpeg-installer/ffmpeg");
    if (installer && installer.path) {
      const fs = require("fs");
      if (fs.existsSync(installer.path)) {
        cachedFFmpegPath = installer.path;
        return cachedFFmpegPath;
      }
    }
  } catch {
    // Installer unavailable or unsupported platform
  }

  return null;
}

export function getFFprobePath(): string | null {
  if (cachedFFprobePath) return cachedFFprobePath;

  try {
    const { execSync } = require("child_process");
    execSync("ffprobe -version", { stdio: "ignore" });
    cachedFFprobePath = "ffprobe";
    return "ffprobe";
  } catch {
    // System ffprobe not available in PATH
  }

  try {
    const installer = require("@ffprobe-installer/ffprobe");
    if (installer && installer.path) {
      const fs = require("fs");
      if (fs.existsSync(installer.path)) {
        cachedFFprobePath = installer.path;
        return cachedFFprobePath;
      }
    }
  } catch {
    // Installer unavailable or unsupported platform
  }

  return null;
}
