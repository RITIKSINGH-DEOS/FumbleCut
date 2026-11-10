import { NextRequest, NextResponse } from "next/server";
import { spawn } from "child_process";
import fs from "fs";
import { getFilePathByFileId } from "@/services/audio/file-storage.service";
import { getFFmpegPath } from "@/services/audio/ffmpeg-binary";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const fileId = searchParams.get("fileId");
    const startStr = searchParams.get("start");
    const endStr = searchParams.get("end");

    if (!fileId || !startStr || !endStr) {
      return NextResponse.json(
        { error: "Missing required query parameters: fileId, start, end." },
        { status: 400 }
      );
    }

    const start = Math.max(0, parseFloat(startStr));
    const end = Math.max(start + 0.1, parseFloat(endStr));

    const filePath = await getFilePathByFileId(fileId);
    if (!filePath || !fs.existsSync(filePath)) {
      return NextResponse.json(
        { error: "Source audio file not found." },
        { status: 404 }
      );
    }

    // Spawn FFmpeg to extract slice without writing to disk
    const ffmpeg = spawn(getFFmpegPath(), [
      "-ss",
      start.toString(),
      "-to",
      end.toString(),
      "-i",
      filePath,
      "-c:a",
      "pcm_s16le",
      "-f",
      "wav",
      "pipe:1",
    ]);

    const stream = new ReadableStream({
      start(controller) {
        ffmpeg.stdout.on("data", (chunk: Buffer) => {
          controller.enqueue(new Uint8Array(chunk));
        });

        ffmpeg.stdout.on("end", () => {
          controller.close();
        });

        ffmpeg.on("error", (err) => {
          controller.error(err);
        });

        ffmpeg.stderr.on("data", () => {
          // Consume stderr to prevent pipe blocking
        });
      },
      cancel() {
        ffmpeg.kill("SIGKILL");
      },
    });

    return new NextResponse(stream, {
      status: 200,
      headers: {
        "Content-Type": "audio/wav",
        "Accept-Ranges": "none",
        "Cache-Control": "public, max-age=3600",
      },
    });
  } catch (error: any) {
    return NextResponse.json(
      { error: error?.message || "Failed to generate audition slice." },
      { status: 500 }
    );
  }
}
