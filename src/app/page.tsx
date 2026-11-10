"use client";

import React, { useState, useEffect, useRef } from "react";
import { Header } from "@/components/layout/header";
import { ApiKeyModal } from "@/components/settings/api-key-modal";
import { AudioDropzone } from "@/components/audio/audio-dropzone";
import { WaveformPlayer } from "@/components/audio/waveform-player";
import { SilenceMetricsCard } from "@/components/dashboard/silence-metrics-card";
import { TakesReviewGrid } from "@/components/dashboard/takes-review-grid";
import { GapPacingControl } from "@/components/dashboard/gap-pacing-control";
import { FinalMasterPlayer } from "@/components/audio/final-master-player";
import { optimizeAudioIfLarge } from "@/lib/audio-optimizer";
import type { AudioMetadata, SpokenTakeChunk } from "@/types/acoustic";
import type { SilenceDetectionResult } from "@/services/audio/silence-detector.service";
import type { AnalysisOutput } from "@/services/ai/gemini-retake-analyzer.service";
import { CheckCircle2, XCircle } from "lucide-react";

interface UploadedAudioState {
  metadata: AudioMetadata;
  audioUrl: string;
}

interface CompilationOutput {
  cleanWavUrl: string;
  cleanMp3Url: string;
  finalDurationSec: number;
  timeSavedSec: number;
  originalDurationSec: number;
  selectedTakeCount: number;
}

async function safeFetchJson<T = any>(res: Response, fallbackError: string): Promise<T> {
  if (!res.ok) {
    if (res.status === 413) {
      throw new Error(
        "File size exceeds Vercel Serverless 4.5 MB limit. Please upload an .mp3 or an audio file under 4.5 MB."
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
  const [isUploading, setIsUploading] = useState(false);
  const [audioState, setAudioState] = useState<UploadedAudioState | null>(null);
  const [rawFile, setRawFile] = useState<File | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [silenceResult, setSilenceResult] = useState<SilenceDetectionResult | null>(null);
  const [analysisResult, setAnalysisResult] = useState<AnalysisOutput | null>(null);
  const [takes, setTakes] = useState<SpokenTakeChunk[]>([]);

  const [gapMs, setGapMs] = useState(280);
  const [isCompiling, setIsCompiling] = useState(false);
  const [compilationResult, setCompilationResult] = useState<CompilationOutput | null>(null);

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

  const handleFileSelected = async (file: File) => {
    setIsUploading(true);
    setUploadError(null);
    setSilenceResult(null);
    setAnalysisResult(null);
    setTakes([]);
    setCompilationResult(null);

    try {
      // Step 1: Pre-optimize oversized audio in-browser to fit Vercel 4.5 MB serverless limit
      const fileToUpload = await optimizeAudioIfLarge(file);

      const formData = new FormData();
      formData.append("file", fileToUpload);

      const res = await fetch("/api/upload", {
        method: "POST",
        body: formData,
      });

      const data = await safeFetchJson(res, "Failed to upload audio file.");

      // In browser, create instant local blob URL for WaveSurfer to avoid 404 container mismatch
      const localAudioUrl = URL.createObjectURL(fileToUpload);

      setAudioState({
        metadata: data.metadata,
        audioUrl: localAudioUrl,
      });
      setRawFile(fileToUpload);
    } catch (err: any) {
      setUploadError(err?.message || "An unexpected error occurred during upload.");
    } finally {
      setIsUploading(false);
    }
  };

  const handleRunAnalysis = async () => {
    if (!audioState) return;
    setIsAnalyzing(true);
    setUploadError(null);

    try {
      const formData = new FormData();
      formData.append("fileId", audioState.metadata.fileId);
      if (rawFile) {
        formData.append("file", rawFile);
      }
      if (apiKey) {
        formData.append("apiKey", apiKey);
      }

      const res = await fetch("/api/analyze", {
        method: "POST",
        body: formData,
      });

      const data = await safeFetchJson(res, "Acoustic analysis failed.");

      setSilenceResult(data.silenceResult);
      setAnalysisResult(data.analysis);
      setTakes(data.takes || []);
    } catch (err: any) {
      setUploadError(err?.message || "Failed to execute silence and retake analysis.");
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleCompile = async () => {
    if (!audioState || takes.length === 0) return;
    setIsCompiling(true);
    setUploadError(null);

    try {
      const formData = new FormData();
      formData.append("fileId", audioState.metadata.fileId);
      formData.append("targetGapMs", gapMs.toString());
      formData.append("takes", JSON.stringify(takes));
      if (rawFile) {
        formData.append("file", rawFile);
      }

      const res = await fetch("/api/compile", {
        method: "POST",
        body: formData,
      });

      const data = await safeFetchJson(res, "Failed to compile audio master.");

      setCompilationResult(data.result);

      setTimeout(() => {
        finalPlayerRef.current?.scrollIntoView({ behavior: "smooth" });
      }, 150);
    } catch (err: any) {
      setUploadError(err?.message || "Failed to stitch audio takes.");
    } finally {
      setIsCompiling(false);
    }
  };

  const handleReset = () => {
    setAudioState(null);
    setRawFile(null);
    setSilenceResult(null);
    setAnalysisResult(null);
    setTakes([]);
    setCompilationResult(null);
    setUploadError(null);
  };

  const selectedTakes = takes.filter((t) => t.isSelected);
  const selectedTakesDuration = selectedTakes.reduce((sum, t) => sum + t.durationSec, 0);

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

      <main className="flex-1 max-w-5xl w-full mx-auto px-4 sm:px-6 py-10 sm:py-16 relative z-10">
        {/* Bolt-style Hero Heading */}
        <div className="text-center max-w-2xl mx-auto mb-10">
          <h1 className="text-4xl sm:text-5xl font-extrabold tracking-tight text-white leading-tight">
            What will you clean today?
          </h1>
          <p className="mt-3 text-sm sm:text-base text-slate-300 font-normal leading-relaxed">
            Eliminate retakes, fumbles & dead air from your voiceover with AI.
          </p>
        </div>

        {uploadError && (
          <div className="mb-6 p-4 rounded-2xl bg-rose-500/10 border border-rose-500/25 text-rose-300 text-xs text-center max-w-2xl mx-auto backdrop-blur-md">
            {uploadError}
          </div>
        )}

        {!audioState ? (
          <AudioDropzone
            onFileSelected={handleFileSelected}
            isUploading={isUploading}
            selectedPresetMs={gapMs}
            onSelectPreset={setGapMs}
          />
        ) : (
          <div className="space-y-6 animate-in fade-in duration-200">
            <WaveformPlayer
              audioUrl={audioState.audioUrl}
              metadata={audioState.metadata}
              onReset={handleReset}
            />

            <SilenceMetricsCard
              result={silenceResult}
              isAnalyzing={isAnalyzing}
              onRunAnalysis={handleRunAnalysis}
            />

            {analysisResult && (
              <div className="p-4 rounded-3xl bg-[#0b101e]/90 border border-white/[0.12] flex flex-wrap items-center justify-between gap-3 backdrop-blur-xl shadow-xl">
                <div className="flex items-center gap-2">
                  <span className="text-xs text-slate-300">AI Intelligence Core:</span>
                  <span className="text-[11px] uppercase font-bold tracking-wider px-2.5 py-0.5 rounded-full bg-bolt-600/20 text-bolt-300 border border-bolt-500/30">
                    {analysisResult.engine === "gemini-2.5-flash"
                      ? "Gemini 2.5 Flash Multimodal"
                      : "Smart Local Heuristic Engine"}
                  </span>
                </div>

                <div className="flex items-center gap-3 text-xs">
                  <span className="flex items-center gap-1 text-emerald-400 font-medium">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>{takes.filter((t) => t.isSelected).length} Master Takes Selected</span>
                  </span>
                  <span>•</span>
                  <span className="flex items-center gap-1 text-rose-400 font-medium">
                    <XCircle className="w-3.5 h-3.5" />
                    <span>{takes.filter((t) => !t.isSelected).length} Discarded Retakes</span>
                  </span>
                </div>
              </div>
            )}

            {takes.length > 0 && (
              <>
                <TakesReviewGrid
                  takes={takes}
                  fileId={audioState.metadata.fileId}
                  audioSourceUrl={audioState.audioUrl}
                  onUpdateTakes={setTakes}
                />

                <GapPacingControl
                  gapMs={gapMs}
                  onGapChange={setGapMs}
                  selectedTakeCount={selectedTakes.length}
                  selectedTakesDurationSec={selectedTakesDuration}
                  rawDurationSec={audioState.metadata.durationSec}
                  isCompiling={isCompiling}
                  onCompile={handleCompile}
                />
              </>
            )}

            {compilationResult && (
              <div ref={finalPlayerRef}>
                <FinalMasterPlayer
                  cleanWavUrl={compilationResult.cleanWavUrl}
                  cleanMp3Url={compilationResult.cleanMp3Url}
                  finalDurationSec={compilationResult.finalDurationSec}
                  timeSavedSec={compilationResult.timeSavedSec}
                  originalDurationSec={compilationResult.originalDurationSec}
                  selectedTakeCount={compilationResult.selectedTakeCount}
                  gapMs={gapMs}
                />
              </div>
            )}
          </div>
        )}
      </main>

      <ApiKeyModal
        isOpen={isSettingsOpen}
        onClose={() => setIsSettingsOpen(false)}
        apiKey={apiKey}
        onSaveApiKey={handleSaveApiKey}
      />
    </div>
  );
}
