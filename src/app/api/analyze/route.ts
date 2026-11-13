import { NextRequest, NextResponse } from "next/server";
import fs from "fs";
import { getFilePathByFileId, saveUploadedFile } from "@/services/audio/file-storage.service";
import { extractAudioMetadata } from "@/services/audio/ffmpeg-metadata.service";
import { analyzeAudioSilences } from "@/services/audio/silence-detector.service";
import { processSpeechTakes } from "@/services/ai/gemini-retake-analyzer.service";
import type { SpokenTakeChunk } from "@/types/acoustic";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(req: NextRequest) {
  try {
    let fileId: string | null = null;
    let apiKey: string = "";
    let uploadedFile: File | null = null;
    let clientDuration: number | undefined = undefined;
    let mode: string = "retakes";
    let targetGapMs: number = 280;
    let pauseSensitivity: "aggressive" | "balanced" | "relaxed" = "balanced";
    let referenceScript: string = "";

    const contentType = req.headers.get("content-type") || "";

    if (contentType.includes("multipart/form-data")) {
      const formData = await req.formData();
      fileId = formData.get("fileId") as string | null;
      apiKey = (formData.get("apiKey") as string) || "";
      uploadedFile = formData.get("file") as File | null;
      const dStr = formData.get("durationSec") as string | null;
      if (dStr) clientDuration = parseFloat(dStr);
      const mStr = formData.get("mode") as string | null;
      if (mStr) mode = mStr;
      const gapStr = formData.get("targetGapMs") as string | null;
      if (gapStr) targetGapMs = parseInt(gapStr, 10) || 280;
      const sensStr = formData.get("pauseSensitivity") as string | null;
      if (sensStr === "aggressive" || sensStr === "balanced" || sensStr === "relaxed") {
        pauseSensitivity = sensStr;
      }
      const refStr = formData.get("referenceScript") as string | null;
      if (refStr) referenceScript = refStr;
    } else {
      const body = await req.json();
      fileId = body.fileId;
      apiKey = body.apiKey || "";
      if (body.durationSec) clientDuration = parseFloat(body.durationSec);
      if (body.mode) mode = body.mode;
      if (body.targetGapMs) targetGapMs = parseInt(body.targetGapMs, 10) || 280;
      if (body.pauseSensitivity === "aggressive" || body.pauseSensitivity === "balanced" || body.pauseSensitivity === "relaxed") {
        pauseSensitivity = body.pauseSensitivity;
      }
      if (body.referenceScript) referenceScript = body.referenceScript;
    }

    if (!fileId) {
      return NextResponse.json(
        { error: "Missing fileId parameter." },
        { status: 400 }
      );
    }

    // In serverless (Vercel), if file is provided in request, persist it to the active container's /tmp
    let filePath = await getFilePathByFileId(fileId);

    if ((!filePath || !fs.existsSync(filePath)) && uploadedFile) {
      const arrayBuffer = await uploadedFile.arrayBuffer();
      const saved = await saveUploadedFile(fileId, uploadedFile.name, Buffer.from(arrayBuffer));
      filePath = saved.filePath;
    }

    if (!filePath || !fs.existsSync(filePath)) {
      return NextResponse.json(
        { error: "Audio file not found on current serverless container." },
        { status: 404 }
      );
    }

    const stat = await fs.promises.stat(filePath);
    const metadata = await extractAudioMetadata(
      filePath,
      fileId,
      filePath.split(/[\/\\]/).pop() || "audio",
      stat.size,
      clientDuration
    );

    // Step 1: Detect silences and extract spoken intervals with pre/post pad
    const totalDurationSec =
      clientDuration && clientDuration > 0 ? clientDuration : metadata.durationSec;
    const silenceResult = await analyzeAudioSilences(filePath, totalDurationSec, {
      targetGapMs,
      sensitivity: pauseSensitivity,
    });

    // Step 2: In Pauses mode, preserve 100% of speech segments without pruning
    if (mode === "pauses") {
      const pauseTakes: SpokenTakeChunk[] = silenceResult.speechSegments.map((seg, idx) => ({
        chunkId: `chunk-${seg.segmentIndex}`,
        groupId: `phrase-${idx + 1}`,
        takeIndex: 1,
        totalTakesInGroup: 1,
        startTimeSec: seg.startTimeSec,
        endTimeSec: seg.endTimeSec,
        durationSec: seg.durationSec,
        transcript: `Speech Segment ${idx + 1} (${seg.durationSec.toFixed(1)}s)`,
        confidenceScore: 1.0,
        cadenceEnergyScore: 0.95,
        rejectionReason: null,
        isSelected: true,
      }));

      return NextResponse.json({
        success: true,
        metadata,
        silenceResult,
        analysis: {
          engine: "cadence-pause-engine",
          takes: pauseTakes,
          totalGroups: pauseTakes.length,
          selectedTakeCount: pauseTakes.length,
          rejectedTakeCount: 0,
        },
        takes: pauseTakes,
      });
    }

    // Step 2 (Retakes mode): AI Retake & Fumble Analysis (Gemini 2.5 Flash with Local Fallback)
    const analysis = await processSpeechTakes(
      filePath,
      silenceResult.speechSegments,
      apiKey,
      referenceScript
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
