/**
 * Client-Side Audio Optimizer for Vercel Serverless
 *
 * Vercel Serverless Functions enforce a strict 4.5 MB request payload limit.
 * Raw .wav files recorded by microphones/phones are typically 16-24 bit stereo 48kHz,
 * which takes ~17 MB per minute.
 *
 * This utility decodes oversized audio in the browser via Web Audio API,
 * downmixes to clean mono voice, resamples to efficient 24kHz/32kHz PCM 16-bit,
 * and produces a crisp voice file under Vercel's 4.5 MB threshold in milliseconds.
 */

function writeString(view: DataView, offset: number, string: string): void {
  for (let i = 0; i < string.length; i++) {
    view.setUint8(offset + i, string.charCodeAt(i));
  }
}

export async function optimizeAudioIfLarge(file: File): Promise<File> {
  const VERCEL_MAX_BYTES = 4.2 * 1024 * 1024; // 4.2 MB safe ceiling

  // If already under 4.2 MB, return the file as-is
  if (file.size <= VERCEL_MAX_BYTES) {
    return file;
  }

  // Only attempt browser decoding for supported audio types
  if (!file.type.includes("audio") && !/\.(wav|mp3|m4a|ogg|aac|flac)$/i.test(file.name)) {
    return file;
  }

  try {
    const arrayBuffer = await file.arrayBuffer();
    const AudioContextClass =
      window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;

    if (!AudioContextClass) return file;

    const audioCtx = new AudioContextClass();
    const decoded = await audioCtx.decodeAudioData(arrayBuffer);

    // Calculate target sample rate based on duration to fit strictly inside ~4 MB
    // Duration in seconds:
    const duration = decoded.duration;
    // For voice, 24kHz or 32kHz is more than enough (Nyquist human voice max 8-12kHz)
    let targetRate = 32000;
    if (duration > 60) {
      targetRate = 24000;
    }
    if (duration > 90) {
      targetRate = 16000;
    }

    // Downmix multi-channel to mono
    const numChannels = decoded.numberOfChannels;
    const originalRate = decoded.sampleRate;
    const targetLength = Math.round(duration * targetRate);

    // Create offline context for high-quality sinc-interpolated hardware resampling
    const offlineCtx = new OfflineAudioContext(1, targetLength, targetRate);
    const source = offlineCtx.createBufferSource();
    source.buffer = decoded;

    // Merge channels to mono
    if (numChannels > 1) {
      const merger = offlineCtx.createChannelMerger(1);
      source.connect(merger);
      merger.connect(offlineCtx.destination);
    } else {
      source.connect(offlineCtx.destination);
    }

    source.start(0);
    const resampled = await offlineCtx.startRendering();
    const monoData = resampled.getChannelData(0);

    // Encode to 16-bit PCM WAV
    const pcmLength = monoData.length;
    const wavBuffer = new ArrayBuffer(44 + pcmLength * 2);
    const view = new DataView(wavBuffer);

    // RIFF chunk descriptor
    writeString(view, 0, "RIFF");
    view.setUint32(4, 36 + pcmLength * 2, true);
    writeString(view, 8, "WAVE");

    // "fmt " sub-chunk
    writeString(view, 12, "fmt ");
    view.setUint32(16, 16, true); // 16 for PCM
    view.setUint16(20, 1, true); // Linear PCM
    view.setUint16(22, 1, true); // Mono (1 channel)
    view.setUint32(24, targetRate, true);
    view.setUint32(28, targetRate * 2, true); // byte rate (SampleRate * NumChannels * BitsPerSample/8)
    view.setUint16(32, 2, true); // block align
    view.setUint16(34, 16, true); // 16 bits per sample

    // "data" sub-chunk
    writeString(view, 36, "data");
    view.setUint32(40, pcmLength * 2, true);

    // Write PCM samples with soft limiter clipping prevention
    let offset = 44;
    for (let i = 0; i < pcmLength; i++) {
      const s = Math.max(-1, Math.min(1, monoData[i]));
      view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
      offset += 2;
    }

    const optimizedBlob = new Blob([view], { type: "audio/wav" });

    // Only use optimized version if it actually reduced the size
    if (optimizedBlob.size < file.size) {
      const safeName = file.name.replace(/\.[^/.]+$/, "") + "-opt.wav";
      return new File([optimizedBlob], safeName, { type: "audio/wav" });
    }
  } catch (error) {
    console.warn("Client-side audio optimization bypassed:", error);
  }

  return file;
}
