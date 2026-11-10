import fs from "fs";
import { GoogleGenAI } from "@google/genai";
import type { SpokenTakeChunk, RejectionReason } from "@/types/acoustic";
import type { SpeechSegment } from "@/services/audio/silence-detector.service";

export interface AnalysisOutput {
  engine: "gemini-2.5-flash" | "local-heuristic";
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

    const prompt = `You are a professional audio voiceover auto-editor.
I have an audio recording with the following spoken intervals (silences already trimmed):
${segmentsPrompt}

Your task:
1. Transcribe the spoken words in each segment (supporting Hindi, Hinglish, English, or any language spoken).
2. Detect retakes: If the speaker repeated the same line, attempted multiple takes of the same sentence, or stopped mid-sentence and restarted, assign them the exact same groupId (e.g., "group-1").
3. For each group:
   - Identify aborted false starts, stammers, fumbles, or inferior takes.
   - Set isSelected: false and assign rejectionReason ("FALSE_START", "DUPLICATE_SUPERSEDED", or "LOW_ENERGY_MUMBLE").
   - Select the single best, most complete, confident, and energetic take by setting isSelected: true and rejectionReason: null.
4. If a segment is a standalone unique sentence, assign it its own groupId, takeIndex: 1, totalTakesInGroup: 1, isSelected: true.

Output strictly valid JSON array of objects conforming to this format:
[
  {
    "segmentIndex": 1,
    "groupId": "group-1",
    "takeIndex": 1,
    "totalTakesInGroup": 2,
    "transcript": "transcribed text here",
    "confidenceScore": 0.95,
    "cadenceEnergyScore": 0.88,
    "rejectionReason": "FALSE_START" or "DUPLICATE_SUPERSEDED" or null,
    "isSelected": true or false
  }
]`;

    const mimeType = filePath.endsWith(".mp3")
      ? "audio/mp3"
      : filePath.endsWith(".m4a")
      ? "audio/mp4"
      : "audio/wav";

    const response = await ai.models.generateContent({
      model: "gemini-2.5-flash",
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

    const responseText = response.text?.trim() || "";
    if (!responseText) return null;

    const parsed = JSON.parse(responseText);
    if (!Array.isArray(parsed)) return null;

    const takes: SpokenTakeChunk[] = speechSegments.map((seg, idx) => {
      const match = parsed.find((p: any) => p.segmentIndex === seg.segmentIndex) || parsed[idx];

      return {
        chunkId: `chunk-${seg.segmentIndex}`,
        groupId: match?.groupId || `group-${seg.segmentIndex}`,
        takeIndex: match?.takeIndex || 1,
        totalTakesInGroup: match?.totalTakesInGroup || 1,
        startTimeSec: seg.startTimeSec,
        endTimeSec: seg.endTimeSec,
        durationSec: seg.durationSec,
        transcript: match?.transcript || `Take ${seg.segmentIndex}`,
        confidenceScore: match?.confidenceScore || 0.92,
        cadenceEnergyScore: match?.cadenceEnergyScore || 0.85,
        rejectionReason: (match?.rejectionReason as RejectionReason) || null,
        isSelected: match?.isSelected !== undefined ? match.isSelected : true,
      };
    });

    const totalGroups = new Set(takes.map((t) => t.groupId)).size;
    const selectedTakeCount = takes.filter((t) => t.isSelected).length;
    const rejectedTakeCount = takes.filter((t) => !t.isSelected).length;

    return {
      engine: "gemini-2.5-flash",
      takes,
      totalGroups,
      selectedTakeCount,
      rejectedTakeCount,
    };
  } catch (err) {
    // If Gemini API fails, fall back to heuristic
    return null;
  }
}

export function analyzeTakesLocally(
  speechSegments: SpeechSegment[]
): AnalysisOutput {
  const takes: SpokenTakeChunk[] = [];
  let currentGroupNumber = 1;
  let i = 0;

  while (i < speechSegments.length) {
    const current = speechSegments[i];
    const next = i + 1 < speechSegments.length ? speechSegments[i + 1] : null;

    // False start heuristic:
    // If current segment is short (<1.6s) and next segment starts shortly after (<2.0s),
    // and next segment is longer (indicating a successful completed line)
    const isLikelyFalseStart =
      next !== null &&
      current.durationSec < 1.6 &&
      next.startTimeSec - current.endTimeSec < 2.0 &&
      next.durationSec >= 1.2;

    if (isLikelyFalseStart && next) {
      const groupId = `group-${currentGroupNumber}`;

      // Take 1: Discarded false start / fumble
      takes.push({
        chunkId: `chunk-${current.segmentIndex}`,
        groupId,
        takeIndex: 1,
        totalTakesInGroup: 2,
        startTimeSec: current.startTimeSec,
        endTimeSec: current.endTimeSec,
        durationSec: current.durationSec,
        transcript: `Attempt 1: [Incomplete / False Start (${current.durationSec.toFixed(1)}s)]`,
        confidenceScore: 0.65,
        cadenceEnergyScore: 0.60,
        rejectionReason: "FALSE_START",
        isSelected: false,
      });

      // Take 2: Selected clean take
      takes.push({
        chunkId: `chunk-${next.segmentIndex}`,
        groupId,
        takeIndex: 2,
        totalTakesInGroup: 2,
        startTimeSec: next.startTimeSec,
        endTimeSec: next.endTimeSec,
        durationSec: next.durationSec,
        transcript: `Attempt 2: [Complete Delivery (${next.durationSec.toFixed(1)}s)]`,
        confidenceScore: 0.96,
        cadenceEnergyScore: 0.91,
        rejectionReason: null,
        isSelected: true,
      });

      currentGroupNumber++;
      i += 2;
    } else {
      // Standalone single take
      takes.push({
        chunkId: `chunk-${current.segmentIndex}`,
        groupId: `group-${currentGroupNumber}`,
        takeIndex: 1,
        totalTakesInGroup: 1,
        startTimeSec: current.startTimeSec,
        endTimeSec: current.endTimeSec,
        durationSec: current.durationSec,
        transcript: `Line ${currentGroupNumber}: [Spoken Delivery (${current.durationSec.toFixed(1)}s)]`,
        confidenceScore: 0.94,
        cadenceEnergyScore: 0.88,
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

  // Graceful local fallback
  return analyzeTakesLocally(speechSegments);
}
