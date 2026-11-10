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

    const ffmpegBin = getFFmpegPath();

    if (!ffmpegBin) {
      // Pure JS WAV slice streamer for serverless environments (Vercel)
      const sourceBuffer = await fs.promises.readFile(filePath);
      if (sourceBuffer.length >= 44 && sourceBuffer.toString("ascii", 0, 4) === "RIFF") {
        const channels = sourceBuffer.readUInt16LE(22) || 1;
        const sampleRate = sourceBuffer.readUInt32LE(24) || 32000;
        const bitsPerSample = sourceBuffer.readUInt16LE(34) || 16;
        const bytesPerSample = (bitsPerSample / 8) * channels;

        const startByte = 44 + Math.floor(start * sampleRate) * bytesPerSample;
        const endByte = Math.min(
          sourceBuffer.length,
          44 + Math.floor(end * sampleRate) * bytesPerSample
        );
        const pcmSlice = sourceBuffer.subarray(startByte, endByte);

        const sliceWav = Buffer.alloc(44 + pcmSlice.length);
        sliceWav.write("RIFF", 0);
        sliceWav.writeUInt32LE(36 + pcmSlice.length, 4);
        sliceWav.write("WAVE", 8);
        sliceWav.write("fmt ", 12);
        sliceWav.writeUInt32LE(16, 16);
        sliceWav.writeUInt16LE(1, 20);
        sliceWav.writeUInt16LE(channels, 22);
        sliceWav.writeUInt32LE(sampleRate, 24);
        sliceWav.writeUInt32LE(sampleRate * bytesPerSample, 28);
        sliceWav.writeUInt16LE(bytesPerSample, 32);
        sliceWav.writeUInt16LE(bitsPerSample, 34);
        sliceWav.write("data", 36);
        sliceWav.writeUInt32LE(pcmSlice.length, 40);
        pcmSlice.copy(sliceWav, 44);

        return new Response(sliceWav, {
          headers: {
            "Content-Type": "audio/wav",
            "Content-Length": sliceWav.length.toString(),
            "Cache-Control": "public, max-age=3600",
          },
        });
      }
    }

    // Spawn FFmpeg to extract slice without writing to disk
    const ffmpeg = spawn(ffmpegBin!, [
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
