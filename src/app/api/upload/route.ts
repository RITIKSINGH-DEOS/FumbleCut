import { NextRequest, NextResponse } from "next/server";
import {
  generateFileId,
  saveUploadedFile,
} from "@/services/audio/file-storage.service";
import { extractAudioMetadata } from "@/services/audio/ffmpeg-metadata.service";
import { AUDIO_CONSTRAINTS } from "@/lib/constants";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(req: NextRequest) {
  try {
    const formData = await req.formData();
    const file = formData.get("file") as File | null;

    if (!file) {
      return NextResponse.json(
        { error: "No audio file provided in request." },
        { status: 400 }
      );
    }

    if (file.size > AUDIO_CONSTRAINTS.MAX_FILE_SIZE_BYTES) {
      return NextResponse.json(
        { error: "File size exceeds the 100 MB limit." },
        { status: 413 }
      );
    }

    const fileId = generateFileId();
    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    const durationOverrideStr = formData.get("durationSec") as string | null;
    const durationOverride = durationOverrideStr ? parseFloat(durationOverrideStr) : undefined;
    const originalFileName = (formData.get("originalFileName") as string) || file.name;

    const { filePath } = await saveUploadedFile(fileId, file.name, buffer);
    const metadata = await extractAudioMetadata(
      filePath,
      fileId,
      originalFileName,
      file.size,
      durationOverride
    );

    return NextResponse.json({
      success: true,
      metadata,
      audioUrl: `/api/audio/${fileId}`,
    });
  } catch (error: any) {
    return NextResponse.json(
      { error: error?.message || "Failed to process audio upload." },
      { status: 500 }
    );
  }
}
