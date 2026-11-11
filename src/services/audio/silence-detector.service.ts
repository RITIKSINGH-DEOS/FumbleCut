import fs from "fs/promises";
import { exec } from "child_process";
import { promisify } from "util";
import { DSP_DEFAULTS } from "@/lib/constants";
import { getFFmpegPath } from "./ffmpeg-binary";

const execAsync = promisify(exec);

export interface SilenceInterval {
  startSec: number;
  endSec: number;
  durationSec: number;
}

export interface SpeechSegment {
  segmentIndex: number;
  startTimeSec: number;
  endTimeSec: number;
  durationSec: number;
}

export interface SilenceDetectionResult {
  speechSegments: SpeechSegment[];
  silenceIntervals: SilenceInterval[];
  totalAudioDurationSec: number;
  totalSpeechDurationSec: number;
  totalDeadAirRemovedSec: number;
}

/**
 * Pure JavaScript PCM silence detector for WAV files.
 * Runs in-memory with zero external binaries, perfect for serverless (Vercel).
 */
async function detectSilencesPureJS(
  filePath: string,
  thresholdDb: number,
  minDurationSec: number
): Promise<SilenceInterval[]> {
  try {
    const buffer = await fs.readFile(filePath);
    if (buffer.length < 44 || buffer.toString("ascii", 0, 4) !== "RIFF") return [];

    const channels = buffer.readUInt16LE(22) || 1;
    const sampleRate = buffer.readUInt32LE(24) || 32000;
    const bitsPerSample = buffer.readUInt16LE(34) || 16;
    if (bitsPerSample !== 16) return [];

    const thresholdLinear = Math.pow(10, thresholdDb / 20); // -40dB => ~0.01
    const blockSize = Math.floor(sampleRate * 0.05); // 50ms window
    const bytesPerBlock = blockSize * channels * 2;

    const intervals: SilenceInterval[] = [];
    let currentStartSec: number | null = null;
    let offset = 44;

    while (offset + bytesPerBlock <= buffer.length) {
      let sumSquares = 0;
      let count = 0;

      for (let i = 0; i < blockSize; i++) {
        const sample = buffer.readInt16LE(offset + i * channels * 2) / 32768.0;
        sumSquares += sample * sample;
        count++;
      }

      const rms = Math.sqrt(sumSquares / Math.max(1, count));
      const currentTimeSec = (offset - 44) / (sampleRate * channels * 2);

      if (rms < thresholdLinear) {
        if (currentStartSec === null) {
          currentStartSec = currentTimeSec;
        }
      } else {
        if (currentStartSec !== null) {
          const durationSec = currentTimeSec - currentStartSec;
          if (durationSec >= minDurationSec) {
            intervals.push({
              startSec: Math.round(currentStartSec * 1000) / 1000,
              endSec: Math.round(currentTimeSec * 1000) / 1000,
              durationSec: Math.round(durationSec * 1000) / 1000,
            });
          }
          currentStartSec = null;
        }
      }

      offset += bytesPerBlock;
    }

    if (currentStartSec !== null) {
      const totalAudioSec = (buffer.length - 44) / (sampleRate * channels * 2);
      const durationSec = totalAudioSec - currentStartSec;
      if (durationSec >= minDurationSec) {
        intervals.push({
          startSec: Math.round(currentStartSec * 1000) / 1000,
          endSec: Math.round(totalAudioSec * 1000) / 1000,
          durationSec: Math.round(durationSec * 1000) / 1000,
        });
      }
    }

    return intervals;
  } catch {
    return [];
  }
}

export async function detectSilenceIntervals(
  filePath: string,
  thresholdDb: number = DSP_DEFAULTS.SILENCE_THRESHOLD_DB,
  minDurationSec: number = DSP_DEFAULTS.MIN_SILENCE_DURATION_SEC
): Promise<SilenceInterval[]> {
  const ffmpegBin = getFFmpegPath();

  // If no native FFmpeg is present (Vercel serverless), use fast in-memory PCM silence detector
  if (!ffmpegBin) {
    return detectSilencesPureJS(filePath, thresholdDb, minDurationSec);
  }

  try {
    const cmd = `"${ffmpegBin}" -i "${filePath}" -af silencedetect=noise=${thresholdDb}dB:d=${minDurationSec} -f null -`;
    const { stderr } = await execAsync(cmd, { maxBuffer: 10 * 1024 * 1024 });

    const intervals: SilenceInterval[] = [];
    const lines = stderr.split("\n");

    let currentStart: number | null = null;

    for (const line of lines) {
      if (line.includes("silence_start:")) {
        const match = line.match(/silence_start:\s*([0-9.]+)/);
        if (match && match[1]) {
          currentStart = parseFloat(match[1]);
        }
      } else if (line.includes("silence_end:")) {
        const endMatch = line.match(/silence_end:\s*([0-9.]+)/);
        const durMatch = line.match(/silence_duration:\s*([0-9.]+)/);

        if (endMatch && endMatch[1]) {
          const endSec = parseFloat(endMatch[1]);
          const durationSec = durMatch && durMatch[1]
            ? parseFloat(durMatch[1])
            : currentStart !== null
            ? endSec - currentStart
            : 0;

          const startSec = currentStart !== null ? currentStart : Math.max(0, endSec - durationSec);

          intervals.push({
            startSec: Math.round(startSec * 1000) / 1000,
            endSec: Math.round(endSec * 1000) / 1000,
            durationSec: Math.round(durationSec * 1000) / 1000,
          });

          currentStart = null;
        }
      }
    }

    // In case silence continues until EOF without an explicit silence_end
    if (currentStart !== null) {
      intervals.push({
        startSec: Math.round(currentStart * 1000) / 1000,
        endSec: -1,
        durationSec: -1,
      });
    }

    return intervals;
  } catch (error: any) {
    // If ffmpeg exits with code 0 on null sink, or if any parsing occurs
    if (error?.stderr && error.stderr.includes("silencedetect")) {
      // Sometimes ffmpeg writes to stderr on non-fatal warnings
      return [];
    }
    return [];
  }
}

export function computeSpeechSegments(
  silences: SilenceInterval[],
  totalDurationSec: number,
  prePadSec: number = DSP_DEFAULTS.PRE_PAD_SEC,
  postPadSec: number = DSP_DEFAULTS.POST_PAD_SEC,
  minSpeechDurationSec: number = DSP_DEFAULTS.MIN_SPEECH_DURATION_SEC
): SpeechSegment[] {
  if (totalDurationSec <= 0) return [];

  // Fix unclosed terminal silence if present
  const resolvedSilences = silences.map((s) => {
    if (s.endSec === -1) {
      return {
        ...s,
        endSec: totalDurationSec,
        durationSec: Math.max(0, totalDurationSec - s.startSec),
      };
    }
    return s;
  });

  const rawSegments: { start: number; end: number }[] = [];
  let currentHead = 0.0;

  for (const silence of resolvedSilences) {
    if (silence.startSec > currentHead) {
      const speechStart = currentHead;
      const speechEnd = silence.startSec;
      // Discard micro-intervals (<350ms) to purge isolated tongue clicks, lip smacks & breath pops
      if (speechEnd - speechStart >= minSpeechDurationSec) {
        rawSegments.push({ start: speechStart, end: speechEnd });
      }
    }
    currentHead = Math.max(currentHead, silence.endSec);
  }

  // Final trailing segment after last silence (discard trailing mic bump / mouth noise)
  if (currentHead < totalDurationSec && totalDurationSec - currentHead >= minSpeechDurationSec) {
    rawSegments.push({ start: currentHead, end: totalDurationSec });
  }

  // If no silence intervals were found, treat entire audio as one speech segment
  if (rawSegments.length === 0) {
    rawSegments.push({ start: 0, end: totalDurationSec });
  }

  // Apply Psychoacoustic Respiration Guard (Pre-pad & Post-pad)
  const paddedSegments = rawSegments.map((seg) => ({
    start: Math.max(0, seg.start - prePadSec),
    end: Math.min(totalDurationSec, seg.end + postPadSec),
  }));

  // Merge any segments that overlap due to padding expansion
  const merged: { start: number; end: number }[] = [];

  for (const seg of paddedSegments) {
    if (merged.length === 0) {
      merged.push(seg);
    } else {
      const prev = merged[merged.length - 1];
      if (seg.start <= prev.end + 0.02) {
        prev.end = Math.max(prev.end, seg.end);
      } else {
        merged.push(seg);
      }
    }
  }

  return merged.map((m, index) => {
    const duration = Math.round((m.end - m.start) * 1000) / 1000;
    return {
      segmentIndex: index + 1,
      startTimeSec: Math.round(m.start * 1000) / 1000,
      endTimeSec: Math.round(m.end * 1000) / 1000,
      durationSec: duration,
    };
  });
}

export async function analyzeAudioSilences(
  filePath: string,
  totalDurationSec: number
): Promise<SilenceDetectionResult> {
  const silenceIntervals = await detectSilenceIntervals(filePath);
  const speechSegments = computeSpeechSegments(silenceIntervals, totalDurationSec);

  const totalSpeechDuration = speechSegments.reduce((acc, s) => acc + s.durationSec, 0);
  const totalDeadAir = Math.max(0, totalDurationSec - totalSpeechDuration);

  return {
    speechSegments,
    silenceIntervals,
    totalAudioDurationSec: Math.round(totalDurationSec * 1000) / 1000,
    totalSpeechDurationSec: Math.round(totalSpeechDuration * 1000) / 1000,
    totalDeadAirRemovedSec: Math.round(totalDeadAir * 1000) / 1000,
  };
}
