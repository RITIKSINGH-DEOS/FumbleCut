"use client";

import React, { useState, useEffect } from "react";
import { Header } from "@/components/layout/header";
import { ApiKeyModal } from "@/components/settings/api-key-modal";
import { AudioDropzone } from "@/components/audio/audio-dropzone";
import { WaveformPlayer } from "@/components/audio/waveform-player";
import type { AudioMetadata } from "@/types/acoustic";
import { Sparkles, Zap, Shield, Sliders } from "lucide-react";

interface UploadedAudioState {
  metadata: AudioMetadata;
  audioUrl: string;
}

export default function HomePage() {
  const [apiKey, setApiKey] = useState("");
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [audioState, setAudioState] = useState<UploadedAudioState | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);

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

  const handleReset = () => {
    setAudioState(null);
    setUploadError(null);
  };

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

            {/* Preparation Banner for Phase 3 (Silence Detection & Retake Analysis) */}
            <div className="p-5 rounded-2xl bg-studio-900/40 border border-studio-800 flex flex-col sm:flex-row items-center justify-between gap-4">
              <div>
                <h4 className="text-sm font-semibold text-white">Audio Ingested & Probed Successfully</h4>
                <p className="text-xs text-studio-400 mt-0.5">
                  Raw spectrum ready. Next step executes FFmpeg silence detection with natural respiration cushions.
                </p>
              </div>
              <div className="flex items-center gap-2 text-xs text-emerald-400 font-medium px-3 py-1.5 rounded-xl bg-emerald-500/10 border border-emerald-500/20">
                <Sparkles className="w-3.5 h-3.5" />
                <span>Ready for Acoustic Slicing</span>
              </div>
            </div>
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
