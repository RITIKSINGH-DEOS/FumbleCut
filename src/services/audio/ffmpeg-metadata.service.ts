import fs from "fs/promises";
import { execFile } from "child_process";
import { promisify } from "util";
import type { AudioMetadata } from "@/types/acoustic";
import { getFFprobePath } from "./ffmpeg-binary";

const execFileAsync = promisify(execFile);

interface FFprobeStream {
  codec_type?: string;
  codec_name?: string;
  sample_rate?: string;
  channels?: number;
  duration?: string;
}

interface FFprobeFormat {
  format_name?: string;
  duration?: string;
  size?: string;
  bit_rate?: string;
}

interface FFprobeOutput {
  streams?: FFprobeStream[];
  format?: FFprobeFormat;
}

export async function extractAudioMetadata(
  filePath: string,
  fileId: string,
  originalFileName: string,
  fileSizeBytes: number,
  durationOverride?: number
): Promise<AudioMetadata> {
  if (durationOverride && durationOverride > 0) {
    return {
      fileId,
      originalFileName,
      fileSizeBytes,
      durationSec: Math.round(durationOverride * 100) / 100,
      sampleRate: 16000,
      channels: 1,
      format: filePath.endsWith(".mp3") ? "mp3" : "wav",
    };
  }

  // Method 1: Fast Pure JS WAV Header Parser (Zero External Binaries Required)
  try {
    const handle = await fs.open(filePath, "r");
    const headerBuffer = Buffer.alloc(44);
    await handle.read(headerBuffer, 0, 44, 0);
    await handle.close();

    if (
      headerBuffer.toString("ascii", 0, 4) === "RIFF" &&
      headerBuffer.toString("ascii", 8, 12) === "WAVE"
    ) {
      const channels = headerBuffer.readUInt16LE(22) || 1;
      const sampleRate = headerBuffer.readUInt32LE(24) || 44100;
      const byteRate = headerBuffer.readUInt32LE(28) || sampleRate * channels * 2;
      const dataSize = Math.max(0, fileSizeBytes - 44);
      const durationSec = byteRate > 0 ? Math.round((dataSize / byteRate) * 100) / 100 : 0;

      return {
        fileId,
        originalFileName,
        fileSizeBytes,
        durationSec,
        sampleRate,
        channels,
        format: "wav",
      };
    }
  } catch {
    // Proceed to next probe method
  }

  // Method 2: Probe via FFprobe if binary is present
  const ffprobeBin = getFFprobePath();
  if (ffprobeBin) {
    try {
      const args = [
        "-v",
        "quiet",
        "-print_format",
        "json",
        "-show_format",
        "-show_streams",
        filePath,
      ];

      const { stdout } = await execFileAsync(ffprobeBin, args);
      const data: FFprobeOutput = JSON.parse(stdout);

      const audioStream = data.streams?.find((s) => s.codec_type === "audio");
      const duration =
        parseFloat(audioStream?.duration || data.format?.duration || "0") || 0;
      const sampleRate = parseInt(audioStream?.sample_rate || "44100", 10);
      const channels = audioStream?.channels || 2;
      const format = audioStream?.codec_name || data.format?.format_name || "audio";

      return {
        fileId,
        originalFileName,
        fileSizeBytes,
        durationSec: Math.round(duration * 100) / 100,
        sampleRate,
        channels,
        format,
      };
    } catch {
      // Graceful fallback
    }
  }

  // Fallback estimation
  const estimatedSec = Math.round((fileSizeBytes / (192 * 1024 / 8)) * 10) / 10;
  return {
    fileId,
    originalFileName,
    fileSizeBytes,
    durationSec: estimatedSec || 15,
    sampleRate: 44100,
    channels: 2,
    format: "audio",
  };
}
