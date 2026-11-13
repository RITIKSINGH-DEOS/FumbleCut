import { Mp3Encoder } from "@breezystack/lamejs";
import type { SpokenTakeChunk } from "@/types/acoustic";

export interface ClientStitchResult {
  cleanWavUrl: string;
  cleanMp3Url: string;
  finalDurationSec: number;
  timeSavedSec: number;
  originalDurationSec: number;
  selectedTakeCount: number;
}

function writeString(view: DataView, offset: number, string: string): void {
  for (let i = 0; i < string.length; i++) {
    view.setUint8(offset + i, string.charCodeAt(i));
  }
}

/**
 * Encodes an AudioBuffer into an uncompressed 16-bit PCM WAV Blob.
 */
export function audioBufferToWavBlob(buffer: AudioBuffer): Blob {
  const numChannels = buffer.numberOfChannels;
  const sampleRate = buffer.sampleRate;
  const format = 1; // PCM
  const bitDepth = 16;
  const bytesPerSample = bitDepth / 8;
  const blockAlign = numChannels * bytesPerSample;
  const length = buffer.length;
  const dataSize = length * blockAlign;
  const headerSize = 44;
  const totalSize = headerSize + dataSize;

  const arrayBuffer = new ArrayBuffer(totalSize);
  const view = new DataView(arrayBuffer);

  // RIFF chunk descriptor
  writeString(view, 0, "RIFF");
  view.setUint32(4, 36 + dataSize, true);
  writeString(view, 8, "WAVE");

  // "fmt " sub-chunk
  writeString(view, 12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, format, true);
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * blockAlign, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, bitDepth, true);

  // "data" sub-chunk
  writeString(view, 36, "data");
  view.setUint32(40, dataSize, true);

  // Write interleaved PCM samples with soft clipping limit
  const channels: Float32Array[] = [];
  for (let c = 0; c < numChannels; c++) {
    channels.push(buffer.getChannelData(c));
  }

  let offset = 44;
  for (let i = 0; i < length; i++) {
    for (let c = 0; c < numChannels; c++) {
      const sample = Math.max(-1, Math.min(1, channels[c][i]));
      view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
      offset += 2;
    }
  }

  return new Blob([view], { type: "audio/wav" });
}

/**
 * Encodes an AudioBuffer into a high-quality 320 kbps MP3 Blob using lamejs.
 */
export function audioBufferToMp3Blob(buffer: AudioBuffer, bitrateKbps: number = 320): Blob {
  const numChannels = buffer.numberOfChannels;
  const sampleRate = buffer.sampleRate;
  const encoder = new Mp3Encoder(numChannels, sampleRate, bitrateKbps);

  const mp3Data: Uint8Array[] = [];
  const length = buffer.length;

  if (numChannels === 1) {
    const channel0 = buffer.getChannelData(0);
    const pcm16 = new Int16Array(length);
    for (let i = 0; i < length; i++) {
      const s = Math.max(-1, Math.min(1, channel0[i]));
      pcm16[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
    }
    const blockSize = 1152;
    for (let i = 0; i < length; i += blockSize) {
      const chunk = pcm16.subarray(i, i + blockSize);
      const mp3buf = encoder.encodeBuffer(chunk);
      if (mp3buf.length > 0) mp3Data.push(mp3buf);
    }
  } else {
    const left = buffer.getChannelData(0);
    const right = buffer.getChannelData(1);
    const left16 = new Int16Array(length);
    const right16 = new Int16Array(length);
    for (let i = 0; i < length; i++) {
      const sl = Math.max(-1, Math.min(1, left[i]));
      const sr = Math.max(-1, Math.min(1, right[i]));
      left16[i] = sl < 0 ? sl * 0x8000 : sl * 0x7fff;
      right16[i] = sr < 0 ? sr * 0x8000 : sr * 0x7fff;
    }
    const blockSize = 1152;
    for (let i = 0; i < length; i += blockSize) {
      const leftChunk = left16.subarray(i, i + blockSize);
      const rightChunk = right16.subarray(i, i + blockSize);
      const mp3buf = encoder.encodeBuffer(leftChunk, rightChunk);
      if (mp3buf.length > 0) mp3Data.push(mp3buf);
    }
  }

  const end = encoder.flush();
  if (end.length > 0) mp3Data.push(end);

  return new Blob(mp3Data as BlobPart[], { type: "audio/mp3" });
}

/**
 * Client-Side Lossless Master Audio Stitcher
 *
 * Uses the Web Audio API OfflineAudioContext to stitch the selected takes from
 * the user's ORIGINAL full-quality file with sub-millisecond sample accuracy.
 *
 * 1. 15ms anti-click attack fade-in
 * 2. 35ms de-smack release fade-out
 * 3. Exact user cadence gap pacing (Shorts / YouTube / Podcast)
 * 4. Exports pristine lossless WAV and 320kbps MP3 directly from browser memory
 */
export async function stitchAudioInBrowser(
  originalFile: File,
  selectedTakes: SpokenTakeChunk[],
  targetGapMs: number = 280
): Promise<ClientStitchResult> {
  const AudioContextClass =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;

  if (!AudioContextClass) {
    throw new Error("Web Audio API is not supported in this browser.");
  }

  const audioCtx = new AudioContextClass();
  const fileArrayBuffer = await originalFile.arrayBuffer();
  const sourceAudioBuffer = await audioCtx.decodeAudioData(fileArrayBuffer);

  const originalDurationSec = sourceAudioBuffer.duration;
  const sampleRate = sourceAudioBuffer.sampleRate;
  const numChannels = sourceAudioBuffer.numberOfChannels;

  const sortedTakes = [...selectedTakes].sort((a, b) => a.startTimeSec - b.startTimeSec);
  if (sortedTakes.length === 0) {
    throw new Error("No takes were selected for master audio compilation.");
  }

  const gapSec = Math.max(0.04, targetGapMs / 1000);

  // Compute total duration of the stitched timeline
  let totalStitchedDurationSec = 0;
  for (let i = 0; i < sortedTakes.length; i++) {
    const takeDur = sortedTakes[i].endTimeSec - sortedTakes[i].startTimeSec;
    totalStitchedDurationSec += Math.max(0.05, takeDur);
    if (i < sortedTakes.length - 1) {
      totalStitchedDurationSec += gapSec;
    }
  }

  const totalLengthSamples = Math.ceil(totalStitchedDurationSec * sampleRate);
  const offlineCtx = new OfflineAudioContext(numChannels, totalLengthSamples, sampleRate);

  let timelineCursorSec = 0;

  for (let i = 0; i < sortedTakes.length; i++) {
    const take = sortedTakes[i];
    const safeStart = Math.max(0, Math.min(originalDurationSec - 0.02, take.startTimeSec));
    const takeDuration = Math.max(0.04, Math.min(originalDurationSec - safeStart, take.endTimeSec - take.startTimeSec));

    // Audio Buffer Source Node for this segment
    const sourceNode = offlineCtx.createBufferSource();
    sourceNode.buffer = sourceAudioBuffer;

    // Gain node for smooth anti-click attack and de-smack release fades
    const gainNode = offlineCtx.createGain();

    const fadeInDur = 0.015; // 15ms linear attack fade-in
    const fadeOutDur = 0.035; // 35ms linear de-smack release fade-out
    const takeEndOnTimeline = timelineCursorSec + takeDuration;

    // 1. Attack Fade-in
    gainNode.gain.setValueAtTime(0.0001, timelineCursorSec);
    gainNode.gain.linearRampToValueAtTime(1.0, timelineCursorSec + fadeInDur);

    // 2. De-Smack Release Fade-out
    const fadeOutStart = Math.max(timelineCursorSec + fadeInDur, takeEndOnTimeline - fadeOutDur);
    gainNode.gain.setValueAtTime(1.0, fadeOutStart);
    gainNode.gain.linearRampToValueAtTime(0.0001, takeEndOnTimeline);

    sourceNode.connect(gainNode);
    gainNode.connect(offlineCtx.destination);

    // Schedule playback at exact timeline offset
    sourceNode.start(timelineCursorSec, safeStart, takeDuration);

    timelineCursorSec += takeDuration + (i < sortedTakes.length - 1 ? gapSec : 0);
  }

  // Render the final master buffer with full original studio fidelity
  const renderedBuffer = await offlineCtx.startRendering();

  // Dual exports: Lossless WAV & 320kbps MP3
  const wavBlob = audioBufferToWavBlob(renderedBuffer);
  const mp3Blob = audioBufferToMp3Blob(renderedBuffer, 320);

  const cleanWavUrl = URL.createObjectURL(wavBlob);
  const cleanMp3Url = URL.createObjectURL(mp3Blob);

  const finalDurationSec = Math.round(renderedBuffer.duration * 100) / 100;
  const timeSavedSec = Math.max(0, Math.round((originalDurationSec - finalDurationSec) * 100) / 100);

  return {
    cleanWavUrl,
    cleanMp3Url,
    finalDurationSec,
    timeSavedSec,
    originalDurationSec: Math.round(originalDurationSec * 100) / 100,
    selectedTakeCount: sortedTakes.length,
  };
}
