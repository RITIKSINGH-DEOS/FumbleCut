"use client";

import React, { useState, useRef } from "react";
import {
  UploadCloud,
  Plus,
  Zap,
  Mic,
  BookOpen,
  Volume2,
  AlertCircle,
  Loader2,
  Sparkles,
  Wind,
  ShieldCheck,
  Sliders,
} from "lucide-react";
import { AUDIO_CONSTRAINTS } from "@/lib/constants";
import { formatBytes } from "@/lib/utils";
import type { NoiseProfile } from "@/lib/noise-remover";

export type FeatureMode = "noise" | "pauses" | "retakes";
export type PauseSensitivity = "aggressive" | "balanced" | "relaxed";

interface AudioDropzoneProps {
  mode?: FeatureMode;
  onFileSelected: (file: File) => void;
  isUploading: boolean;
  selectedPresetMs: number;
  onSelectPreset: (ms: number) => void;
  selectedNoiseProfile?: NoiseProfile;
  onSelectNoiseProfile?: (profile: NoiseProfile) => void;
  selectedPauseSensitivity?: PauseSensitivity;
  onSelectPauseSensitivity?: (sensitivity: PauseSensitivity) => void;
}

export function AudioDropzone({
  mode = "noise",
  onFileSelected,
  isUploading,
  selectedPresetMs,
  onSelectPreset,
  selectedNoiseProfile = "studio",
  onSelectNoiseProfile,
  selectedPauseSensitivity = "balanced",
  onSelectPauseSensitivity,
}: AudioDropzoneProps) {
  const [isDragOver, setIsDragOver] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const validateAndProceed = (file: File) => {
    setErrorMessage(null);

    if (file.size > AUDIO_CONSTRAINTS.MAX_FILE_SIZE_BYTES) {
      setErrorMessage(
        `File is too large (${formatBytes(file.size)}). Maximum limit is 100 MB.`
      );
      return;
    }

    const ext = "." + (file.name.split(".").pop()?.toLowerCase() || "");
    const isValidExtension = AUDIO_CONSTRAINTS.SUPPORTED_EXTENSIONS.includes(
      ext as any
    );

    if (!isValidExtension && !file.type.startsWith("audio/")) {
      setErrorMessage(
        "Unsupported audio format. Please upload .mp3, .wav, .m4a, or .flac."
      );
      return;
    }

    onFileSelected(file);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(false);
    if (isUploading) return;

    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      validateAndProceed(e.dataTransfer.files[0]);
    }
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    if (!isUploading) setIsDragOver(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(false);
  };

  const handleFileInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      validateAndProceed(e.target.files[0]);
    }
  };

  const getDropzonePrompt = () => {
    if (mode === "noise") {
      return {
        title: isUploading
          ? "Removing background noise & AC hum..."
          : "Drop raw voice recording to remove noise...",
        subtitle:
          "Purge AC fan rumble, room hiss & mouth clicks with 32-bit floating point studio DSP.",
        cta: isUploading ? "Denoising Voiceover..." : "Remove Noise (Studio DSP)",
      };
    }
    if (mode === "pauses") {
      return {
        title: isUploading
          ? "Analyzing pauses & dead air..."
          : "Drop recording to trim dead air & fumbles...",
        subtitle:
          "Custom cadence pacing for Shorts (140ms), YouTube (280ms) or Podcast (420ms).",
        cta: isUploading ? "Trimming Dead Air..." : "Auto-Trim Pauses",
      };
    }
    return {
      title: isUploading
        ? "Transcribing & eliminating retakes..."
        : "Drop raw voice recording to eliminate retakes...",
      subtitle:
        "Gemini AI transcribes speech, prunes repeated takes & keeps only your best lines.",
      cta: isUploading ? "Eliminating Retakes..." : "Eliminate Retakes (Gemini AI)",
    };
  };

  const prompt = getDropzonePrompt();

  return (
    <div className="w-full max-w-2xl mx-auto space-y-6">
      {/* Floating Prompt / Ingestion Card with Premium Hover Effect */}
      <div
        onDrop={handleDrop}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onClick={() => !isUploading && fileInputRef.current?.click()}
        className={`group relative rounded-3xl p-6 sm:p-7 transition-all duration-300 ease-out cursor-pointer border backdrop-blur-2xl overflow-hidden ${
          isDragOver
            ? "border-bolt-400 bg-[#0f172a]/95 shadow-[0_0_80px_rgba(0,102,255,0.6)] scale-[1.01]"
            : "border-blue-500/25 bg-[#090e1c]/90 hover:-translate-y-1 hover:border-blue-400/60 hover:bg-gradient-to-b hover:from-[#0e162d] hover:to-[#080d1a] shadow-[0_12px_45px_-12px_rgba(0,0,0,0.8)] hover:shadow-[0_20px_60px_-15px_rgba(0,102,255,0.45),0_0_30px_rgba(59,130,246,0.18)]"
        } ${isUploading ? "pointer-events-none opacity-80" : ""}`}
      >
        <div className="absolute inset-x-8 top-0 h-[1px] bg-gradient-to-r from-transparent via-blue-400/50 to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-500 pointer-events-none" />

        <input
          ref={fileInputRef}
          type="file"
          accept={AUDIO_CONSTRAINTS.SUPPORTED_EXTENSIONS.join(",")}
          onChange={handleFileInputChange}
          className="hidden"
        />

        <div className="min-h-[110px] flex flex-col justify-between relative z-10">
          <div className="flex items-start gap-3.5">
            <div className="w-10 h-10 rounded-2xl bg-white/[0.05] border border-white/[0.08] flex items-center justify-center text-slate-300 transition-all duration-300 group-hover:scale-105 group-hover:text-blue-300 group-hover:border-blue-400/40 group-hover:bg-blue-600/20 group-hover:shadow-[0_0_20px_rgba(0,102,255,0.35)] shrink-0 mt-0.5">
              {isUploading ? (
                <Loader2 className="w-5 h-5 animate-spin text-bolt-400" />
              ) : (
                <UploadCloud className="w-5 h-5" />
              )}
            </div>
            <div>
              <p className="text-sm sm:text-base font-semibold text-slate-200 group-hover:text-white transition-colors duration-200">
                {prompt.title}
              </p>
              <p className="text-xs text-slate-400 group-hover:text-slate-300 transition-colors duration-200 mt-1 leading-relaxed">
                {prompt.subtitle}
              </p>
            </div>
          </div>

          {/* Bottom Action Bar */}
          <div className="flex items-center justify-between pt-4 mt-4 border-t border-white/[0.06] group-hover:border-white/[0.1] transition-colors duration-300">
            <div className="flex items-center gap-2 text-slate-400 text-xs">
              <span className="w-7 h-7 rounded-lg bg-white/[0.05] border border-white/[0.08] flex items-center justify-center text-slate-300 group-hover:border-blue-400/30 group-hover:text-blue-300 group-hover:bg-blue-600/15 transition-all duration-200">
                <Plus className="w-3.5 h-3.5" />
              </span>
              <span className="hidden sm:inline text-[11px] text-slate-400 group-hover:text-slate-300 transition-colors">
                {mode === "noise"
                  ? "32-bit Float DSP • Dual WAV & MP3 Export"
                  : "Studio Crossfade • Dual WAV & MP3 Export"}
              </span>
            </div>

            <button
              type="button"
              disabled={isUploading}
              className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-bolt-600 hover:bg-bolt-500 text-white text-xs font-bold transition-all duration-300 shadow-md shadow-bolt-600/35 group-hover:shadow-[0_0_25px_rgba(37,99,235,0.65)] group-hover:scale-[1.02]"
            >
              <span>{prompt.cta}</span>
              <span className="text-xs transition-transform duration-200 group-hover:translate-x-0.5">➔</span>
            </button>
          </div>
        </div>
      </div>

      {errorMessage && (
        <div className="flex items-center gap-2 p-3.5 rounded-2xl bg-rose-500/10 border border-rose-500/25 text-rose-300 text-xs animate-in fade-in">
          <AlertCircle className="w-4 h-4 shrink-0 text-rose-400" />
          <span>{errorMessage}</span>
        </div>
      )}

      {/* Preset Squircle Cards for Current Feature Mode with Smooth Transitions */}
      <div className="transition-all duration-300 ease-out">
        {mode === "noise" ? (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1 animate-in fade-in duration-300">
            <button
              type="button"
              onClick={() => onSelectNoiseProfile?.("studio")}
              className={`group relative flex flex-col items-center justify-center p-3.5 sm:p-4 rounded-2xl border transition-all duration-300 ease-out cursor-pointer overflow-hidden ${
                selectedNoiseProfile === "studio"
                  ? "bg-[#101b38] border-bolt-500/70 shadow-[0_0_30px_rgba(0,102,255,0.35)] ring-1 ring-blue-400/40"
                  : "bg-[#090e1c]/80 border-white/[0.08] hover:-translate-y-1.5 hover:border-blue-400/50 hover:bg-gradient-to-b hover:from-[#0f1730] hover:to-[#080d19] hover:shadow-[0_14px_35px_-8px_rgba(0,102,255,0.4),0_0_15px_rgba(56,189,248,0.15)]"
              }`}
            >
              <div className="w-8 h-8 rounded-xl bg-white/[0.05] border border-white/[0.08] flex items-center justify-center text-sky-400 mb-1.5 transition-all duration-300 group-hover:scale-110">
                <Sparkles className="w-4 h-4" />
              </div>
              <span className="text-xs font-semibold text-white">Studio Clean</span>
              <span className="text-[10px] text-slate-400 mt-0.5">80Hz + Hum Notch</span>
            </button>

            <button
              type="button"
              onClick={() => onSelectNoiseProfile?.("heavy")}
              className={`group relative flex flex-col items-center justify-center p-3.5 sm:p-4 rounded-2xl border transition-all duration-300 ease-out cursor-pointer overflow-hidden ${
                selectedNoiseProfile === "heavy"
                  ? "bg-[#101b38] border-bolt-500/70 shadow-[0_0_30px_rgba(0,102,255,0.35)] ring-1 ring-blue-400/40"
                  : "bg-[#090e1c]/80 border-white/[0.08] hover:-translate-y-1.5 hover:border-blue-400/50 hover:bg-gradient-to-b hover:from-[#0f1730] hover:to-[#080d19] hover:shadow-[0_14px_35px_-8px_rgba(0,102,255,0.4),0_0_15px_rgba(56,189,248,0.15)]"
              }`}
            >
              <div className="w-8 h-8 rounded-xl bg-white/[0.05] border border-white/[0.08] flex items-center justify-center text-amber-400 mb-1.5 transition-all duration-300 group-hover:scale-110">
                <Wind className="w-4 h-4" />
              </div>
              <span className="text-xs font-semibold text-white">Heavy AC / Fan</span>
              <span className="text-[10px] text-slate-400 mt-0.5">Deep Noise Gate</span>
            </button>

            <button
              type="button"
              onClick={() => onSelectNoiseProfile?.("mouth_click")}
              className={`group relative flex flex-col items-center justify-center p-3.5 sm:p-4 rounded-2xl border transition-all duration-300 ease-out cursor-pointer overflow-hidden ${
                selectedNoiseProfile === "mouth_click"
                  ? "bg-[#101b38] border-bolt-500/70 shadow-[0_0_30px_rgba(0,102,255,0.35)] ring-1 ring-blue-400/40"
                  : "bg-[#090e1c]/80 border-white/[0.08] hover:-translate-y-1.5 hover:border-blue-400/50 hover:bg-gradient-to-b hover:from-[#0f1730] hover:to-[#080d19] hover:shadow-[0_14px_35px_-8px_rgba(0,102,255,0.4),0_0_15px_rgba(56,189,248,0.15)]"
              }`}
            >
              <div className="w-8 h-8 rounded-xl bg-white/[0.05] border border-white/[0.08] flex items-center justify-center text-emerald-400 mb-1.5 transition-all duration-300 group-hover:scale-110">
                <Mic className="w-4 h-4" />
              </div>
              <span className="text-xs font-semibold text-white">De-Smack</span>
              <span className="text-[10px] text-slate-400 mt-0.5">Mouth Click Purge</span>
            </button>

            <div className="group relative flex flex-col items-center justify-center p-3.5 sm:p-4 rounded-2xl border bg-[#090e1c]/80 border-white/[0.08] transition-all duration-300 cursor-default">
              <div className="w-8 h-8 rounded-xl bg-white/[0.05] border border-white/[0.08] flex items-center justify-center text-bolt-400 mb-1.5">
                <ShieldCheck className="w-4 h-4" />
              </div>
              <span className="text-xs font-semibold text-white">32-bit Float</span>
              <span className="text-[10px] text-slate-400 mt-0.5">Zero Clipping Loss</span>
            </div>
          </div>
        ) : (
          <div className="space-y-3 pt-1 animate-in fade-in duration-300">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <button
                type="button"
                onClick={() => onSelectPreset(140)}
                className={`group relative flex flex-col items-center justify-center p-3.5 sm:p-4 rounded-2xl border transition-all duration-300 ease-out cursor-pointer overflow-hidden ${
                  selectedPresetMs === 140
                    ? "bg-[#101b38] border-bolt-500/70 shadow-[0_0_30px_rgba(0,102,255,0.35)] ring-1 ring-blue-400/40"
                    : "bg-[#090e1c]/80 border-white/[0.08] hover:-translate-y-1.5 hover:border-blue-400/50 hover:bg-gradient-to-b hover:from-[#0f1730] hover:to-[#080d19]"
                }`}
              >
                <div className="w-8 h-8 rounded-xl bg-white/[0.05] border border-white/[0.08] flex items-center justify-center text-amber-400 mb-1.5">
                  <Zap className="w-4 h-4" />
                </div>
                <span className="text-xs font-semibold text-white">Shorts</span>
                <span className="text-[10px] text-slate-400 mt-0.5">140ms tight gap</span>
              </button>

              <button
                type="button"
                onClick={() => onSelectPreset(280)}
                className={`group relative flex flex-col items-center justify-center p-3.5 sm:p-4 rounded-2xl border transition-all duration-300 ease-out cursor-pointer overflow-hidden ${
                  selectedPresetMs === 280
                    ? "bg-[#101b38] border-bolt-500/70 shadow-[0_0_30px_rgba(0,102,255,0.35)] ring-1 ring-blue-400/40"
                    : "bg-[#090e1c]/80 border-white/[0.08] hover:-translate-y-1.5 hover:border-blue-400/50 hover:bg-gradient-to-b hover:from-[#0f1730] hover:to-[#080d19]"
                }`}
              >
                <div className="w-8 h-8 rounded-xl bg-white/[0.05] border border-white/[0.08] flex items-center justify-center text-bolt-400 mb-1.5">
                  <Mic className="w-4 h-4" />
                </div>
                <span className="text-xs font-semibold text-white">YouTube</span>
                <span className="text-[10px] text-slate-400 mt-0.5">280ms standard</span>
              </button>

              <button
                type="button"
                onClick={() => onSelectPreset(420)}
                className={`group relative flex flex-col items-center justify-center p-3.5 sm:p-4 rounded-2xl border transition-all duration-300 ease-out cursor-pointer overflow-hidden ${
                  selectedPresetMs === 420
                    ? "bg-[#101b38] border-bolt-500/70 shadow-[0_0_30px_rgba(0,102,255,0.35)] ring-1 ring-blue-400/40"
                    : "bg-[#090e1c]/80 border-white/[0.08] hover:-translate-y-1.5 hover:border-blue-400/50 hover:bg-gradient-to-b hover:from-[#0f1730] hover:to-[#080d19]"
                }`}
              >
                <div className="w-8 h-8 rounded-xl bg-white/[0.05] border border-white/[0.08] flex items-center justify-center text-sky-400 mb-1.5">
                  <BookOpen className="w-4 h-4" />
                </div>
                <span className="text-xs font-semibold text-white">Podcast</span>
                <span className="text-[10px] text-slate-400 mt-0.5">420ms relaxed</span>
              </button>

              <div className="group relative flex flex-col items-center justify-center p-3.5 sm:p-4 rounded-2xl border bg-[#090e1c]/80 border-white/[0.08] transition-all duration-300 cursor-default">
                <div className="w-8 h-8 rounded-xl bg-white/[0.05] border border-white/[0.08] flex items-center justify-center text-emerald-400 mb-1.5">
                  <Volume2 className="w-4 h-4" />
                </div>
                <span className="text-xs font-semibold text-white">Equal-Power</span>
                <span className="text-[10px] text-slate-400 mt-0.5">25ms crossfade</span>
              </div>
            </div>

            {/* Pause Sensitivity Selector Bar (Pauses Mode) with Smooth Slide Transition */}
            <div
              className={`transition-all duration-300 ease-out overflow-hidden ${
                mode === "pauses"
                  ? "max-h-24 opacity-100 mt-3"
                  : "max-h-0 opacity-0 mt-0 pointer-events-none"
              }`}
            >
              <div className="flex flex-col sm:flex-row items-center justify-between gap-2.5 p-3 px-4 rounded-2xl bg-[#090e1c]/90 border border-white/[0.08] shadow-sm">
                <div className="flex items-center gap-2 text-left">
                  <Sliders className="w-4 h-4 text-bolt-400 shrink-0" />
                  <span className="text-xs font-semibold text-white whitespace-nowrap">
                    Cut Sensitivity:
                  </span>
                  <span className="text-[11px] text-slate-400 hidden sm:inline">
                    {selectedPauseSensitivity === "aggressive"
                      ? "Tight • Purges breaths, lip smacks & micro-gaps"
                      : selectedPauseSensitivity === "relaxed"
                      ? "Gentle • Keeps natural conversational breathing"
                      : "Balanced • Natural YouTube pacing (Recommended)"}
                  </span>
                </div>

                <div className="flex items-center gap-1.5 bg-[#060913] p-1 rounded-xl border border-white/[0.06] shrink-0">
                  <button
                    type="button"
                    onClick={() => onSelectPauseSensitivity?.("aggressive")}
                    className={`px-3 py-1 rounded-lg text-xs font-medium transition ${
                      selectedPauseSensitivity === "aggressive"
                        ? "bg-amber-500/20 text-amber-300 border border-amber-500/40 font-semibold shadow-sm"
                        : "text-slate-400 hover:text-white"
                    }`}
                    title="Cuts every pause, micro-gap & breath"
                  >
                    ⚡ Tight
                  </button>
                  <button
                    type="button"
                    onClick={() => onSelectPauseSensitivity?.("balanced")}
                    className={`px-3 py-1 rounded-lg text-xs font-medium transition ${
                      selectedPauseSensitivity === "balanced"
                        ? "bg-bolt-500/20 text-bolt-300 border border-bolt-500/40 font-semibold shadow-sm"
                        : "text-slate-400 hover:text-white"
                    }`}
                    title="Optimal YouTube creator cadence"
                  >
                    🎯 Balanced
                  </button>
                  <button
                    type="button"
                    onClick={() => onSelectPauseSensitivity?.("relaxed")}
                    className={`px-3 py-1 rounded-lg text-xs font-medium transition ${
                      selectedPauseSensitivity === "relaxed"
                        ? "bg-sky-500/20 text-sky-300 border border-sky-500/40 font-semibold shadow-sm"
                        : "text-slate-400 hover:text-white"
                    }`}
                    title="Preserves breathing room"
                  >
                    🌿 Relaxed
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Footer Pill Bar */}
      <div className="flex justify-center items-center pt-1.5 sm:pt-2 px-2 w-full">
        <p className="text-[9.5px] sm:text-xs text-slate-400 inline-flex items-center justify-center gap-1.5 sm:gap-2.5 px-2.5 sm:px-3.5 py-1 rounded-full bg-white/[0.03] border border-white/[0.06] whitespace-nowrap shadow-sm tracking-tight sm:tracking-normal">
          <span className="whitespace-nowrap shrink-0">Engineered with</span>
          <span className="font-semibold text-slate-200 whitespace-nowrap shrink-0">✨ 32-bit DSP</span>
          <span className="text-slate-600 shrink-0">•</span>
          <span className="font-semibold text-slate-200 whitespace-nowrap shrink-0">⚡ Web Audio C++</span>
          <span className="text-slate-600 shrink-0">•</span>
          <span className="font-semibold text-slate-200 whitespace-nowrap shrink-0">🛡️ Lossless Studio WAV</span>
        </p>
      </div>
    </div>
  );
}
