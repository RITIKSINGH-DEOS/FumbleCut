import fs from "fs";
import { GoogleGenAI } from "@google/genai";
import type { SpokenTakeChunk, RejectionReason } from "@/types/acoustic";
import type { SpeechSegment } from "@/services/audio/silence-detector.service";

export interface AnalysisOutput {
  engine: "gemini-3.8-flash" | "gemini-3.5-flash-lite" | "gemini-flash-latest" | "local-heuristic";
  takes: SpokenTakeChunk[];
  totalGroups: number;
  selectedTakeCount: number;
  rejectedTakeCount: number;
  geminiError?: string;
}

export async function analyzeTakesWithGemini(
  filePath: string,
  speechSegments: SpeechSegment[],
  apiKey: string,
  referenceScript?: string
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

    const hasScript = Boolean(referenceScript && referenceScript.trim());
    const cleanScript = hasScript ? referenceScript!.trim() : "";

    const scriptSection = hasScript
      ? `\nTARGET GROUND-TRUTH SCRIPT PROVIDED BY CREATOR:\n"""\n${cleanScript}\n"""\n
CRITICAL SCRIPT-ALIGNMENT & RETAKE DEDUPLICATION RULES:
1. The creator recorded audio trying to read the TARGET GROUND-TRUTH SCRIPT above.
2. Transcribe exactly what was spoken in each segment.
3. Align each spoken segment with the intended line/sentence in the Target Ground-Truth Script.
4. If a sentence was attempted multiple times (due to stumbles, fumbles, throat clearing, or retakes):
   - Group all attempts of that sentence under the SAME groupId (e.g. "group-1").
   - MANDATORY: ONLY KEEP ONE TAKE (the single cleanest, most accurate, and best delivery that matches the Target Script). Set isSelected: true, rejectionReason: null.
   - REJECT all other attempts, false starts, and superseded retakes: Set isSelected: false, rejectionReason: "DUPLICATE_SUPERSEDED".
   - ABSOLUTE RULE: If a sentence was spoken 4 times, exactly 1 take MUST have isSelected: true and the other 3 takes MUST have isSelected: false! Never keep duplicate takes!
5. If a segment is an outtake, cough, laugh, or mouth noise unrelated to the Target Script: mark isSelected: false, rejectionReason: "LOW_ENERGY_MUMBLE" or "FALSE_START".
6. If a segment is a unique clean sentence that matches the script and was spoken only once: mark isSelected: true, rejectionReason: null.
`
      : `\nCRITICAL VOICEOVER RETAKE & DEDUPLICATION RULES:
1. Creators stumble, stutter, or repeat the same line multiple times during YouTube voiceover recordings.
2. Transcribe what was spoken in each segment.
3. Whenever the speaker repeats a line, restarts a phrase, or does multiple takes of a sentence:
   - Group all attempts together under the same groupId (e.g. "group-1").
   - MANDATORY: ONLY KEEP THE SINGLE BEST, FINAL, MOST COMPLETE TAKE (isSelected: true, rejectionReason: null).
   - REJECT ALL earlier attempts, false starts, and duplicate retakes (isSelected: false, rejectionReason: "DUPLICATE_SUPERSEDED" or "FALSE_START").
   - ABSOLUTE RULE: Never keep duplicate sentences! If a sentence was repeated 2, 3, or 4 times, ONLY 1 TAKE MUST BE KEPT! The rest MUST have isSelected: false!
4. If a segment is just a mouth click, tongue smack, or breath fumble: set isSelected: false, rejectionReason: "LOW_ENERGY_MUMBLE".
5. If a segment is a unique standalone sentence that was not repeated: set isSelected: true, rejectionReason: null.
`;

    const prompt = `You are a master professional audio voiceover auto-editor.
I have an audio recording with the following spoken intervals (silences already trimmed):
${segmentsPrompt}
${scriptSection}

Return STRICTLY a JSON array of objects without markdown formatting or code fences:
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

    let responseText = "";
    let usedEngine: "gemini-3.8-flash" | "gemini-3.5-flash-lite" | "gemini-flash-latest" = "gemini-3.8-flash";

    // 1. Primary: Try Interactions API with gemini-3.8-flash
    try {
      console.log("[Gemini Retake Analyzer] Calling Interactions API with gemini-3.8-flash...");
      const interaction: any = await ai.interactions.create({
        model: "gemini-3.8-flash",
        input: [
          {
            type: "audio",
            data: audioBase64,
            mime_type: mimeType,
          },
          {
            type: "text",
            text: prompt,
          },
        ],
        response_format: { type: "json" },
      });

      responseText =
        interaction?.output_text ||
        interaction?.steps?.[interaction.steps.length - 1]?.content?.[0]?.text ||
        "";
    } catch (interactionsErr: any) {
      console.warn(
        "[Interactions API failed, trying models.generateContent with gemini-3.8-flash]:",
        interactionsErr?.message
      );

      // 2. Fallback: Try models.generateContent with gemini-3.8-flash
      try {
        const genRes = await ai.models.generateContent({
          model: "gemini-3.8-flash",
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
        responseText = genRes?.text?.trim() || "";
      } catch (genErr: any) {
        console.warn(
          "[gemini-3.8-flash generateContent failed, trying gemini-3.5-flash-lite]:",
          genErr?.message
        );

        // 3. Fallback: Try gemini-3.5-flash-lite
        usedEngine = "gemini-3.5-flash-lite";
        const liteRes = await ai.models.generateContent({
          model: "gemini-3.5-flash-lite",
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
        responseText = liteRes?.text?.trim() || "";
      }
    }

    if (!responseText) {
      console.warn("[Gemini] Empty response received from model");
      return null;
    }

    // Strip markdown code fences if present
    const cleanedJson = responseText
      .replace(/^```json\s*/i, "")
      .replace(/^```\s*/i, "")
      .replace(/```$/i, "")
      .trim();

    let parsed: any[] = [];
    try {
      parsed = JSON.parse(cleanedJson);
    } catch (parseErr) {
      console.error("[Gemini JSON Parse Error]:", cleanedJson.slice(0, 300));
      return null;
    }

    if (!Array.isArray(parsed)) {
      console.warn("[Gemini] Response is not an array");
      return null;
    }

    // Map segments to take objects
    const takes: SpokenTakeChunk[] = speechSegments.map((seg, idx) => {
      const match =
        parsed.find((p: any) => p.segmentIndex === seg.segmentIndex) || parsed[idx];

      const rawIsSelected = match?.isSelected !== undefined ? Boolean(match.isSelected) : true;
      const rawReason = (match?.rejectionReason as RejectionReason) || null;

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
        rejectionReason: rawReason,
        isSelected: rawIsSelected,
      };
    });

    // POST-PROCESSING DEDUPLICATION SAFETY NET:
    // If multiple takes in the same groupId were accidentally marked isSelected: true,
    // enforce that ONLY the final/best take is selected, and all others are pruned.
    const groupMap = new Map<string, SpokenTakeChunk[]>();
    for (const take of takes) {
      if (!groupMap.has(take.groupId)) {
        groupMap.set(take.groupId, []);
      }
      groupMap.get(take.groupId)!.push(take);
    }

    for (const [groupId, groupTakes] of groupMap.entries()) {
      if (groupTakes.length > 1) {
        const selectedInGroup = groupTakes.filter((t) => t.isSelected);
        if (selectedInGroup.length > 1) {
          console.warn(
            `[Retake Deduplication Guard] Group ${groupId} had ${selectedInGroup.length} duplicate selected takes. Pruning earlier takes...`
          );
          // Keep only the last selected take (the final perfected take in voiceover workflows)
          selectedInGroup.slice(0, -1).forEach((t) => {
            t.isSelected = false;
            t.rejectionReason = "DUPLICATE_SUPERSEDED";
          });
        } else if (selectedInGroup.length === 0) {
          // If Gemini accidentally rejected all takes in a group, rescue the last take
          const lastTake = groupTakes[groupTakes.length - 1];
          lastTake.isSelected = true;
          lastTake.rejectionReason = null;
        }
      }
    }

    const totalGroups = new Set(takes.map((t) => t.groupId)).size;
    const selectedTakeCount = takes.filter((t) => t.isSelected).length;
    const rejectedTakeCount = takes.filter((t) => !t.isSelected).length;

    console.log(
      `[Gemini Retake Analyzer (${usedEngine})] Analyzed ${takes.length} takes: ${selectedTakeCount} kept, ${rejectedTakeCount} retakes eliminated.`
    );

    return {
      engine: usedEngine,
      takes,
      totalGroups,
      selectedTakeCount,
      rejectedTakeCount,
    };
  } catch (err: any) {
    console.error("[Gemini Retake Analyzer Error]:", err?.message || err);
    return null;
  }
}

/**
 * Safe local acoustic voiceover editor (Runs when no Gemini API key is configured or API fails).
 */
export function analyzeTakesLocally(
  speechSegments: SpeechSegment[]
): AnalysisOutput {
  const takes: SpokenTakeChunk[] = [];
  let currentGroupNumber = 1;
  let i = 0;

  while (i < speechSegments.length) {
    const current = speechSegments[i];

    // 1. Filter out isolated tiny noise blips (<0.45s) as mouth clicks, lip smacks, or breath noises
    if (current.durationSec < 0.45) {
      if (
        i + 1 < speechSegments.length &&
        speechSegments[i + 1].startTimeSec - current.endTimeSec < 1.0
      ) {
        takes.push({
          chunkId: `chunk-${current.segmentIndex}`,
          groupId: `fumble-${currentGroupNumber}`,
          takeIndex: 1,
          totalTakesInGroup: 2,
          startTimeSec: current.startTimeSec,
          endTimeSec: current.endTimeSec,
          durationSec: current.durationSec,
          transcript: `[Micro-Stammer / Click (${current.durationSec.toFixed(2)}s)]`,
          confidenceScore: 0.3,
          cadenceEnergyScore: 0.2,
          rejectionReason: "FALSE_START",
          isSelected: false,
        });
        i++;
        continue;
      } else {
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

    // 2. Check for clear aborted false start (<1.6s) followed immediately (<1.5s) by a full sentence (>=2.8s)
    if (current.durationSec < 1.6 && i + 1 < speechSegments.length) {
      const nextSeg = speechSegments[i + 1];
      const pauseGap = nextSeg.startTimeSec - current.endTimeSec;

      if (
        pauseGap < 1.5 &&
        nextSeg.durationSec >= 2.8 &&
        nextSeg.durationSec >= current.durationSec * 1.8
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

    // 3. Standalone independent sentence: Always preserved safely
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

  const totalGroups = new Set(takes.map((t) => t.groupId)).size;
  const selectedTakeCount = takes.filter((t) => t.isSelected).length;
  const rejectedTakeCount = takes.filter((t) => !t.isSelected).length;

  console.log(
    `[Local Retake Engine] Analyzed ${takes.length} takes: ${selectedTakeCount} kept, ${rejectedTakeCount} discarded.`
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
  userApiKey?: string,
  referenceScript?: string
): Promise<AnalysisOutput> {
  const activeKey = userApiKey || process.env.GEMINI_API_KEY;

  if (activeKey) {
    const geminiResult = await analyzeTakesWithGemini(
      filePath,
      speechSegments,
      activeKey,
      referenceScript
    );
    if (geminiResult) return geminiResult;
  }

  // Graceful local acoustic cluster fallback
  return analyzeTakesLocally(speechSegments);
}
