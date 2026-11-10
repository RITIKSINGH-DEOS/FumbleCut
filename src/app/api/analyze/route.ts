import { NextRequest, NextResponse } from "next/server";
import fs from "fs";
import { getFilePathByFileId } from "@/services/audio/file-storage.service";
import { extractAudioMetadata } from "@/services/audio/ffmpeg-metadata.service";
import { analyzeAudioSilences } from "@/services/audio/silence-detector.service";
import { processSpeechTakes } from "@/services/ai/gemini-retake-analyzer.service";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { fileId, apiKey } = body;

    if (!fileId) {
      return NextResponse.json(
        { error: "Missing fileId parameter." },
        { status: 400 }
      );
    }

    const filePath = await getFilePathByFileId(fileId);
    if (!filePath || !fs.existsSync(filePath)) {
      return NextResponse.json(
        { error: "Audio file not found." },
        { status: 404 }
      );
    }

    const stat = await fs.promises.stat(filePath);
    const metadata = await extractAudioMetadata(
      filePath,
      fileId,
      filePath.split(/[\/\\]/).pop() || "audio",
      stat.size
    );

    // Step 1: Detect silences and extract spoken intervals with pre/post pad
    const silenceResult = await analyzeAudioSilences(filePath, metadata.durationSec);

    // Step 2: AI Retake & Fumble Analysis (Gemini 2.5 Flash with Local Fallback)
    const analysis = await processSpeechTakes(
      filePath,
      silenceResult.speechSegments,
      apiKey
    );

    return NextResponse.json({
      success: true,
      metadata,
      silenceResult,
      analysis,
      takes: analysis.takes,
    });
  } catch (error: any) {
    return NextResponse.json(
      { error: error?.message || "Failed to analyze audio." },
      { status: 500 }
    );
  }
}
