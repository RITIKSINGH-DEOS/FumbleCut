import fs from "fs";
import { GoogleGenAI } from "@google/genai";
import type { SpokenTakeChunk, RejectionReason } from "@/types/acoustic";
import type { SpeechSegment } from "@/services/audio/silence-detector.service";

export interface AnalysisOutput {
  engine: "gemini-2.0-flash" | "gemini-1.5-flash" | "local-heuristic";
  takes: SpokenTakeChunk[];
  totalGroups: number;
  selectedTakeCount: number;
  rejectedTakeCount: number;
}

export async function analyzeTakesWithGemini(
  filePath: string,
  speechSegments: SpeechSegment[],
  apiKey: string
): Promise<AnalysisOutput | null> {
  try {
    const ai = new GoogleGenAI({ apiKey });
    const audioBuffer = await fs.promises.readFile(filePath);
    const audioBase64 = audioBuffer.toString("base64");

    const segmentsPrompt = speechSegments
      .map(
        (s) =>
          `Segment #${s.segmentIndex}: Start ${s.startTimeSec}s -> End ${s.endTimeSec}s (Duration: ${s.durationSec}s)`
      )
      .join("\n");

    const prompt = `You are a master audio voiceover auto-editor.
I have an audio recording with the following spoken intervals (silences already trimmed):
${segmentsPrompt}

CRITICAL VOICEOVER RETAKE RULES:
1. Creators stumble, stutter, or repeat the same line multiple times in voiceovers.
2. Whenever a speaker repeats a line, restarts a phrase, or does multiple takes of a sentence:
   - Group all attempts together under the same groupId (e.g., "group-1").
   - ONLY KEEP THE SINGLE BEST, FINAL, MOST COMPLETE TAKE (isSelected: true, rejectionReason: null).
   - REJECT all earlier attempts, false starts, and duplicate retakes (isSelected: false, rejectionReason: "DUPLICATE_SUPERSEDED" or "FALSE_START").
   - CRITICAL: Never keep duplicate sentences! If a sentence was repeated 2 or 3 times, ONLY 1 TAKE MUST BE KEPT!
3. If a segment is just a mouth click, tongue smack, or breath fumble, set isSelected: false with rejectionReason: "LOW_ENERGY_MUMBLE".
4. If a segment is a unique standalone sentence that was not repeated, set isSelected: true, rejectionReason: null.

Output strictly a valid JSON array of objects without markdown formatting:
[
  {
    "segmentIndex": 1,
    "groupId": "group-1",
    "takeIndex": 1,
    "totalTakesInGroup": 2,
    "transcript": "transcribed speech here",
    "rejectionReason": "DUPLICATE_SUPERSEDED",
    "isSelected": false
  },
  {
    "segmentIndex": 2,
    "groupId": "group-1",
    "takeIndex": 2,
    "totalTakesInGroup": 2,
    "transcript": "transcribed speech here",
    "rejectionReason": null,
    "isSelected": true
  }
]`;

    const mimeType = filePath.endsWith(".mp3")
      ? "audio/mp3"
      : filePath.endsWith(".m4a")
      ? "audio/mp4"
      : "audio/wav";

    // Attempt Gemini 2.0 Flash first, fallback to Gemini 1.5 Flash
    let response: any = null;
    let usedEngine: "gemini-2.0-flash" | "gemini-1.5-flash" = "gemini-2.0-flash";

    try {
      response = await ai.models.generateContent({
        model: "gemini-2.0-flash",
        contents: [
          {
            role: "user",
            parts: [
              {
                inlineData: {
                  data: audioBase64,
                  mimeType,
                },
              },
              {
                text: prompt,
              },
            ],
          },
        ],
        config: {
          responseMimeType: "application/json",
        },
      });
    } catch (modelErr: any) {
      console.warn("[Gemini 2.0 Flash failed, trying gemini-1.5-flash]:", modelErr?.message);
      usedEngine = "gemini-1.5-flash";
      response = await ai.models.generateContent({
        model: "gemini-1.5-flash",
        contents: [
          {
            role: "user",
            parts: [
              {
                inlineData: {
                  data: audioBase64,
                  mimeType,
                },
              },
              {
                text: prompt,
              },
            ],
          },
        ],
        config: {
          responseMimeType: "application/json",
        },
      });
    }

    const responseText = response?.text?.trim() || "";
    if (!responseText) {
      console.warn("[Gemini] Empty response received");
      return null;
    }

    // Strip markdown code fences if present
    const cleanedJson = responseText
      .replace(/^```json\s*/i, "")
      .replace(/^```\s*/i, "")
      .replace(/```$/i, "")
      .trim();

    const parsed = JSON.parse(cleanedJson);
    if (!Array.isArray(parsed)) {
      console.warn("[Gemini] Response is not an array");
      return null;
    }

    const takes: SpokenTakeChunk[] = speechSegments.map((seg, idx) => {
      const match =
        parsed.find((p: any) => p.segmentIndex === seg.segmentIndex) || parsed[idx];

      return {
        chunkId: `chunk-${seg.segmentIndex}`,
        groupId: match?.groupId || `group-${seg.segmentIndex}`,
        takeIndex: match?.takeIndex || 1,
        totalTakesInGroup: match?.totalTakesInGroup || 1,
        startTimeSec: seg.startTimeSec,
        endTimeSec: seg.endTimeSec,
        durationSec: seg.durationSec,
        transcript: match?.transcript || `Take ${seg.segmentIndex}`,
        confidenceScore: 0.95,
        cadenceEnergyScore: 0.9,
        rejectionReason: (match?.rejectionReason as RejectionReason) || null,
        isSelected: match?.isSelected !== undefined ? Boolean(match.isSelected) : true,
      };
    });

    const totalGroups = new Set(takes.map((t) => t.groupId)).size;
    const selectedTakeCount = takes.filter((t) => t.isSelected).length;
    const rejectedTakeCount = takes.filter((t) => !t.isSelected).length;

    console.log(
      `[Gemini Retake Analyzer] Analyzed ${takes.length} takes: ${selectedTakeCount} kept, ${rejectedTakeCount} retakes pruned.`
    );

    return {
      engine: usedEngine,
      takes,
      totalGroups,
      selectedTakeCount,
      rejectedTakeCount,
    };
  } catch (err) {
    console.error("[Gemini Retake Analyzer Error]:", err);
    return null;
  }
}

/**
 * Intelligent acoustic retake pruner for voiceovers.
 * Eliminates false starts, stutters, and consecutive repeated sentence takes (<18% duration diff),
 * strictly keeping the final (latest) keeper take while preserving all distinct spoken lines.
 */
export function analyzeTakesLocally(
  speechSegments: SpeechSegment[]
): AnalysisOutput {
  const takes: SpokenTakeChunk[] = [];
  let currentGroupNumber = 1;
  let i = 0;

  while (i < speechSegments.length) {
    const current = speechSegments[i];

    // 1. Filter out isolated tiny blips (<0.55s) as mouth clicks, lip smacks, or breath noises
    if (current.durationSec < 0.55) {
      if (
        i + 1 < speechSegments.length &&
        speechSegments[i + 1].startTimeSec - current.endTimeSec < 1.2
      ) {
        // Pre-speech stammer or throat clear right before a sentence
        takes.push({
          chunkId: `chunk-${current.segmentIndex}`,
          groupId: `fumble-${currentGroupNumber}`,
          takeIndex: 1,
          totalTakesInGroup: 2,
          startTimeSec: current.startTimeSec,
          endTimeSec: current.endTimeSec,
          durationSec: current.durationSec,
          transcript: `[False Start / Stammer (${current.durationSec.toFixed(2)}s)]`,
          confidenceScore: 0.3,
          cadenceEnergyScore: 0.2,
          rejectionReason: "FALSE_START",
          isSelected: false,
        });
        i++;
        continue;
      } else {
        // Isolated mouth click / breath noise
        takes.push({
          chunkId: `chunk-${current.segmentIndex}`,
          groupId: `noise-${currentGroupNumber}`,
          takeIndex: 1,
          totalTakesInGroup: 1,
          startTimeSec: current.startTimeSec,
          endTimeSec: current.endTimeSec,
          durationSec: current.durationSec,
          transcript: `[Mouth Noise / Breath (${current.durationSec.toFixed(2)}s)]`,
          confidenceScore: 0.2,
          cadenceEnergyScore: 0.1,
          rejectionReason: "LOW_ENERGY_MUMBLE",
          isSelected: false,
        });
        currentGroupNumber++;
        i++;
        continue;
      }
    }

    // 2. Check for False Start (<2.2s) followed immediately by full sentence (>=2.5s and >=1.5*dur)
    if (current.durationSec < 2.2 && i + 1 < speechSegments.length) {
      const nextSeg = speechSegments[i + 1];
      const pauseGap = nextSeg.startTimeSec - current.endTimeSec;

      if (
        pauseGap < 2.0 &&
        nextSeg.durationSec >= 2.5 &&
        nextSeg.durationSec >= current.durationSec * 1.5
      ) {
        const groupId = `retake-group-${currentGroupNumber}`;
        takes.push({
          chunkId: `chunk-${current.segmentIndex}`,
          groupId,
          takeIndex: 1,
          totalTakesInGroup: 2,
          startTimeSec: current.startTimeSec,
          endTimeSec: current.endTimeSec,
          durationSec: current.durationSec,
          transcript: `Take 1: [Aborted False Start (${current.durationSec.toFixed(1)}s)]`,
          confidenceScore: 0.5,
          cadenceEnergyScore: 0.5,
          rejectionReason: "FALSE_START",
          isSelected: false,
        });
        takes.push({
          chunkId: `chunk-${nextSeg.segmentIndex}`,
          groupId,
          takeIndex: 2,
          totalTakesInGroup: 2,
          startTimeSec: nextSeg.startTimeSec,
          endTimeSec: nextSeg.endTimeSec,
          durationSec: nextSeg.durationSec,
          transcript: `Take 2: [Master Delivery (${nextSeg.durationSec.toFixed(1)}s)]`,
          confidenceScore: 0.96,
          cadenceEnergyScore: 0.92,
          rejectionReason: null,
          isSelected: true,
        });
        currentGroupNumber++;
        i += 2;
        continue;
      }
    }

    // 3. Repeated Sentence Retakes: attempts with near-identical duration (<=18% diff) and gap < 3.0s
    const cluster: SpeechSegment[] = [current];
    let j = i + 1;

    while (j < speechSegments.length && cluster.length < 3) {
      const prev = cluster[cluster.length - 1];
      const cand = speechSegments[j];
      const gap = cand.startTimeSec - prev.endTimeSec;
      const durDiffRatio =
        Math.abs(cand.durationSec - prev.durationSec) /
        Math.max(cand.durationSec, prev.durationSec);

      if (gap < 3.0 && durDiffRatio <= 0.18 && cand.durationSec >= 1.5) {
        cluster.push(cand);
        j++;
      } else {
        break;
      }
    }

    if (cluster.length > 1) {
      const groupId = `retake-group-${currentGroupNumber}`;

      for (let k = 0; k < cluster.length; k++) {
        const seg = cluster[k];
        const isKeeper = k === cluster.length - 1;

        takes.push({
          chunkId: `chunk-${seg.segmentIndex}`,
          groupId,
          takeIndex: k + 1,
          totalTakesInGroup: cluster.length,
          startTimeSec: seg.startTimeSec,
          endTimeSec: seg.endTimeSec,
          durationSec: seg.durationSec,
          transcript: isKeeper
            ? `Take ${k + 1}: [Final Master Delivery (${seg.durationSec.toFixed(1)}s)]`
            : `Take ${k + 1}: [Duplicate Superseded Attempt (${seg.durationSec.toFixed(1)}s)]`,
          confidenceScore: isKeeper ? 0.96 : 0.6,
          cadenceEnergyScore: isKeeper ? 0.92 : 0.6,
          rejectionReason: isKeeper ? null : "DUPLICATE_SUPERSEDED",
          isSelected: isKeeper,
        });
      }

      currentGroupNumber++;
      i = j;
    } else {
      // 4. Standalone independent sentence: Always preserved
      takes.push({
        chunkId: `chunk-${current.segmentIndex}`,
        groupId: `group-${currentGroupNumber}`,
        takeIndex: 1,
        totalTakesInGroup: 1,
        startTimeSec: current.startTimeSec,
        endTimeSec: current.endTimeSec,
        durationSec: current.durationSec,
        transcript: `Sentence ${currentGroupNumber}: [Spoken Delivery (${current.durationSec.toFixed(1)}s)]`,
        confidenceScore: 0.95,
        cadenceEnergyScore: 0.9,
        rejectionReason: null,
        isSelected: true,
      });

      currentGroupNumber++;
      i++;
    }
  }

  const totalGroups = new Set(takes.map((t) => t.groupId)).size;
  const selectedTakeCount = takes.filter((t) => t.isSelected).length;
  const rejectedTakeCount = takes.filter((t) => !t.isSelected).length;

  console.log(
    `[Local Retake Engine] Analyzed ${takes.length} takes: ${selectedTakeCount} kept, ${rejectedTakeCount} retakes & noise blips discarded.`
  );

  return {
    engine: "local-heuristic",
    takes,
    totalGroups,
    selectedTakeCount,
    rejectedTakeCount,
  };
}

export async function processSpeechTakes(
  filePath: string,
  speechSegments: SpeechSegment[],
  userApiKey?: string
): Promise<AnalysisOutput> {
  const activeKey = userApiKey || process.env.GEMINI_API_KEY;

  if (activeKey) {
    const geminiResult = await analyzeTakesWithGemini(
      filePath,
      speechSegments,
      activeKey
    );
    if (geminiResult) return geminiResult;
  }

  // Graceful local acoustic cluster fallback
  return analyzeTakesLocally(speechSegments);
}
