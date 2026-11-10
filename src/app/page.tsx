"use client";

import React, { useState, useEffect } from "react";
import { Header } from "@/components/layout/header";
import { ApiKeyModal } from "@/components/settings/api-key-modal";
import { Mic, Sliders, Shield, Zap, Sparkles } from "lucide-react";

export default function HomePage() {
  const [apiKey, setApiKey] = useState("");
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);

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

  return (
    <div className="min-h-screen flex flex-col bg-studio-950">
      <Header
        onOpenSettings={() => setIsSettingsOpen(true)}
        hasApiKey={Boolean(apiKey)}
      />

      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-8">
        <div className="text-center max-w-2xl mx-auto mb-10 pt-4">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-studio-900 border border-studio-800 text-xs text-studio-300 mb-4">
            <span className="w-2 h-2 rounded-full bg-emerald-400" />
            <span>Industrial DSP Engine + Gemini 2.5 Intelligence</span>
          </div>
          <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-white">
            Clean Voiceovers in One Pass.
          </h1>
          <p className="mt-3 text-sm sm:text-base text-studio-400 leading-relaxed">
            Upload raw spoken audio. Automatically discard fumbles, cut long dead air with natural human pauses, and stitch the best takes with zero click artifacts.
          </p>
        </div>

        {/* Phase 1 Scaffold Placeholder for Ingestion & Dashboard */}
        <div className="border border-dashed border-studio-800 rounded-3xl p-12 text-center bg-studio-900/30">
          <div className="w-16 h-16 rounded-2xl bg-studio-900 border border-studio-800 flex items-center justify-center mx-auto text-emerald-400 mb-4 shadow-lg">
            <Mic className="w-8 h-8" />
          </div>
          <h3 className="text-lg font-semibold text-white">Audio Ingestion Pipeline Ready</h3>
          <p className="text-xs text-studio-400 max-w-md mx-auto mt-2">
            Phase 1 Scaffold operational. Drag-and-drop audio ingestion, waveform rendering, and silence detection engine connecting in Phase 2.
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 max-w-xl mx-auto mt-8 text-left">
            <div className="p-4 rounded-xl bg-studio-900/80 border border-studio-800">
              <div className="flex items-center gap-2 text-xs font-semibold text-studio-200 mb-1">
                <Zap className="w-3.5 h-3.5 text-amber-400" />
                <span>Zero Hard Cuts</span>
              </div>
              <p className="text-[11px] text-studio-400">
                Preserves breath pre-pads (60ms) and release tails (80ms).
              </p>
            </div>

            <div className="p-4 rounded-xl bg-studio-900/80 border border-studio-800">
              <div className="flex items-center gap-2 text-xs font-semibold text-studio-200 mb-1">
                <Sliders className="w-3.5 h-3.5 text-emerald-400" />
                <span>Cadence Control</span>
              </div>
              <p className="text-[11px] text-studio-400">
                Dynamic 140ms to 420ms pacing for Shorts, YouTube, or Podcasts.
              </p>
            </div>

            <div className="p-4 rounded-xl bg-studio-900/80 border border-studio-800">
              <div className="flex items-center gap-2 text-xs font-semibold text-studio-200 mb-1">
                <Shield className="w-3.5 h-3.5 text-sky-400" />
                <span>Air-Gapped Safety</span>
              </div>
              <p className="text-[11px] text-studio-400">
                Deterministic DSP stitching with zero destructive audio mutation.
              </p>
            </div>
          </div>
        </div>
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
