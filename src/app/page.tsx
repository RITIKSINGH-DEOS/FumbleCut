"use client";

import React, { useState, useEffect, useRef } from "react";
import { Header } from "@/components/layout/header";
import { ApiKeyModal } from "@/components/settings/api-key-modal";
import { AudioDropzone } from "@/components/audio/audio-dropzone";
import { FinalMasterPlayer } from "@/components/audio/final-master-player";
import { optimizeAudioForAnalysis } from "@/lib/audio-optimizer";
import { stitchAudioInBrowser } from "@/lib/client-audio-stitcher";
import { removeNoiseInBrowser, type DenoiseResult, type NoiseProfile } from "@/lib/noise-remover";
import { NoiseMasterPlayer } from "@/components/audio/noise-master-player";
import type { FeatureMode, PauseSensitivity } from "@/components/audio/audio-dropzone";
import type { AudioMetadata, SpokenTakeChunk } from "@/types/acoustic";
import {
  Sparkles,
  Loader2,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  RotateCcw,
  VolumeX,
  Clock,
  FileText,
} from "lucide-react";
import { formatBytes, formatSecondsToTimestamp } from "@/lib/utils";

interface CompilationOutput {
  cleanWavUrl: string;
  cleanMp3Url: string;
  finalDurationSec: number;
  timeSavedSec: number;
  originalDurationSec: number;
  selectedTakeCount: number;
}

interface AnalysisSummary {
  totalTakes: number;
  selectedCount: number;
  droppedCount: number;
  engine: string;
  allTakes: SpokenTakeChunk[];
}

async function safeFetchJson<T = any>(res: Response, fallbackError: string): Promise<T> {
  if (!res.ok) {
    if (res.status === 413) {
      throw new Error(
        "File size exceeds serverless limits. Automatic proxy compression will ensure it stays under 4.5 MB."
      );
    }
    const text = await res.text();
    try {
      const data = JSON.parse(text);
      throw new Error(data.error || fallbackError);
    } catch (e: any) {
      if (e.message && !e.message.startsWith("Unexpected token") && !e.message.includes("JSON")) {
        throw e;
      }
      if (text.includes("500") && text.includes("Internal Server Error")) {
        throw new Error("Server temporary error (500). Please retry in a moment.");
      }
      throw new Error(text.slice(0, 150).trim() || `${fallbackError} (Status: ${res.status})`);
    }
  }
  return res.json();
}

export default function HomePage() {
  const [apiKey, setApiKey] = useState("");
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isPromptOnUpload, setIsPromptOnUpload] = useState(false);
  const [pendingFile, setPendingFile] = useState<File | null>(null);

  // 3 Distinct Feature Modes: "noise" | "pauses" | "retakes"
  const [activeTab, setActiveTab] = useState<FeatureMode>("noise");
  const [noiseProfile, setNoiseProfile] = useState<NoiseProfile>("studio");
  const [denoiseResult, setDenoiseResult] = useState<DenoiseResult | null>(null);

  // Cadence Gap preset (Shorts 140ms, YouTube 280ms, Podcast 420ms)
  const [gapMs, setGapMs] = useState(280);
  const [pauseSensitivity, setPauseSensitivity] = useState<PauseSensitivity>("balanced");
  const [referenceScript, setReferenceScript] = useState<string>("");

  // 1-Click Processing State
  const [isProcessing, setIsProcessing] = useState(false);
  const [processingStep, setProcessingStep] = useState<string>("");
  const [uploadError, setUploadError] = useState<string | null>(null);

  // Final Output State
  const [compilationResult, setCompilationResult] = useState<CompilationOutput | null>(null);
  const [analysisSummary, setAnalysisSummary] = useState<AnalysisSummary | null>(null);
  const [showCutDetails, setShowCutDetails] = useState(false);

  const finalPlayerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const saved = localStorage.getItem("fumblecut_gemini_key");
    if (saved) setApiKey(saved);
  }, []);

  const handleSaveApiKey = (key: string) => {
    setApiKey(key);
    if (key) {
      localStorage.setItem("fumblecut_gemini_key", key);
    } else {
      localStorage.removeItem("fumblecut_gemini_key");
    }
  };

  /**
   * Dedicated Noise Removal Execution:
   * 32-bit floating point DSP filter runs directly in-browser in ~1s.
   */
  const executeNoiseRemoval = async (file: File) => {
    setIsProcessing(true);
    setUploadError(null);
    setDenoiseResult(null);

    try {
      setProcessingStep("Removing background noise & AC hum via 32-bit DSP...");
      const result = await removeNoiseInBrowser(file, noiseProfile, (msg) =>
        setProcessingStep(msg)
      );
      setDenoiseResult(result);
    } catch (err: any) {
      setUploadError(err?.message || "Noise removal failed. Please check audio file.");
    } finally {
      setIsProcessing(false);
      setProcessingStep("");
    }
  };

  const handleFileSelected = (file: File) => {
    if (activeTab === "noise") {
      executeNoiseRemoval(file);
      return;
    }
    if (activeTab === "retakes" && !apiKey) {
      setPendingFile(file);
      setIsPromptOnUpload(true);
      setIsSettingsOpen(true);
      return;
    }
    executeAudioPipeline(file, apiKey);
  };

  const handleSaveKeyAndProceed = (newKey: string) => {
    handleSaveApiKey(newKey);
    setIsPromptOnUpload(false);
    if (pendingFile) {
      const fileToRun = pendingFile;
      setPendingFile(null);
      executeAudioPipeline(fileToRun, newKey);
    }
  };

  const handleProceedWithoutKey = () => {
    setIsPromptOnUpload(false);
    setIsSettingsOpen(false);
    if (pendingFile) {
      const fileToRun = pendingFile;
      setPendingFile(null);
      executeAudioPipeline(fileToRun, "");
    }
  };

  /**
   * 1-Click Auto-Clean Pipeline:
   * Uploads raw audio -> trims silences naturally -> selects best takes with Gemini AI -> stitches master with crossfading.
   */
  const executeAudioPipeline = async (file: File, keyToUse: string) => {
    setIsProcessing(true);
    setUploadError(null);
    setCompilationResult(null);
    setAnalysisSummary(null);

    try {
      // Step 1: Pre-optimize oversized audio in-browser if needed
      setProcessingStep("Checking audio payload & optimizing for AI analysis...");
      const optResult = await optimizeAudioForAnalysis(file, (msg) => setProcessingStep(msg));
      const fileToUpload = optResult.file;
      const originalDuration = optResult.originalDurationSec;

      // Step 2: Ingest audio proxy for serverless analysis
      setProcessingStep(
        optResult.isProxy
          ? `Uploading AI analysis proxy (${optResult.proxySizeMb} MB)...`
          : "Ingesting voiceover & extracting acoustic timeline..."
      );
      const uploadFormData = new FormData();
      uploadFormData.append("file", fileToUpload);
      if (originalDuration > 0) {
        uploadFormData.append("durationSec", originalDuration.toString());
      }
      uploadFormData.append("originalFileName", file.name);

      const uploadRes = await fetch("/api/upload", {
        method: "POST",
        body: uploadFormData,
      });
      const uploadData = await safeFetchJson(uploadRes, "Upload failed.");
      const fileId = uploadData.metadata.fileId;
      const rawDuration = originalDuration > 0 ? originalDuration : uploadData.metadata.durationSec;

      // Step 3: Detect silences & process takes based on active feature mode
      setProcessingStep(
        activeTab === "pauses"
          ? `Detecting pauses & aligning voiceover to ${gapMs}ms pacing...`
          : keyToUse
          ? "Gemini AI transcribing speech & eliminating duplicate retakes..."
          : "Analyzing pauses & removing mouth clicks with Safe Acoustic Engine..."
      );
      const analyzeFormData = new FormData();
      analyzeFormData.append("fileId", fileId);
      analyzeFormData.append("file", fileToUpload);
      analyzeFormData.append("mode", activeTab);
      analyzeFormData.append("targetGapMs", gapMs.toString());
      analyzeFormData.append("pauseSensitivity", pauseSensitivity);
      if (rawDuration > 0) {
        analyzeFormData.append("durationSec", rawDuration.toString());
      }
      if (activeTab === "retakes" && keyToUse) {
        analyzeFormData.append("apiKey", keyToUse);
      }
      if (activeTab === "retakes" && referenceScript.trim()) {
        analyzeFormData.append("referenceScript", referenceScript.trim());
      }

      const analyzeRes = await fetch("/api/analyze", {
        method: "POST",
        body: analyzeFormData,
      });
      const analyzeData = await safeFetchJson(analyzeRes, "Acoustic analysis failed.");

      const allTakes: SpokenTakeChunk[] = analyzeData.takes || [];
      const selectedTakes = allTakes.filter((t) => t.isSelected);

      if (selectedTakes.length === 0) {
        throw new Error("No speech segments detected in the audio file.");
      }

      // Step 4: Assemble lossless studio master directly from original audio
      setProcessingStep(
        `Assembling lossless studio master with ${gapMs}ms pacing directly from original audio...`
      );

      let finalResult: CompilationOutput;
      try {
        // Fast path: Web Audio API renders directly from the user's ORIGINAL file with zero recompression
        const clientStitch = await stitchAudioInBrowser(file, selectedTakes, gapMs);
        finalResult = {
          cleanWavUrl: clientStitch.cleanWavUrl,
          cleanMp3Url: clientStitch.cleanMp3Url,
          finalDurationSec: clientStitch.finalDurationSec,
          timeSavedSec: clientStitch.timeSavedSec,
          originalDurationSec: clientStitch.originalDurationSec || rawDuration,
          selectedTakeCount: clientStitch.selectedTakeCount,
        };
      } catch (stitchErr) {
        console.warn("Client-side stitch fallback to server compile:", stitchErr);
        const compileFormData = new FormData();
        compileFormData.append("fileId", fileId);
        compileFormData.append("targetGapMs", gapMs.toString());
        compileFormData.append("takes", JSON.stringify(selectedTakes));
        compileFormData.append("file", fileToUpload);

        const compileRes = await fetch("/api/compile", {
          method: "POST",
          body: compileFormData,
        });
        const compileData = await safeFetchJson(compileRes, "Audio compilation failed.");
        finalResult = compileData.result;
      }

      setCompilationResult({
        ...finalResult,
        originalDurationSec: rawDuration,
        timeSavedSec: Math.max(0, Math.round((rawDuration - finalResult.finalDurationSec) * 100) / 100),
      });

      setAnalysisSummary({
        totalTakes: allTakes.length,
        selectedCount: selectedTakes.length,
        droppedCount: allTakes.length - selectedTakes.length,
        engine: analyzeData.analysis?.engine || (keyToUse ? "gemini-2.0-flash" : "safe-acoustic"),
        allTakes,
      });

      setTimeout(() => {
        finalPlayerRef.current?.scrollIntoView({ behavior: "smooth" });
      }, 150);
    } catch (err: any) {
      setUploadError(err?.message || "An unexpected error occurred during audio processing.");
    } finally {
      setIsProcessing(false);
      setProcessingStep("");
    }
  };

  const handleReset = () => {
    setCompilationResult(null);
    setDenoiseResult(null);
    setAnalysisSummary(null);
    setUploadError(null);
    setShowCutDetails(false);
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#030612] text-slate-100 relative overflow-hidden">
      {/* High-Intensity Vibrant Bolt.new Electric Blue Glow Layer */}
      <div className="absolute top-[-100px] left-1/2 -translate-x-1/2 w-[900px] h-[550px] bg-gradient-to-b from-[#0066ff] via-[#0055ff] to-transparent opacity-80 blur-[100px] pointer-events-none rounded-full" />
      <div className="absolute top-[80px] left-1/2 -translate-x-1/2 w-[650px] h-[350px] bg-sky-400 opacity-40 blur-[80px] pointer-events-none rounded-full" />
      <div className="absolute top-[200px] left-1/2 -translate-x-1/2 w-[1200px] h-[700px] bg-[#0038e0] opacity-35 blur-[160px] pointer-events-none rounded-full" />

      <Header
        onOpenSettings={() => setIsSettingsOpen(true)}
        hasApiKey={Boolean(apiKey)}
      />

      <main className="flex-1 max-w-4xl w-full mx-auto px-4 sm:px-6 py-10 sm:py-16 relative z-10">
        {/* Bolt-style 3 Feature Tabs Switcher - Strictly Equal Width & Height Grid with Smooth Sliding Pill */}
        {!isProcessing && !compilationResult && !denoiseResult && (
          <div className="relative grid grid-cols-3 p-1.5 rounded-2xl bg-[#090e1c]/90 border border-white/[0.08] max-w-lg mx-auto mb-8 shadow-lg backdrop-blur-xl">
            {/* Smooth Sliding Pill Indicator */}
            <div
              className="absolute top-1.5 bottom-1.5 rounded-xl bg-bolt-600 shadow-[0_0_24px_rgba(37,99,235,0.6)] transition-transform duration-300 ease-[cubic-bezier(0.2,0.8,0.2,1)] pointer-events-none"
              style={{
                width: "calc((100% - 12px) / 3)",
                left: "6px",
                transform:
                  activeTab === "noise"
                    ? "translateX(0%)"
                    : activeTab === "pauses"
                    ? "translateX(100%)"
                    : "translateX(200%)",
              }}
            />

            <button
              type="button"
              onClick={() => {
                setActiveTab("noise");
                setUploadError(null);
              }}
              className={`relative z-10 flex items-center justify-center gap-1.5 h-11 px-2 sm:px-3 rounded-xl text-xs sm:text-sm font-semibold transition-colors duration-250 cursor-pointer ${
                activeTab === "noise"
                  ? "text-white"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              <VolumeX className="w-4 h-4 shrink-0 transition-transform duration-200" />
              <span className="truncate">1. Noise</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setActiveTab("pauses");
                setUploadError(null);
              }}
              className={`relative z-10 flex items-center justify-center gap-1.5 h-11 px-2 sm:px-3 rounded-xl text-xs sm:text-sm font-semibold transition-colors duration-250 cursor-pointer ${
                activeTab === "pauses"
                  ? "text-white"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              <Clock className="w-4 h-4 shrink-0 transition-transform duration-200" />
              <span className="truncate">2. Pauses</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setActiveTab("retakes");
                setUploadError(null);
              }}
              className={`relative z-10 flex items-center justify-center gap-1.5 h-11 px-2 sm:px-3 rounded-xl text-xs sm:text-sm font-semibold transition-colors duration-250 cursor-pointer ${
                activeTab === "retakes"
                  ? "text-white"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              <Sparkles className="w-4 h-4 shrink-0 transition-transform duration-200" />
              <span className="truncate">3. Retakes</span>
            </button>
          </div>
        )}

        {/* Bolt-style Hero Heading - Adapts to Current Feature Tab with Stable Height */}
        <div className="text-center max-w-2xl mx-auto mb-8 min-h-[96px] sm:min-h-[105px] flex flex-col justify-center">
          <h1 className="text-4xl sm:text-5xl font-extrabold tracking-tight text-white leading-tight transition-all duration-300">
            {activeTab === "noise"
              ? "Clean Noise & AC Hum"
              : activeTab === "pauses"
              ? "Tune Voiceover Pauses"
              : "Eliminate Retakes & Stumbles"}
          </h1>
          <p className="mt-3 text-sm sm:text-base text-slate-300 font-normal leading-relaxed transition-all duration-300">
            {activeTab === "noise"
              ? "Purge AC fan rumble, room hiss & mouth clicks with 32-bit floating point studio DSP."
              : activeTab === "pauses"
              ? "Trim dead air & match your speaking cadence for Shorts, YouTube, or Podcasts."
              : "Transcribe voiceovers & prune repeated takes and stumbles with Gemini AI."}
          </p>
        </div>

        {uploadError && (
          <div className="mb-6 p-4 rounded-2xl bg-rose-500/10 border border-rose-500/25 text-rose-300 text-xs text-center max-w-2xl mx-auto backdrop-blur-md">
            {uploadError}
          </div>
        )}

        {/* 1. Main Ingestion / Preset Selection Screen */}
        {!compilationResult && !denoiseResult && !isProcessing && (
          <>
            {activeTab === "retakes" && (
              <div className="max-w-2xl mx-auto mb-5 p-4 sm:p-5 rounded-3xl bg-[#090e1c]/90 border border-white/[0.08] shadow-lg backdrop-blur-xl space-y-2.5 animate-in fade-in duration-300">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <FileText className="w-4 h-4 text-bolt-400 shrink-0" />
                    <span className="text-xs font-semibold text-white">
                      Reference Script
                    </span>
                    <span className="text-[11px] text-slate-400 hidden sm:inline">
                      (Optional — for 100% Retake Accuracy)
                    </span>
                  </div>
                  {referenceScript.trim() ? (
                    <div className="flex items-center gap-2">
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 font-medium">
                        🎯 Script Match Active
                      </span>
                      <button
                        type="button"
                        onClick={() => setReferenceScript("")}
                        className="text-[11px] text-slate-400 hover:text-rose-400 transition cursor-pointer"
                      >
                        Clear
                      </button>
                    </div>
                  ) : (
                    <span className="text-[10px] text-slate-500 font-mono">
                      Hindi / English / Hinglish
                    </span>
                  )}
                </div>

                <textarea
                  value={referenceScript}
                  onChange={(e) => setReferenceScript(e.target.value)}
                  placeholder="Paste your voiceover script or talking points here... Gemini AI will match your spoken takes against this script to eliminate all fumbles and retakes with pinpoint accuracy."
                  rows={3}
                  className="w-full p-3.5 rounded-2xl bg-[#060913] border border-white/[0.06] text-xs text-slate-200 placeholder-slate-500 focus:outline-none focus:border-bolt-500/60 focus:ring-1 focus:ring-bolt-500/40 resize-none font-sans leading-relaxed"
                />
              </div>
            )}

            <AudioDropzone
              mode={activeTab}
              onFileSelected={handleFileSelected}
              isUploading={isProcessing}
              selectedPresetMs={gapMs}
              onSelectPreset={setGapMs}
              selectedNoiseProfile={noiseProfile}
              onSelectNoiseProfile={setNoiseProfile}
              selectedPauseSensitivity={pauseSensitivity}
              onSelectPauseSensitivity={setPauseSensitivity}
            />
          </>
        )}

        {/* 2. Sleek High-Tech Processing Loader */}
        {isProcessing && (
          <div className="max-w-2xl mx-auto p-8 sm:p-10 rounded-3xl bg-[#090e1c]/90 border border-blue-500/30 shadow-[0_0_80px_rgba(0,102,255,0.4)] backdrop-blur-2xl text-center space-y-6 animate-in fade-in zoom-in-95 duration-300">
            <div className="relative w-16 h-16 mx-auto flex items-center justify-center">
              <div className="absolute inset-0 rounded-full bg-blue-500/20 animate-ping opacity-60" />
              <div className="w-16 h-16 rounded-full bg-gradient-to-tr from-blue-600 to-sky-400 flex items-center justify-center shadow-lg shadow-blue-500/50">
                <Sparkles className="w-8 h-8 text-white animate-pulse" />
              </div>
            </div>

            <div>
              <h3 className="text-lg sm:text-xl font-bold text-white tracking-tight">
                Auto-Editing Your Voiceover
              </h3>
              <p className="text-xs sm:text-sm text-blue-300/90 font-medium mt-2 animate-pulse">
                {processingStep || "Analyzing speech & trimming dead air..."}
              </p>
            </div>

            <div className="pt-2">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/[0.04] border border-white/[0.08] text-[11px] text-slate-400">
                <Loader2 className="w-3.5 h-3.5 animate-spin text-bolt-400" />
                <span>Pruning fumbles • Selecting best takes • Crossfading</span>
              </div>
            </div>
          </div>
        )}

        {/* Dedicated Noise Removal Master Player Output */}
        {denoiseResult && (
          <NoiseMasterPlayer result={denoiseResult} onReset={handleReset} />
        )}

        {/* 3. Direct Final Clean Master Output */}
        {compilationResult && (
          <div ref={finalPlayerRef} className="space-y-6 animate-in fade-in duration-300">
            {/* Top Summary Banner */}
            <div className="p-4 sm:p-5 rounded-3xl bg-[#0b101e]/90 border border-blue-500/30 shadow-[0_0_50px_rgba(0,102,255,0.25)] flex flex-wrap items-center justify-between gap-4 backdrop-blur-xl">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-400 shrink-0">
                  <CheckCircle2 className="w-5 h-5" />
                </div>
                <div>
                  <h4 className="text-sm font-bold text-white flex items-center gap-2">
                    <span>
                      {activeTab === "pauses"
                        ? `Pauses Trimmed & Paced (${gapMs}ms)`
                        : "Voiceover Cleaned & Mastered"}
                    </span>
                    <span className="text-[10px] font-semibold uppercase px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                      100% Ready
                    </span>
                  </h4>
                  <p className="text-xs text-slate-400 mt-0.5">
                    {activeTab === "pauses"
                      ? `Saved ${compilationResult.timeSavedSec}s of dead air • 100% of spoken words preserved (${compilationResult.selectedTakeCount} phrases)`
                      : `${analysisSummary?.droppedCount || 0} fumbles & dead-air intervals pruned • ${compilationResult.selectedTakeCount} best takes stitched seamlessly`}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={handleReset}
                className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] text-xs font-semibold text-slate-200 hover:text-white transition-all border border-white/[0.08]"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Clean Another Voiceover</span>
              </button>
            </div>

            {/* Master Audio Player Component */}
            <FinalMasterPlayer
              cleanWavUrl={compilationResult.cleanWavUrl}
              cleanMp3Url={compilationResult.cleanMp3Url}
              finalDurationSec={compilationResult.finalDurationSec}
              timeSavedSec={compilationResult.timeSavedSec}
              originalDurationSec={compilationResult.originalDurationSec}
              selectedTakeCount={compilationResult.selectedTakeCount}
              gapMs={gapMs}
            />

            {/* Optional Collapsed Cut Breakdown Accordion */}
            {analysisSummary && (
              <div className="rounded-2xl border border-white/[0.08] bg-[#090e1c]/60 overflow-hidden">
                <button
                  type="button"
                  onClick={() => setShowCutDetails(!showCutDetails)}
                  className="w-full px-5 py-3.5 flex items-center justify-between text-xs text-slate-300 hover:text-white hover:bg-white/[0.03] transition-colors"
                >
                  <span className="font-semibold flex items-center gap-2">
                    <Sparkles className="w-3.5 h-3.5 text-bolt-400" />
                    <span>Cut Details: {analysisSummary.selectedCount} takes kept, {analysisSummary.droppedCount} retakes eliminated</span>
                  </span>
                  <span className="flex items-center gap-1 text-[11px] text-slate-400">
                    {showCutDetails ? "Hide" : "View"}
                    {showCutDetails ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                  </span>
                </button>

                {showCutDetails && (
                  <div className="p-4 border-t border-white/[0.06] max-h-72 overflow-y-auto space-y-2">
                    {analysisSummary.allTakes.map((take) => (
                      <div
                        key={take.chunkId}
                        className={`p-3 rounded-xl border flex items-center justify-between text-xs ${
                          take.isSelected
                            ? "bg-emerald-500/[0.06] border-emerald-500/25 text-emerald-200"
                            : "bg-rose-500/[0.06] border-rose-500/25 text-rose-300/80"
                        }`}
                      >
                        <div className="flex items-center gap-2.5 truncate">
                          <span
                            className={`w-2 h-2 rounded-full shrink-0 ${
                              take.isSelected ? "bg-emerald-400" : "bg-rose-400"
                            }`}
                          />
                          <span className="font-mono text-[11px] text-slate-400">
                            {formatSecondsToTimestamp(take.startTimeSec)} - {formatSecondsToTimestamp(take.endTimeSec)}
                          </span>
                          <span className="truncate">{take.transcript || `Take #${take.takeIndex}`}</span>
                        </div>
                        <span className="text-[10px] font-semibold uppercase px-2 py-0.5 rounded-full shrink-0 ml-2 bg-white/[0.05]">
                          {take.isSelected ? "Kept Best Take" : take.rejectionReason || "Pruned"}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </main>

      <ApiKeyModal
        isOpen={isSettingsOpen}
        onClose={() => {
          setIsSettingsOpen(false);
          setIsPromptOnUpload(false);
        }}
        apiKey={apiKey}
        onSaveApiKey={handleSaveKeyAndProceed}
        onProceedWithoutKey={handleProceedWithoutKey}
        isPromptOnUpload={isPromptOnUpload}
      />
    </div>
  );
}
