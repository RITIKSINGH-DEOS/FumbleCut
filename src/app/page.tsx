"use client";

import React, { useState, useRef } from "react";
import { Header } from "@/components/layout/header";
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
    const contentType = res.headers.get("content-type") || "";
    if (contentType.includes("application/json")) {
      const errorJson = await res.json().catch(() => ({}));
      throw new Error(errorJson.error || errorJson.message || fallbackError);
    } else {
      const text = await res.text().catch(() => "");
      if (text.includes("ENAMETOOLONG") || text.includes("Payload Too Large")) {
        throw new Error("File payload too large. Please use an audio file under 50 MB.");
      }
      if (text.includes("Internal Server Error")) {
        throw new Error("Server temporary error (500). Please retry in a moment.");
      }
      throw new Error(text.slice(0, 150).trim() || `${fallbackError} (Status: ${res.status})`);
    }
  }
  return res.json();
}

export default function HomePage() {
  // 2 Distinct Feature Modes: "noise" | "pauses"
  const [activeTab, setActiveTab] = useState<FeatureMode>("noise");
  const [noiseProfile, setNoiseProfile] = useState<NoiseProfile>("studio");
  const [denoiseResult, setDenoiseResult] = useState<DenoiseResult | null>(null);

  // Cadence Gap preset (Shorts 140ms, YouTube 280ms, Podcast 420ms)
  const [gapMs, setGapMs] = useState(280);
  const [pauseSensitivity, setPauseSensitivity] = useState<PauseSensitivity>("balanced");

  // 1-Click Processing State
  const [isProcessing, setIsProcessing] = useState(false);
  const [processingStep, setProcessingStep] = useState<string>("");
  const [uploadError, setUploadError] = useState<string | null>(null);

  // Final Output State
  const [compilationResult, setCompilationResult] = useState<CompilationOutput | null>(null);
  const [analysisSummary, setAnalysisSummary] = useState<AnalysisSummary | null>(null);
  const [showCutDetails, setShowCutDetails] = useState(false);

  const finalPlayerRef = useRef<HTMLDivElement>(null);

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
    } else {
      executeAudioPipeline(file);
    }
  };

  /**
   * 1-Click Auto-Clean Pipeline for Pauses & Dead Air:
   * Uploads raw audio -> trims silences naturally -> stitches master with natural cadence crossfading.
   */
  const executeAudioPipeline = async (file: File) => {
    setIsProcessing(true);
    setUploadError(null);
    setCompilationResult(null);
    setAnalysisSummary(null);

    try {
      // Step 1: Pre-optimize oversized audio in-browser if needed
      setProcessingStep("Checking audio payload & optimizing for analysis...");
      const optResult = await optimizeAudioForAnalysis(file, (msg) => setProcessingStep(msg));
      const fileToUpload = optResult.file;
      const originalDuration = optResult.originalDurationSec;

      // Step 2: Ingest audio proxy for acoustic timeline extraction
      setProcessingStep(
        optResult.isProxy
          ? `Uploading audio proxy (${optResult.proxySizeMb} MB)...`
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

      // Step 3: Detect silences & process cadence
      setProcessingStep(`Detecting pauses & aligning voiceover to ${gapMs}ms pacing...`);
      const analyzeFormData = new FormData();
      analyzeFormData.append("fileId", fileId);
      analyzeFormData.append("file", fileToUpload);
      analyzeFormData.append("mode", "pauses");
      analyzeFormData.append("targetGapMs", gapMs.toString());
      analyzeFormData.append("pauseSensitivity", pauseSensitivity);
      if (rawDuration > 0) {
        analyzeFormData.append("durationSec", rawDuration.toString());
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

      setCompilationResult(finalResult);
      setAnalysisSummary({
        totalTakes: allTakes.length,
        selectedCount: selectedTakes.length,
        droppedCount: allTakes.length - selectedTakes.length,
        engine: analyzeData.analysis?.engine || "cadence-pause-engine",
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

      <Header />

      <main className="flex-1 max-w-4xl w-full mx-auto px-4 sm:px-6 py-10 sm:py-16 relative z-10">
        {/* Bolt-style 2 Feature Tabs Switcher - Strictly Equal Width Grid with Smooth Sliding Pill */}
        {!isProcessing && !compilationResult && !denoiseResult && (
          <div className="relative grid grid-cols-2 p-1.5 rounded-2xl bg-[#090e1c]/90 border border-white/[0.08] max-w-sm mx-auto mb-8 shadow-lg backdrop-blur-xl">
            {/* Smooth Sliding Pill Indicator */}
            <div
              className="absolute top-1.5 bottom-1.5 rounded-xl bg-bolt-600 shadow-[0_0_24px_rgba(37,99,235,0.6)] transition-transform duration-300 ease-[cubic-bezier(0.2,0.8,0.2,1)] pointer-events-none"
              style={{
                width: "calc((100% - 12px) / 2)",
                left: "6px",
                transform:
                  activeTab === "noise"
                    ? "translateX(0%)"
                    : "translateX(100%)",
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
          </div>
        )}

        {/* Bolt-style Hero Heading - Adapts to Current Feature Tab with Stable Height */}
        <div className="text-center max-w-2xl mx-auto mb-8 min-h-[96px] sm:min-h-[105px] flex flex-col justify-center">
          <h1 className="text-4xl sm:text-5xl font-extrabold tracking-tight text-white leading-tight transition-all duration-300">
            {activeTab === "noise"
              ? "Clean Noise & AC Hum"
              : "Tune Voiceover Pauses"}
          </h1>
          <p className="mt-3 text-sm sm:text-base text-slate-300 font-normal leading-relaxed transition-all duration-300">
            {activeTab === "noise"
              ? "Purge AC fan rumble, room hiss & mouth clicks with 32-bit floating point studio DSP."
              : "Trim dead air & match your speaking cadence for Shorts, YouTube, or Podcasts."}
          </p>
        </div>

        {uploadError && (
          <div className="mb-6 p-4 rounded-2xl bg-rose-500/10 border border-rose-500/25 text-rose-300 text-xs text-center max-w-2xl mx-auto backdrop-blur-md">
            {uploadError}
          </div>
        )}

        {/* 1. Main Ingestion / Preset Selection Screen */}
        {!compilationResult && !denoiseResult && !isProcessing && (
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
        )}

        {/* 2. Sleek High-Tech Processing Loader */}
        {isProcessing && (
          <div className="flex flex-col items-center justify-center p-12 rounded-3xl bg-[#090e1c]/80 border border-white/[0.08] shadow-2xl backdrop-blur-xl animate-in fade-in zoom-in-95 duration-300 max-w-md mx-auto">
            <div className="relative mb-6">
              <div className="w-16 h-16 rounded-full border-2 border-bolt-500/20 border-t-bolt-400 animate-spin" />
              <div className="absolute inset-0 flex items-center justify-center">
                {activeTab === "noise" ? (
                  <VolumeX className="w-6 h-6 text-bolt-400 animate-pulse" />
                ) : (
                  <Clock className="w-6 h-6 text-bolt-400 animate-pulse" />
                )}
              </div>
            </div>
            <h3 className="text-lg font-bold text-white mb-2">
              {activeTab === "noise" ? "Studio Spectral Denoising" : "Audio Cadence Processing"}
            </h3>
            <p className="text-xs text-slate-400 text-center font-mono animate-pulse min-h-[36px] flex items-center">
              {processingStep || "Processing audio timeline..."}
            </p>
            <div className="mt-6 flex items-center gap-2 text-[11px] text-slate-500">
              <span className="w-1.5 h-1.5 rounded-full bg-bolt-400 animate-ping" />
              <span>
                {activeTab === "noise"
                  ? "FFT Spectral Filter • Zero Artifacts"
                  : "Trimming Dead Air • Natural Crossfade"}
              </span>
            </div>
          </div>
        )}

        {/* 3A. Dedicated Denoise Audio Player Result */}
        {denoiseResult && !isProcessing && (
          <div ref={finalPlayerRef} className="space-y-6 animate-in fade-in duration-500">
            <NoiseMasterPlayer
              result={denoiseResult}
              onReset={handleReset}
            />
          </div>
        )}

        {/* 3B. Dedicated Pauses / Dead Air Master Player Result */}
        {compilationResult && !isProcessing && (
          <div ref={finalPlayerRef} className="space-y-6 animate-in fade-in duration-500">
            <FinalMasterPlayer
              cleanWavUrl={compilationResult.cleanWavUrl}
              cleanMp3Url={compilationResult.cleanMp3Url}
              finalDurationSec={compilationResult.finalDurationSec}
              timeSavedSec={compilationResult.timeSavedSec}
              originalDurationSec={compilationResult.originalDurationSec}
              selectedTakeCount={compilationResult.selectedTakeCount}
              gapMs={gapMs}
            />

            <div className="flex justify-center pt-2">
              <button
                type="button"
                onClick={handleReset}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] text-xs font-semibold text-slate-300 hover:text-white transition shadow-sm cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Process Another Audio File</span>
              </button>
            </div>

            {/* Inspect Cuts Dropdown */}
            {analysisSummary && analysisSummary.allTakes.length > 0 && (
              <div className="max-w-2xl mx-auto p-4 rounded-2xl bg-[#090e1c]/60 border border-white/[0.06] backdrop-blur-md">
                <button
                  type="button"
                  onClick={() => setShowCutDetails(!showCutDetails)}
                  className="w-full flex items-center justify-between text-xs text-slate-400 hover:text-white transition font-mono"
                >
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                    <span>Cut Details: {analysisSummary.selectedCount} segments kept, {analysisSummary.droppedCount} pauses trimmed</span>
                  </div>
                  {showCutDetails ? (
                    <ChevronUp className="w-4 h-4 text-slate-400" />
                  ) : (
                    <ChevronDown className="w-4 h-4 text-slate-400" />
                  )}
                </button>

                {showCutDetails && (
                  <div className="mt-3 pt-3 border-t border-white/[0.06] space-y-2 max-h-60 overflow-y-auto pr-1">
                    {analysisSummary.allTakes.map((take) => (
                      <div
                        key={take.chunkId}
                        className={`flex items-center justify-between p-2 rounded-xl text-xs ${
                          take.isSelected
                            ? "bg-emerald-500/10 border border-emerald-500/20 text-emerald-200"
                            : "bg-rose-500/10 border border-rose-500/20 text-rose-300 opacity-60 line-through"
                        }`}
                      >
                        <div className="flex items-center gap-2">
                          <span
                            className={`w-1.5 h-1.5 rounded-full ${
                              take.isSelected ? "bg-emerald-400" : "bg-rose-400"
                            }`}
                          />
                          <span className="font-mono text-[11px]">
                            {take.startTimeSec.toFixed(2)}s → {take.endTimeSec.toFixed(2)}s ({take.durationSec.toFixed(1)}s)
                          </span>
                        </div>
                        <span className="text-[10px] uppercase font-bold tracking-wider">
                          {take.isSelected ? "Kept Segment" : "Trimmed Silence"}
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
    </div>
  );
}
