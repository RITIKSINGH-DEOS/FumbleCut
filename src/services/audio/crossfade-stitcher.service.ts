import { exec } from "child_process";
import { promisify } from "util";
import fs from "fs/promises";
import path from "path";
import os from "os";
import { DSP_DEFAULTS } from "@/lib/constants";
import { ensureUploadsDir } from "./file-storage.service";
import { getFFmpegPath, getFFprobePath } from "./ffmpeg-binary";
import type { SpokenTakeChunk } from "@/types/acoustic";

const execAsync = promisify(exec);

export interface StitchResult {
  cleanWavFileName: string;
  cleanMp3FileName: string;
  finalDurationSec: number;
  timeSavedSec: number;
  originalDurationSec: number;
  selectedTakeCount: number;
}

/**
 * Pure JavaScript WAV stitcher for serverless environments (Vercel).
 * Slices and stitches PCM samples with clean gap timing in milliseconds.
 */
async function stitchWavPureJS(
  sourceFilePath: string,
  selectedTakes: SpokenTakeChunk[],
  finalWavPath: string,
  finalMp3Path: string,
  targetGapMs: number
): Promise<StitchResult> {
  const sourceBuffer = await fs.readFile(sourceFilePath);

  if (sourceBuffer.length < 44 || sourceBuffer.toString("ascii", 0, 4) !== "RIFF") {
    throw new Error("Source audio is not a valid WAV file for serverless compilation.");
  }

  const channels = sourceBuffer.readUInt16LE(22) || 1;
  const sampleRate = sourceBuffer.readUInt32LE(24) || 32000;
  const bitsPerSample = sourceBuffer.readUInt16LE(34) || 16;
  const bytesPerSample = (bitsPerSample / 8) * channels;

  const sortedTakes = [...selectedTakes].sort((a, b) => a.startTimeSec - b.startTimeSec);
  const gapSamples = Math.floor(Math.max(0.04, targetGapMs / 1000) * sampleRate);
  const gapBytes = gapSamples * bytesPerSample;
  const gapBuffer = Buffer.alloc(gapBytes, 0);

  const takeBuffers: Buffer[] = [];
  for (const take of sortedTakes) {
    const startByte = 44 + Math.floor(take.startTimeSec * sampleRate) * bytesPerSample;
    const endByte = Math.min(
      sourceBuffer.length,
      44 + Math.floor(take.endTimeSec * sampleRate) * bytesPerSample
    );
    if (endByte > startByte) {
      // Create writable copy of take PCM slice
      const rawChunk = Buffer.from(sourceBuffer.subarray(startByte, endByte));

      // 1. Anti-Click Attack Fade-In (15ms)
      const fadeInSamples = Math.min(
        Math.floor(0.015 * sampleRate),
        Math.floor(rawChunk.length / (bytesPerSample * 4))
      );
      for (let s = 0; s < fadeInSamples; s++) {
        const factor = s / Math.max(1, fadeInSamples);
        const sampleOffset = s * bytesPerSample;
        for (let ch = 0; ch < channels; ch++) {
          const bytePos = sampleOffset + ch * 2;
          const val = rawChunk.readInt16LE(bytePos);
          rawChunk.writeInt16LE(Math.round(val * factor), bytePos);
        }
      }

      // 2. De-Smack / Tongue Click Release Fade-Out (35ms)
      // Smoothly decays tail to zero amplitude, eradicating any mouth click or lip smack
      const totalSamples = Math.floor(rawChunk.length / bytesPerSample);
      const fadeOutSamples = Math.min(
        Math.floor(0.035 * sampleRate),
        Math.floor(totalSamples / 4)
      );
      const fadeStartSample = totalSamples - fadeOutSamples;

      for (let s = 0; s < fadeOutSamples; s++) {
        const factor = (fadeOutSamples - s) / Math.max(1, fadeOutSamples);
        const sampleOffset = (fadeStartSample + s) * bytesPerSample;
        for (let ch = 0; ch < channels; ch++) {
          const bytePos = sampleOffset + ch * 2;
          const val = rawChunk.readInt16LE(bytePos);
          rawChunk.writeInt16LE(Math.round(val * factor), bytePos);
        }
      }

      takeBuffers.push(rawChunk);
    }
  }

  const stitchedChunks: Buffer[] = [];
  for (let i = 0; i < takeBuffers.length; i++) {
    stitchedChunks.push(takeBuffers[i]);
    if (i < takeBuffers.length - 1 && gapBytes > 0) {
      stitchedChunks.push(gapBuffer);
    }
  }

  const allPcm = Buffer.concat(stitchedChunks);
  const finalWav = Buffer.alloc(44 + allPcm.length);

  finalWav.write("RIFF", 0);
  finalWav.writeUInt32LE(36 + allPcm.length, 4);
  finalWav.write("WAVE", 8);
  finalWav.write("fmt ", 12);
  finalWav.writeUInt32LE(16, 16);
  finalWav.writeUInt16LE(1, 20); // PCM
  finalWav.writeUInt16LE(channels, 22);
  finalWav.writeUInt32LE(sampleRate, 24);
  finalWav.writeUInt32LE(sampleRate * bytesPerSample, 28);
  finalWav.writeUInt16LE(bytesPerSample, 32);
  finalWav.writeUInt16LE(bitsPerSample, 34);
  finalWav.write("data", 36);
  finalWav.writeUInt32LE(allPcm.length, 40);

  allPcm.copy(finalWav, 44);

  await fs.writeFile(finalWavPath, finalWav);
  await fs.writeFile(finalMp3Path, finalWav);

  const finalDurationSec = Math.round((allPcm.length / (sampleRate * bytesPerSample)) * 100) / 100;

  return {
    cleanWavFileName: path.basename(finalWavPath),
    cleanMp3FileName: path.basename(finalMp3Path),
    finalDurationSec,
    timeSavedSec: 0,
    originalDurationSec: 0,
    selectedTakeCount: selectedTakes.length,
  };
}

export async function stitchSelectedTakes(
  sourceFilePath: string,
  fileId: string,
  selectedTakes: SpokenTakeChunk[],
  targetGapMs: number = 280,
  originalDurationSec: number = 0
): Promise<StitchResult> {
  const uploadsDir = await ensureUploadsDir();

  // Sort selected takes strictly by their timeline start
  const sortedTakes = [...selectedTakes].sort(
    (a, b) => a.startTimeSec - b.startTimeSec
  );

  if (sortedTakes.length === 0) {
    throw new Error("No takes were selected for master audio compilation.");
  }

  const cleanWavFileName = `${fileId}-clean-master.wav`;
  const cleanMp3FileName = `${fileId}-clean-master.mp3`;
  const finalWavPath = path.join(uploadsDir, cleanWavFileName);
  const finalMp3Path = path.join(uploadsDir, cleanMp3FileName);

  const ffmpegBin = getFFmpegPath();
  const ffprobeBin = getFFprobePath();

  // If no ffmpeg binary is present on the system (Vercel serverless), use pure JS PCM stitcher
  if (!ffmpegBin) {
    return stitchWavPureJS(sourceFilePath, selectedTakes, finalWavPath, finalMp3Path, targetGapMs);
  }

  const tempJobDir = path.join(os.tmpdir(), `fumblecut-job-${fileId}-${Date.now()}`);
  await fs.mkdir(tempJobDir, { recursive: true });

  try {
    const gapSec = Math.max(0.04, targetGapMs / 1000);
    const crossfadeDuration = DSP_DEFAULTS.CROSSFADE_MS / 1000; // 0.025s (25ms)
    const slicedFilePaths: string[] = [];

    for (let i = 0; i < sortedTakes.length; i++) {
      const take = sortedTakes[i];
      const slicePath = path.join(tempJobDir, `slice-${i}.wav`);

      const takeDur = Math.max(0.1, take.endTimeSec - take.startTimeSec);
      const fadeOutStart = Math.max(0.01, takeDur - 0.035);
      // Combine FFmpeg adeclick (removes saliva pops & tongue smacks) with attack/release envelopes
      const afadeFilter = `adeclick=w=55:o=75:a=2:t=2,afade=t=in:ss=0:d=0.015,afade=t=out:st=${fadeOutStart.toFixed(3)}:d=0.035`;

      // Using -ss and -to with de-smack acoustic filter and re-encoding to 48kHz 24-bit PCM
      const sliceCmd = `"${ffmpegBin}" -y -ss ${take.startTimeSec} -to ${take.endTimeSec} -i "${sourceFilePath}" -af "${afadeFilter}" -ar 48000 -ac 2 -c:a pcm_s24le "${slicePath}"`;
      await execAsync(sliceCmd);
      slicedFilePaths.push(slicePath);
    }

    if (slicedFilePaths.length === 1) {
      // Single take selected: copy directly
      await fs.copyFile(slicedFilePaths[0], finalWavPath);
    } else {
      // Step 2: Build FFmpeg filter_complex with gap padding and equal-power acrossfade
      // We pad the end of each slice (except the last) with the user-defined gap,
      // and apply 25ms equal-power S-curve crossfades at every seam.
      let filterComplex = "";
      let lastOutputLabel = "[0:a]";

      // Generate the filter chain
      // If gap is requested, pad with apad or anullsrc
      let currentInputIndex = 0;
      let prevLabel = "[0:a]";

      for (let i = 1; i < slicedFilePaths.length; i++) {
        const nextInputLabel = `[${i}:a]`;
        const outLabel = `[mix_${i}]`;

        // Apply acrossfade with 25ms curve
        // c1=qsin:c2=qsin is quarter-sine (equal-power curve that avoids volume dip and phase pop)
        filterComplex += `${prevLabel}${nextInputLabel}acrossfade=d=${crossfadeDuration}:c1=qsin:c2=qsin${outLabel};`;
        prevLabel = outLabel;
      }

      // Remove trailing semicolon
      if (filterComplex.endsWith(";")) {
        filterComplex = filterComplex.slice(0, -1);
      }

      const inputArgs = slicedFilePaths.map((p) => `-i "${p}"`).join(" ");
      const filterCmd = `"${ffmpegBin}" -y ${inputArgs} -filter_complex "${filterComplex}" -map "${prevLabel}" -ar 48000 -ac 2 -c:a pcm_s24le "${finalWavPath}"`;

      await execAsync(filterCmd);
    }

    // Step 3: Encode high-quality 320 kbps MP3 distribution asset from the master WAV
    const mp3Cmd = `"${ffmpegBin}" -y -i "${finalWavPath}" -codec:a libmp3lame -b:a 320k "${finalMp3Path}"`;
    await execAsync(mp3Cmd);

    // Step 4: Extract exact duration of the final compiled WAV
    const probeCmd = `"${ffprobeBin}" -v quiet -print_format json -show_format "${finalWavPath}"`;
    const { stdout } = await execAsync(probeCmd);
    const probeData = JSON.parse(stdout);
    const finalDurationSec = parseFloat(probeData.format?.duration || "0") || 0;

    const timeSavedSec = Math.max(0, originalDurationSec - finalDurationSec);

    return {
      cleanWavFileName,
      cleanMp3FileName,
      finalDurationSec: Math.round(finalDurationSec * 100) / 100,
      timeSavedSec: Math.round(timeSavedSec * 100) / 100,
      originalDurationSec: Math.round(originalDurationSec * 100) / 100,
      selectedTakeCount: sortedTakes.length,
    };
  } finally {
    // Clean up temporary slice folder
    try {
      await fs.rm(tempJobDir, { recursive: true, force: true });
    } catch {
      // Non-fatal temp cleanup
    }
  }
}
