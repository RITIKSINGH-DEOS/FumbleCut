import { NextRequest, NextResponse } from "next/server";
import fs from "fs";
import { getFilePathByFileId } from "@/services/audio/file-storage.service";
import { extractAudioMetadata } from "@/services/audio/ffmpeg-metadata.service";
import { stitchSelectedTakes } from "@/services/audio/crossfade-stitcher.service";
import type { SpokenTakeChunk } from "@/types/acoustic";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { fileId, targetGapMs = 280, takes } = body;

    if (!fileId || !takes || !Array.isArray(takes)) {
      return NextResponse.json(
        { error: "Invalid compilation request. fileId and takes array required." },
        { status: 400 }
      );
    }

    const selectedTakes = (takes as SpokenTakeChunk[]).filter((t) => t.isSelected);

    if (selectedTakes.length === 0) {
      return NextResponse.json(
        { error: "No takes are selected. Please select at least one take to compile." },
        { status: 400 }
      );
    }

    const filePath = await getFilePathByFileId(fileId);
    if (!filePath || !fs.existsSync(filePath)) {
      return NextResponse.json(
        { error: "Source audio file not found." },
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

    const result = await stitchSelectedTakes(
      filePath,
      fileId,
      selectedTakes,
      targetGapMs,
      metadata.durationSec
    );

    return NextResponse.json({
      success: true,
      result: {
        cleanWavUrl: `/api/audio/${result.cleanWavFileName.replace(".wav", "")}`,
        cleanMp3Url: `/api/audio/${result.cleanMp3FileName.replace(".mp3", "")}`,
        finalDurationSec: result.finalDurationSec,
        timeSavedSec: result.timeSavedSec,
        originalDurationSec: result.originalDurationSec,
        selectedTakeCount: result.selectedTakeCount,
      },
    });
  } catch (error: any) {
    return NextResponse.json(
      { error: error?.message || "Audio stitching failed." },
      { status: 500 }
    );
  }
}
