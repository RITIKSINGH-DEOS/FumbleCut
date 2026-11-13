import fs from "fs/promises";
import { exec } from "child_process";
import { promisify } from "util";
import { DSP_DEFAULTS } from "@/lib/constants";
import { getFFmpegPath } from "./ffmpeg-binary";

const execAsync = promisify(exec);

export type PauseSensitivity = "aggressive" | "balanced" | "relaxed";

export interface SilenceDetectionOptions {
  thresholdDb?: number;
  minDurationSec?: number;
  targetGapMs?: number;
  sensitivity?: PauseSensitivity;
}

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

    const thresholdLinear = Math.pow(10, thresholdDb / 20); // -25dB to -35dB linear
    const blockSize = Math.floor(sampleRate * 0.04); // 40ms window
    const bytesPerBlock = blockSize * channels * 2;

    const rawIntervals: SilenceInterval[] = [];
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
            rawIntervals.push({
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
        rawIntervals.push({
          startSec: Math.round(currentStartSec * 1000) / 1000,
          endSec: Math.round(totalAudioSec * 1000) / 1000,
          durationSec: Math.round(durationSec * 1000) / 1000,
        });
      }
    }

    // Bridge micro-breath pauses (<= 220ms)
    const bridgedIntervals: SilenceInterval[] = [];
    for (const interval of rawIntervals) {
      if (bridgedIntervals.length === 0) {
        bridgedIntervals.push(interval);
      } else {
        const prev = bridgedIntervals[bridgedIntervals.length - 1];
        if (prev.endSec !== -1 && interval.startSec - prev.endSec <= 0.22) {
          prev.endSec = interval.endSec;
          prev.durationSec =
            prev.endSec === -1 ? -1 : Math.round((prev.endSec - prev.startSec) * 1000) / 1000;
        } else {
          bridgedIntervals.push(interval);
        }
      }
    }

    return bridgedIntervals;
  } catch {
    return [];
  }
}

/**
 * Measures the average and peak volume of an audio file using FFmpeg volumedetect.
 */
export async function measureAudioVolume(
  filePath: string
): Promise<{ meanVolumeDb: number; maxVolumeDb: number }> {
  const ffmpegBin = getFFmpegPath();
  if (!ffmpegBin) return { meanVolumeDb: -26, maxVolumeDb: -6 };
  try {
    const { stderr } = await execAsync(
      `"${ffmpegBin}" -i "${filePath}" -af "volumedetect" -f null -`,
      { maxBuffer: 10 * 1024 * 1024 }
    );
    const meanMatch = stderr.match(/mean_volume:\s*([-\d.]+)\s*dB/);
    const maxMatch = stderr.match(/max_volume:\s*([-\d.]+)\s*dB/);
    const meanVolumeDb = meanMatch ? parseFloat(meanMatch[1]) : -26;
    const maxVolumeDb = maxMatch ? parseFloat(maxMatch[1]) : -6;
    return { meanVolumeDb, maxVolumeDb };
  } catch {
    return { meanVolumeDb: -26, maxVolumeDb: -6 };
  }
}

export async function detectSilenceIntervals(
  filePath: string,
  optionsOrThreshold?: number | SilenceDetectionOptions,
  minDurationSec?: number
): Promise<SilenceInterval[]> {
  const ffmpegBin = getFFmpegPath();

  let options: SilenceDetectionOptions = {};
  if (typeof optionsOrThreshold === "object" && optionsOrThreshold !== null) {
    options = optionsOrThreshold;
  } else if (typeof optionsOrThreshold === "number") {
    options = { thresholdDb: optionsOrThreshold, minDurationSec };
  }

  const sensitivity = options.sensitivity || "balanced";
  let targetThreshold = options.thresholdDb;
  let targetMinDur = options.minDurationSec;

  // Calibrate dynamically against measured volume if no static threshold provided
  if (targetThreshold === undefined || targetThreshold === null) {
    const vol = await measureAudioVolume(filePath);
    // vol.maxVolumeDb represents vocal peak (e.g. -1 to -12 dB)
    // vol.meanVolumeDb represents average RMS (e.g. -20 to -34 dB)
    const baseLevel = Math.max(vol.maxVolumeDb - 6.0, vol.meanVolumeDb);

    if (sensitivity === "aggressive") {
      // Aggressive / Tight: cuts stubborn pauses, breaths, micro-gaps
      targetThreshold = Math.min(-20.0, Math.max(-32.0, baseLevel - 10.0));
      if (!targetMinDur) targetMinDur = 0.12;
    } else if (sensitivity === "relaxed") {
      // Relaxed: preserves natural speaking breath rhythm
      targetThreshold = Math.min(-28.0, Math.max(-42.0, baseLevel - 17.0));
      if (!targetMinDur) targetMinDur = 0.25;
    } else {
      // Balanced (default): optimal for YouTube creator voiceovers
      targetThreshold = Math.min(-24.0, Math.max(-36.0, baseLevel - 13.0));
      if (!targetMinDur) targetMinDur = 0.16;
    }
  }

  // If targetGapMs provided, scale targetMinDur dynamically so pauses exceeding the gap are caught
  if (options.targetGapMs && options.targetGapMs > 0) {
    const gapDerivedMinDur = (options.targetGapMs * 0.70) / 1000;
    targetMinDur = Math.max(0.10, Math.min(targetMinDur || 0.20, gapDerivedMinDur));
  }

  targetMinDur = targetMinDur || 0.16;

  // If no native FFmpeg is present (Vercel serverless), use fast in-memory PCM silence detector
  if (!ffmpegBin) {
    return detectSilencesPureJS(filePath, targetThreshold, targetMinDur);
  }

  try {
    // Speech-band pre-filter for silence detection:
    // highpass=f=120: strips AC hum, fan drone, and mic desk vibration (<120Hz)
    // lowpass=f=3500: strips mic preamp hiss (>3.5kHz)
    // afftdn=nr=15:nf=-35:tn=1: eliminates background noise floor so pauses are crisp
    const filterChain = `highpass=f=120,lowpass=f=3500,afftdn=nr=15:nf=-35:tn=1,silencedetect=noise=${targetThreshold}dB:d=${targetMinDur}`;
    const cmd = `"${ffmpegBin}" -i "${filePath}" -af "${filterChain}" -f null -`;
    const { stderr } = await execAsync(cmd, { maxBuffer: 15 * 1024 * 1024 });

    const rawIntervals: SilenceInterval[] = [];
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

          rawIntervals.push({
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
      rawIntervals.push({
        startSec: Math.round(currentStart * 1000) / 1000,
        endSec: -1,
        durationSec: -1,
      });
    }

    // Bridge micro-breath pauses:
    // If two silences are separated by a micro-interval (breaths, lip smacks),
    // merge them into one continuous silence interval so the breath is completely swallowed into the cut!
    const bridgeLimitSec = sensitivity === "aggressive" ? 0.30 : sensitivity === "relaxed" ? 0.18 : 0.24;
    const bridgedIntervals: SilenceInterval[] = [];
    for (const interval of rawIntervals) {
      if (bridgedIntervals.length === 0) {
        bridgedIntervals.push(interval);
      } else {
        const prev = bridgedIntervals[bridgedIntervals.length - 1];
        if (prev.endSec !== -1 && interval.startSec - prev.endSec <= bridgeLimitSec) {
          prev.endSec = interval.endSec;
          prev.durationSec =
            prev.endSec === -1 ? -1 : Math.round((prev.endSec - prev.startSec) * 1000) / 1000;
        } else {
          bridgedIntervals.push(interval);
        }
      }
    }

    return bridgedIntervals;
  } catch (error: any) {
    if (error?.stderr && error.stderr.includes("silencedetect")) {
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
  minSpeechDurationSec: number = 0.10 // 100ms preserves short words like 'Ha', 'No', 'To'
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
      // Discard micro-intervals (<100ms) to purge isolated tongue clicks, lip smacks & breath pops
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
  totalDurationSec: number,
  optionsOrGapMs?: number | SilenceDetectionOptions,
  thresholdDb?: number
): Promise<SilenceDetectionResult> {
  let options: SilenceDetectionOptions = {};
  if (typeof optionsOrGapMs === "object" && optionsOrGapMs !== null) {
    options = optionsOrGapMs;
  } else if (typeof optionsOrGapMs === "number") {
    options = { targetGapMs: optionsOrGapMs, thresholdDb };
  }

  const silenceIntervals = await detectSilenceIntervals(filePath, options);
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
