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

/**
 * Normalizes text for multi-language semantic and phonetic comparison.
 * Works seamlessly across Hindi (Devanagari), English, and Hinglish.
 */
function normalizeText(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ") // preserves all Unicode letters & digits
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Extracts unique word tokens from text.
 */
function getWordTokens(text: string): Set<string> {
  const words = normalizeText(text)
    .split(" ")
    .filter((w) => w.length > 1);
  return new Set(words);
}

/**
 * Calculates similarity between two spoken transcripts.
 * Combines Jaccard token overlap and subset containment (for aborted false starts).
 */
function calculateTranscriptSimilarity(textA: string, textB: string): number {
  const setA = getWordTokens(textA);
  const setB = getWordTokens(textB);
  if (setA.size === 0 || setB.size === 0) return 0;

  let intersectionCount = 0;
  for (const word of setA) {
    if (setB.has(word)) intersectionCount++;
  }

  // Jaccard similarity: intersection / union
  const unionCount = setA.size + setB.size - intersectionCount;
  const jaccard = unionCount > 0 ? intersectionCount / unionCount : 0;

  // Containment ratio: if textA is an aborted start of textB or vice-versa
  const minSize = Math.min(setA.size, setB.size);
  const containment = minSize > 0 ? intersectionCount / minSize : 0;

  // If one take is heavily contained in the other (e.g. 70%+ of words match), it's a retake
  return Math.max(jaccard, containment >= 0.7 ? 0.75 : jaccard);
}

/**
 * Deterministic Semantic Deduplication Engine:
 * Compares actual spoken words across takes, groups identical/repeated sentences,
 * keeps only the single best take, and prunes earlier fumbles and superseded attempts.
 */
export function deduplicateTakesByTranscript(
  takes: SpokenTakeChunk[],
  referenceScript?: string
): SpokenTakeChunk[] {
  const hasScript = Boolean(referenceScript && referenceScript.trim());
  let currentGroupNum = 1;

  // Step A: If reference script provided, align takes directly to script sentences
  if (hasScript) {
    const scriptSentences = referenceScript!
      .split(/[\n।\.\?\!]+/)
      .map((s) => s.trim())
      .filter((s) => s.length > 3);

    console.log(
      `[Transcript Deduplicator] Aligning ${takes.length} spoken takes against ${scriptSentences.length} script sentences...`
    );

    // Track which takes belong to each script sentence
    const scriptMatches = new Map<number, number[]>(); // scriptIndex -> take indices
    const matchedTakeIndices = new Set<number>();

    scriptSentences.forEach((sentence, sIdx) => {
      takes.forEach((take, tIdx) => {
        if (!take.transcript) return;
        const sim = calculateTranscriptSimilarity(sentence, take.transcript);
        if (sim >= 0.4) {
          if (!scriptMatches.has(sIdx)) {
            scriptMatches.set(sIdx, []);
          }
          scriptMatches.get(sIdx)!.push(tIdx);
          matchedTakeIndices.add(tIdx);
        }
      });
    });

    // For each script sentence with multiple takes, keep ONLY the single best take
    scriptMatches.forEach((takeIndices, sIdx) => {
      const groupId = `script-sentence-${sIdx + 1}`;
      const matchingTakes = takeIndices.map((idx) => takes[idx]);

      if (matchingTakes.length > 1) {
        console.log(
          `[Script Matcher] Script sentence #${sIdx + 1} has ${matchingTakes.length} takes. Pruning duplicates...`
        );
        // Find best take (longest duration or highest confidence / last attempt)
        let bestIdx = takeIndices[takeIndices.length - 1]; // YouTube creators usually keep the final take
        let maxScore = -1;

        takeIndices.forEach((tIdx) => {
          const t = takes[tIdx];
          const score = t.durationSec * (t.confidenceScore || 0.9);
          if (score > maxScore) {
            maxScore = score;
            bestIdx = tIdx;
          }
        });

        takeIndices.forEach((tIdx, takePos) => {
          const t = takes[tIdx];
          t.groupId = groupId;
          t.takeIndex = takePos + 1;
          t.totalTakesInGroup = takeIndices.length;

          if (tIdx === bestIdx) {
            t.isSelected = true;
            t.rejectionReason = null;
          } else {
            t.isSelected = false;
            t.rejectionReason = "DUPLICATE_SUPERSEDED";
          }
        });
      } else if (matchingTakes.length === 1) {
        const t = takes[takeIndices[0]];
        t.groupId = groupId;
        t.takeIndex = 1;
        t.totalTakesInGroup = 1;
        t.isSelected = true;
        t.rejectionReason = null;
      }
    });
  }

  // Step B: Sliding-window voiceover deduplication for all takes (or takes without script)
  // Creators typically repeat a line immediately or within 1-5 subsequent takes
  const LOOKAHEAD = 6;
  for (let i = 0; i < takes.length; i++) {
    const currentTake = takes[i];
    if (!currentTake.isSelected) continue; // already rejected

    const duplicateIndices: number[] = [i];
    const windowEnd = Math.min(takes.length, i + LOOKAHEAD + 1);

    for (let j = i + 1; j < windowEnd; j++) {
      const candidateTake = takes[j];
      const similarity = calculateTranscriptSimilarity(
        currentTake.transcript,
        candidateTake.transcript
      );

      // If word similarity is >= 50%, they are retakes of the exact same line!
      if (similarity >= 0.5) {
        duplicateIndices.push(j);
      }
    }

    if (duplicateIndices.length > 1) {
      const groupId = `retake-cluster-${currentGroupNum++}`;
      console.log(
        `[Transcript Deduplicator] Found cluster of ${duplicateIndices.length} duplicate takes: ${duplicateIndices.join(", ")}`
      );

      // In YouTube voiceovers, the final complete delivery is almost always the winner
      // Select the last take with full delivery duration, reject all earlier attempts
      const winnerIdx = duplicateIndices[duplicateIndices.length - 1];

      duplicateIndices.forEach((idx, pos) => {
        const t = takes[idx];
        t.groupId = groupId;
        t.takeIndex = pos + 1;
        t.totalTakesInGroup = duplicateIndices.length;

        if (idx === winnerIdx) {
          t.isSelected = true;
          t.rejectionReason = null;
        } else {
          t.isSelected = false;
          t.rejectionReason = "DUPLICATE_SUPERSEDED";
        }
      });
    }
  }

  // Step C: Absolute Safety Deduplication Guard:
  // Enforce that within ANY groupId, exactly 1 take can be isSelected: true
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
          `[Deduplication Guard] Group ${groupId} had ${selectedInGroup.length} duplicate selected takes. Pruning earlier takes...`
        );
        // Keep ONLY the last selected take
        selectedInGroup.slice(0, -1).forEach((t) => {
          t.isSelected = false;
          t.rejectionReason = "DUPLICATE_SUPERSEDED";
        });
      } else if (selectedInGroup.length === 0) {
        // If all takes were rejected by mistake, preserve the final take
        const lastTake = groupTakes[groupTakes.length - 1];
        lastTake.isSelected = true;
        lastTake.rejectionReason = null;
      }
    }
  }

  return takes;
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
2. Transcribe EXACTLY what was spoken in each segment in the 'transcript' field (Hindi, English, or Hinglish).
3. If a sentence was attempted multiple times (due to stumbles, fumbles, or retakes):
   - Group all attempts under the same groupId (e.g. "group-1").
   - ONLY KEEP THE SINGLE BEST, FINAL, CLEANEST TAKE: isSelected: true, rejectionReason: null.
   - REJECT all earlier attempts and superseded retakes: isSelected: false, rejectionReason: "DUPLICATE_SUPERSEDED".
   - CRITICAL: If a line was spoken 4 times, exactly 1 take must be isSelected: true and the other 3 MUST be isSelected: false!
4. If a segment is an outtake, cough, laugh, or noise: mark isSelected: false, rejectionReason: "LOW_ENERGY_MUMBLE".
`
      : `\nCRITICAL VOICEOVER RETAKE & DEDUPLICATION RULES:
1. Creators stumble, stutter, or repeat the same line multiple times during YouTube voiceover recordings.
2. Transcribe EXACTLY what was spoken in each segment in the 'transcript' field (Hindi, English, or Hinglish).
3. Whenever the speaker repeats a line, restarts a phrase, or does multiple takes of a sentence:
   - Group all attempts together under the same groupId (e.g. "group-1").
   - ONLY KEEP THE SINGLE BEST, FINAL TAKE: isSelected: true, rejectionReason: null.
   - REJECT ALL earlier attempts, false starts, and duplicate retakes: isSelected: false, rejectionReason: "DUPLICATE_SUPERSEDED".
   - CRITICAL: If a line was spoken 4 times, exactly 1 take must be isSelected: true and the other 3 MUST be isSelected: false!
4. If a segment is a mouth click, tongue smack, or breath fumble: set isSelected: false, rejectionReason: "LOW_ENERGY_MUMBLE".
5. If a segment is a unique standalone sentence that was not repeated: set isSelected: true, rejectionReason: null.
`;

    const prompt = `You are a master professional audio voiceover auto-editor.
I have an audio recording with the following spoken intervals (silences already trimmed):
${segmentsPrompt}
${scriptSection}

Return STRICTLY a JSON array of objects without markdown code fences:
[
  {
    "segmentIndex": 1,
    "groupId": "group-1",
    "takeIndex": 1,
    "totalTakesInGroup": 2,
    "transcript": "exact spoken words here",
    "rejectionReason": "DUPLICATE_SUPERSEDED",
    "isSelected": false
  },
  {
    "segmentIndex": 2,
    "groupId": "group-1",
    "takeIndex": 2,
    "totalTakesInGroup": 2,
    "transcript": "exact spoken words here",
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
        response_format: { type: "array" },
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

    // Initial mapping of segments to take objects
    let takes: SpokenTakeChunk[] = speechSegments.map((seg, idx) => {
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

    // RUN DETERMINISTIC TRANSCRIPT DEDUPLICATION:
    // Compares actual spoken words across takes, groups identical/repeated sentences,
    // and strictly prunes all duplicate retakes!
    takes = deduplicateTakesByTranscript(takes, referenceScript);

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
