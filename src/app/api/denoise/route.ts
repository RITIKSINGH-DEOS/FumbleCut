import { NextRequest, NextResponse } from "next/server";
import { exec } from "child_process";
import { promisify } from "util";
import path from "path";
import {
  generateFileId,
  saveUploadedFile,
  ensureUploadsDir,
} from "@/services/audio/file-storage.service";
import { getFFmpegPath } from "@/services/audio/ffmpeg-binary";
import { extractAudioMetadata } from "@/services/audio/ffmpeg-metadata.service";
import { NOISE_PROFILES, type NoiseProfile } from "@/lib/noise-remover";

const execAsync = promisify(exec);

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(req: NextRequest) {
  try {
    const formData = await req.formData();
    const file = formData.get("file") as File | null;
    const profile = ((formData.get("profile") as string) || "studio") as NoiseProfile;

    if (!file) {
      return NextResponse.json({ error: "No audio file provided." }, { status: 400 });
    }

    const ffmpegBin = getFFmpegPath();
    if (!ffmpegBin) {
      // Return signal to perform advanced client-side Web Audio DSP
      return NextResponse.json({ fallbackToClient: true });
    }

    const uploadsDir = await ensureUploadsDir();
    const originalFileId = generateFileId();
    const arrayBuffer = await file.arrayBuffer();
    const inputBuffer = Buffer.from(arrayBuffer);

    // 1. Save original file
    const { filePath: inputFilePath } = await saveUploadedFile(
      originalFileId,
      file.name,
      inputBuffer
    );

    // 2. Select studio filter chain based on profile
    // afftdn = FFT-based adaptive spectral noise subtraction (tracks noise continuously across 1024 bins)
    // highpass = cuts desk thumps & AC wind buffeting
    // adeclick = zeroes out saliva pops & tongue clicks
    let filterStr = "highpass=f=80,afftdn=nr=22:nf=-38:tn=1,adeclick";
    let reductionDb = 22;

    if (profile === "heavy") {
      filterStr = "highpass=f=95,afftdn=nr=30:nf=-32:tn=1,adeclick";
      reductionDb = 30;
    } else if (profile === "mouth_click") {
      filterStr = "adeclick,afftdn=nr=14:nf=-42:tn=1,highpass=f=75";
      reductionDb = 14;
    }

    const cleanWavId = generateFileId();
    const cleanMp3Id = generateFileId();

    const cleanWavPath = path.join(uploadsDir, `${cleanWavId}.wav`);
    const cleanMp3Path = path.join(uploadsDir, `${cleanMp3Id}.mp3`);

    // 3. Run FFmpeg spectral denoiser to pristine 16-bit PCM WAV
    const wavCmd = `"${ffmpegBin}" -y -i "${inputFilePath}" -af "${filterStr}" -acodec pcm_s16le "${cleanWavPath}"`;
    await execAsync(wavCmd, { maxBuffer: 20 * 1024 * 1024 });

    // 4. Run FFmpeg MP3 encoder at 320 kbps broadcast quality
    const mp3Cmd = `"${ffmpegBin}" -y -i "${cleanWavPath}" -codec:a libmp3lame -b:a 320k "${cleanMp3Path}"`;
    await execAsync(mp3Cmd, { maxBuffer: 20 * 1024 * 1024 });

    // 5. Extract duration metadata
    const meta = await extractAudioMetadata(cleanWavPath, cleanWavId, "clean.wav", 0);

    const profileConfig = NOISE_PROFILES[profile] || NOISE_PROFILES.studio;

    return NextResponse.json({
      success: true,
      cleanWavUrl: `/api/audio/${cleanWavId}`,
      cleanMp3Url: `/api/audio/${cleanMp3Id}`,
      originalAudioUrl: `/api/audio/${originalFileId}`,
      durationSec: meta.durationSec,
      profileUsed: profileConfig,
      noiseFloorReductionDb: reductionDb,
      engine: "ffmpeg-afftdn-spectral",
    });
  } catch (error: any) {
    console.error("FFmpeg denoise failed, falling back to client DSP:", error);
    return NextResponse.json({ fallbackToClient: true });
  }
}
