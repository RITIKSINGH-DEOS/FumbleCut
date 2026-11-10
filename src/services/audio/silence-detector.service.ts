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

export async function detectSilenceIntervals(
  filePath: string,
  thresholdDb: number = DSP_DEFAULTS.SILENCE_THRESHOLD_DB,
  minDurationSec: number = DSP_DEFAULTS.MIN_SILENCE_DURATION_SEC
): Promise<SilenceInterval[]> {
  try {
    const ffmpegBin = getFFmpegPath();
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
  postPadSec: number = DSP_DEFAULTS.POST_PAD_SEC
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
      if (speechEnd - speechStart >= 0.1) {
        rawSegments.push({ start: speechStart, end: speechEnd });
      }
    }
    currentHead = Math.max(currentHead, silence.endSec);
  }

  // Final trailing segment after last silence
  if (currentHead < totalDurationSec && totalDurationSec - currentHead >= 0.1) {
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
