"use client";

import React, { useState, useEffect } from "react";
import { Header } from "@/components/layout/header";
import { ApiKeyModal } from "@/components/settings/api-key-modal";
import { AudioDropzone } from "@/components/audio/audio-dropzone";
import { WaveformPlayer } from "@/components/audio/waveform-player";
import { SilenceMetricsCard } from "@/components/dashboard/silence-metrics-card";
import { TakesReviewGrid } from "@/components/dashboard/takes-review-grid";
import { GapPacingControl } from "@/components/dashboard/gap-pacing-control";
import type { AudioMetadata, SpokenTakeChunk } from "@/types/acoustic";
import type { SilenceDetectionResult } from "@/services/audio/silence-detector.service";
import type { AnalysisOutput } from "@/services/ai/gemini-retake-analyzer.service";
import { Sparkles, Zap, Shield, Sliders, CheckCircle2, XCircle, Download, FileAudio } from "lucide-react";
import { formatSecondsToTimestamp } from "@/lib/utils";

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

export default function HomePage() {
  const [apiKey, setApiKey] = useState("");
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [audioState, setAudioState] = useState<UploadedAudioState | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [silenceResult, setSilenceResult] = useState<SilenceDetectionResult | null>(null);
  const [analysisResult, setAnalysisResult] = useState<AnalysisOutput | null>(null);
  const [takes, setTakes] = useState<SpokenTakeChunk[]>([]);

  const [gapMs, setGapMs] = useState(280);
  const [isCompiling, setIsCompiling] = useState(false);
  const [compilationResult, setCompilationResult] = useState<CompilationOutput | null>(null);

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
      const formData = new FormData();
      formData.append("file", file);

      const res = await fetch("/api/upload", {
        method: "POST",
        body: formData,
      });

      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error || "Failed to upload audio file.");
      }

      setAudioState({
        metadata: data.metadata,
        audioUrl: data.audioUrl,
      });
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
      const res = await fetch("/api/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fileId: audioState.metadata.fileId, apiKey }),
      });

      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error || "Acoustic analysis failed.");
      }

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
      const res = await fetch("/api/compile", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fileId: audioState.metadata.fileId,
          targetGapMs: gapMs,
          takes,
        }),
      });

      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error || "Failed to compile audio master.");
      }

      setCompilationResult(data.result);
    } catch (err: any) {
      setUploadError(err?.message || "Failed to stitch audio takes.");
    } finally {
      setIsCompiling(false);
    }
  };

  const handleReset = () => {
    setAudioState(null);
    setSilenceResult(null);
    setAnalysisResult(null);
    setTakes([]);
    setCompilationResult(null);
    setUploadError(null);
  };

  const selectedTakes = takes.filter((t) => t.isSelected);
  const selectedTakesDuration = selectedTakes.reduce((sum, t) => sum + t.durationSec, 0);

  return (
    <div className="min-h-screen flex flex-col bg-studio-950">
      <Header
        onOpenSettings={() => setIsSettingsOpen(true)}
        hasApiKey={Boolean(apiKey)}
      />

      <main className="flex-1 max-w-5xl w-full mx-auto px-4 sm:px-6 py-8">
        <div className="text-center max-w-2xl mx-auto mb-8 pt-2">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-studio-900 border border-studio-800 text-xs text-studio-300 mb-3">
            <span className="w-2 h-2 rounded-full bg-emerald-400" />
            <span>Industrial DSP Engine + Gemini 2.5 Intelligence</span>
          </div>
          <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-white">
            Clean Voiceovers in One Pass.
          </h1>
          <p className="mt-2.5 text-xs sm:text-sm text-studio-400 leading-relaxed">
            Upload raw spoken audio. Automatically discard fumbles, cut long dead air with natural human pauses, and stitch the best takes with zero click artifacts.
          </p>
        </div>

        {uploadError && (
          <div className="mb-6 p-4 rounded-2xl bg-rose-500/10 border border-rose-500/20 text-rose-300 text-xs text-center max-w-2xl mx-auto">
            {uploadError}
          </div>
        )}

        {!audioState ? (
          <div>
            <AudioDropzone
              onFileSelected={handleFileSelected}
              isUploading={isUploading}
            />

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 max-w-2xl mx-auto mt-8 text-left">
              <div className="p-4 rounded-2xl bg-studio-900/40 border border-studio-800">
                <div className="flex items-center gap-2 text-xs font-semibold text-studio-200 mb-1">
                  <Zap className="w-3.5 h-3.5 text-amber-400" />
                  <span>Zero Hard Cuts</span>
                </div>
                <p className="text-[11px] text-studio-400 leading-normal">
                  Preserves breath pre-pads (60ms) and release tails (80ms).
                </p>
              </div>

              <div className="p-4 rounded-2xl bg-studio-900/40 border border-studio-800">
                <div className="flex items-center gap-2 text-xs font-semibold text-studio-200 mb-1">
                  <Sliders className="w-3.5 h-3.5 text-emerald-400" />
                  <span>Cadence Control</span>
                </div>
                <p className="text-[11px] text-studio-400 leading-normal">
                  Dynamic 140ms to 420ms pacing for Shorts, YouTube, or Podcasts.
                </p>
              </div>

              <div className="p-4 rounded-2xl bg-studio-900/40 border border-studio-800">
                <div className="flex items-center gap-2 text-xs font-semibold text-studio-200 mb-1">
                  <Shield className="w-3.5 h-3.5 text-sky-400" />
                  <span>Air-Gapped Safety</span>
                </div>
                <p className="text-[11px] text-studio-400 leading-normal">
                  Deterministic DSP stitching with zero destructive audio mutation.
                </p>
              </div>
            </div>
          </div>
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
              <div className="p-4 rounded-2xl bg-studio-900/40 border border-studio-800 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <span className="text-xs text-studio-300">AI Intelligence Core:</span>
                  <span className="text-[11px] uppercase font-bold tracking-wider px-2 py-0.5 rounded bg-studio-800 text-emerald-400 border border-studio-700">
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
              <div className="p-6 rounded-3xl bg-studio-900/80 border border-emerald-500/30 shadow-2xl space-y-4 animate-in fade-in duration-300">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2.5">
                    <div className="p-2 rounded-xl bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
                      <Sparkles className="w-5 h-5" />
                    </div>
                    <div>
                      <h4 className="text-base font-semibold text-white">Clean Master Voiceover Assembled</h4>
                      <p className="text-xs text-studio-400">
                        {compilationResult.selectedTakeCount} takes crossfaded smoothly with {gapMs}ms pacing.
                      </p>
                    </div>
                  </div>

                  <div className="text-right">
                    <span className="text-xs text-studio-400 block">Clean Runtime</span>
                    <span className="font-mono text-base font-bold text-emerald-400">
                      {formatSecondsToTimestamp(compilationResult.finalDurationSec)}
                    </span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-3 pt-2">
                  <a
                    href={compilationResult.cleanWavUrl}
                    download="clean-voiceover-master.wav"
                    className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-slate-950 text-xs font-bold transition shadow-md shadow-emerald-500/20"
                  >
                    <Download className="w-4 h-4" />
                    <span>Download Studio Master (.WAV 48kHz)</span>
                  </a>

                  <a
                    href={compilationResult.cleanMp3Url}
                    download="clean-voiceover-master.mp3"
                    className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-studio-800 hover:bg-studio-700 text-white text-xs font-semibold border border-studio-700 transition"
                  >
                    <Download className="w-4 h-4" />
                    <span>Download MP3 (320 kbps)</span>
                  </a>
                </div>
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
