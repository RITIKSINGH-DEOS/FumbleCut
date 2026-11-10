import { NextRequest, NextResponse } from "next/server";
import fs from "fs";
import { getFilePathByFileId, saveUploadedFile } from "@/services/audio/file-storage.service";
import { extractAudioMetadata } from "@/services/audio/ffmpeg-metadata.service";
import { stitchSelectedTakes } from "@/services/audio/crossfade-stitcher.service";
import type { SpokenTakeChunk } from "@/types/acoustic";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(req: NextRequest) {
  try {
    let fileId: string | null = null;
    let targetGapMs: number = 280;
    let takes: SpokenTakeChunk[] = [];
    let uploadedFile: File | null = null;

    const contentType = req.headers.get("content-type") || "";

    if (contentType.includes("multipart/form-data")) {
      const formData = await req.formData();
      fileId = formData.get("fileId") as string | null;
      targetGapMs = parseInt((formData.get("targetGapMs") as string) || "280", 10);
      const takesStr = formData.get("takes") as string | null;
      if (takesStr) {
        takes = JSON.parse(takesStr);
      }
      uploadedFile = formData.get("file") as File | null;
    } else {
      const body = await req.json();
      fileId = body.fileId;
      targetGapMs = body.targetGapMs || 280;
      takes = body.takes || [];
    }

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

    let filePath = await getFilePathByFileId(fileId);

    // If file missing on this container (serverless), restore from request payload
    if ((!filePath || !fs.existsSync(filePath)) && uploadedFile) {
      const arrayBuffer = await uploadedFile.arrayBuffer();
      const saved = await saveUploadedFile(fileId, uploadedFile.name, Buffer.from(arrayBuffer));
      filePath = saved.filePath;
    }

    if (!filePath || !fs.existsSync(filePath)) {
      return NextResponse.json(
        { error: "Source audio file not found on current serverless container." },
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
