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
  fileSizeBytes: number
): Promise<AudioMetadata> {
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

    const { stdout } = await execFileAsync(getFFprobePath(), args);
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
  } catch (error) {
    // Graceful fallback if ffprobe fails or headers are slightly non-standard
    return {
      fileId,
      originalFileName,
      fileSizeBytes,
      durationSec: 0,
      sampleRate: 44100,
      channels: 2,
      format: "audio",
    };
  }
}
