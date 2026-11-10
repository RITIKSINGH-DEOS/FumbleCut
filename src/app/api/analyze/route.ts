import { NextRequest, NextResponse } from "next/server";
import fs from "fs";
import { getFilePathByFileId } from "@/services/audio/file-storage.service";
import { extractAudioMetadata } from "@/services/audio/ffmpeg-metadata.service";
import { analyzeAudioSilences } from "@/services/audio/silence-detector.service";
import type { SpokenTakeChunk } from "@/types/acoustic";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { fileId } = body;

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

    const silenceResult = await analyzeAudioSilences(filePath, metadata.durationSec);

    // Initial baseline take chunks derived from detected non-silent speech zones
    const initialChunks: SpokenTakeChunk[] = silenceResult.speechSegments.map(
      (seg, idx) => ({
        chunkId: `${fileId}-seg-${idx + 1}`,
        groupId: `group-${idx + 1}`,
        takeIndex: 1,
        totalTakesInGroup: 1,
        startTimeSec: seg.startTimeSec,
        endTimeSec: seg.endTimeSec,
        durationSec: seg.durationSec,
        transcript: `Speech Segment ${seg.segmentIndex}`,
        confidenceScore: 0.95,
        cadenceEnergyScore: 0.88,
        rejectionReason: null,
        isSelected: true,
      })
    );

    return NextResponse.json({
      success: true,
      metadata,
      silenceResult,
      takes: initialChunks,
    });
  } catch (error: any) {
    return NextResponse.json(
      { error: error?.message || "Failed to analyze audio." },
      { status: 500 }
    );
  }
}
