"use client";

import React, { useState, useRef } from "react";
import { UploadCloud, Plus, Zap, Mic, BookOpen, Volume2, AlertCircle, Loader2 } from "lucide-react";
import { AUDIO_CONSTRAINTS } from "@/lib/constants";
import { formatBytes } from "@/lib/utils";

interface AudioDropzoneProps {
  onFileSelected: (file: File) => void;
  isUploading: boolean;
  selectedPresetMs: number;
  onSelectPreset: (ms: number) => void;
}

export function AudioDropzone({
  onFileSelected,
  isUploading,
  selectedPresetMs,
  onSelectPreset,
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

  return (
    <div className="w-full max-w-2xl mx-auto space-y-6">
      {/* Bolt-style Floating Prompt / Ingestion Card with Premium Hover Effect */}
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
        {/* Subtle Top Specular Ambient Line */}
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
                {isUploading ? "Uploading & extracting acoustic profile..." : "Drop your raw voice recording here..."}
              </p>
              <p className="text-xs text-slate-400 group-hover:text-slate-300 transition-colors duration-200 mt-1 leading-relaxed">
                Drop .mp3, .wav, or .m4a. False starts, stumbles & dead air are pruned in 1 click.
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
                Studio crossfade enabled
              </span>
            </div>

            <button
              type="button"
              disabled={isUploading}
              className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-bolt-600 hover:bg-bolt-500 text-white text-xs font-bold transition-all duration-300 shadow-md shadow-bolt-600/35 group-hover:shadow-[0_0_25px_rgba(37,99,235,0.65)] group-hover:scale-[1.02]"
            >
              <span>{isUploading ? "Auto-Cleaning Voiceover..." : "Auto-Clean Voiceover"}</span>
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

      {/* Bolt-style 4 Quick Squircle Buttons with Premium Floating Hover Effects */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1">
        <button
          type="button"
          onClick={() => onSelectPreset(140)}
          className={`group relative flex flex-col items-center justify-center p-3.5 sm:p-4 rounded-2xl border transition-all duration-300 ease-out cursor-pointer overflow-hidden ${
            selectedPresetMs === 140
              ? "bg-[#101b38] border-bolt-500/70 shadow-[0_0_30px_rgba(0,102,255,0.35)] ring-1 ring-blue-400/40"
              : "bg-[#090e1c]/80 border-white/[0.08] hover:-translate-y-1.5 hover:border-blue-400/50 hover:bg-gradient-to-b hover:from-[#0f1730] hover:to-[#080d19] hover:shadow-[0_14px_35px_-8px_rgba(0,102,255,0.4),0_0_15px_rgba(56,189,248,0.15)]"
          }`}
        >
          {/* Card Top Specular Line on Hover */}
          <div className="absolute inset-x-3 top-0 h-[1px] bg-gradient-to-r from-transparent via-blue-400/50 to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-300 pointer-events-none" />

          <div className="w-8 h-8 rounded-xl bg-white/[0.05] border border-white/[0.08] flex items-center justify-center text-amber-400 mb-1.5 transition-all duration-300 group-hover:scale-110 group-hover:border-amber-400/40 group-hover:bg-amber-500/10 group-hover:shadow-[0_0_15px_rgba(251,191,36,0.25)]">
            <Zap className="w-4 h-4" />
          </div>
          <span className="text-xs font-semibold text-white group-hover:text-white transition-colors">Shorts</span>
          <span className="text-[10px] text-slate-400 group-hover:text-slate-300 transition-colors mt-0.5">140ms tight gap</span>
        </button>

        <button
          type="button"
          onClick={() => onSelectPreset(280)}
          className={`group relative flex flex-col items-center justify-center p-3.5 sm:p-4 rounded-2xl border transition-all duration-300 ease-out cursor-pointer overflow-hidden ${
            selectedPresetMs === 280
              ? "bg-[#101b38] border-bolt-500/70 shadow-[0_0_30px_rgba(0,102,255,0.35)] ring-1 ring-blue-400/40"
              : "bg-[#090e1c]/80 border-white/[0.08] hover:-translate-y-1.5 hover:border-blue-400/50 hover:bg-gradient-to-b hover:from-[#0f1730] hover:to-[#080d19] hover:shadow-[0_14px_35px_-8px_rgba(0,102,255,0.4),0_0_15px_rgba(56,189,248,0.15)]"
          }`}
        >
          <div className="absolute inset-x-3 top-0 h-[1px] bg-gradient-to-r from-transparent via-blue-400/50 to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-300 pointer-events-none" />

          <div className="w-8 h-8 rounded-xl bg-white/[0.05] border border-white/[0.08] flex items-center justify-center text-bolt-400 mb-1.5 transition-all duration-300 group-hover:scale-110 group-hover:border-blue-400/40 group-hover:bg-blue-600/15 group-hover:shadow-[0_0_15px_rgba(0,102,255,0.3)]">
            <Mic className="w-4 h-4" />
          </div>
          <span className="text-xs font-semibold text-white group-hover:text-white transition-colors">YouTube</span>
          <span className="text-[10px] text-slate-400 group-hover:text-slate-300 transition-colors mt-0.5">280ms standard</span>
        </button>

        <button
          type="button"
          onClick={() => onSelectPreset(420)}
          className={`group relative flex flex-col items-center justify-center p-3.5 sm:p-4 rounded-2xl border transition-all duration-300 ease-out cursor-pointer overflow-hidden ${
            selectedPresetMs === 420
              ? "bg-[#101b38] border-bolt-500/70 shadow-[0_0_30px_rgba(0,102,255,0.35)] ring-1 ring-blue-400/40"
              : "bg-[#090e1c]/80 border-white/[0.08] hover:-translate-y-1.5 hover:border-blue-400/50 hover:bg-gradient-to-b hover:from-[#0f1730] hover:to-[#080d19] hover:shadow-[0_14px_35px_-8px_rgba(0,102,255,0.4),0_0_15px_rgba(56,189,248,0.15)]"
          }`}
        >
          <div className="absolute inset-x-3 top-0 h-[1px] bg-gradient-to-r from-transparent via-blue-400/50 to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-300 pointer-events-none" />

          <div className="w-8 h-8 rounded-xl bg-white/[0.05] border border-white/[0.08] flex items-center justify-center text-sky-400 mb-1.5 transition-all duration-300 group-hover:scale-110 group-hover:border-sky-400/40 group-hover:bg-sky-500/15 group-hover:shadow-[0_0_15px_rgba(56,189,248,0.3)]">
            <BookOpen className="w-4 h-4" />
          </div>
          <span className="text-xs font-semibold text-white group-hover:text-white transition-colors">Podcast</span>
          <span className="text-[10px] text-slate-400 group-hover:text-slate-300 transition-colors mt-0.5">420ms relaxed</span>
        </button>

        <div className="group relative flex flex-col items-center justify-center p-3.5 sm:p-4 rounded-2xl border bg-[#090e1c]/80 border-white/[0.08] hover:-translate-y-1.5 hover:border-emerald-400/50 hover:bg-gradient-to-b hover:from-[#081f1c] hover:to-[#090e1c] hover:shadow-[0_14px_35px_-8px_rgba(16,185,129,0.35),0_0_15px_rgba(52,211,153,0.15)] transition-all duration-300 ease-out cursor-default overflow-hidden">
          <div className="absolute inset-x-3 top-0 h-[1px] bg-gradient-to-r from-transparent via-emerald-400/50 to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-300 pointer-events-none" />

          <div className="w-8 h-8 rounded-xl bg-white/[0.05] border border-white/[0.08] flex items-center justify-center text-emerald-400 mb-1.5 transition-all duration-300 group-hover:scale-110 group-hover:border-emerald-400/40 group-hover:bg-emerald-500/15 group-hover:shadow-[0_0_15px_rgba(16,185,129,0.3)]">
            <Volume2 className="w-4 h-4" />
          </div>
          <span className="text-xs font-semibold text-white group-hover:text-white transition-colors">Equal-Power</span>
          <span className="text-[10px] text-slate-400 group-hover:text-slate-300 transition-colors mt-0.5">25ms crossfade</span>
        </div>
      </div>

      {/* Bolt-style Footer Pill Bar */}
      <div className="flex justify-center items-center pt-1.5 sm:pt-2 px-2 w-full">
        <p className="text-[9.5px] sm:text-xs text-slate-400 inline-flex items-center justify-center gap-1.5 sm:gap-2.5 px-2.5 sm:px-3.5 py-1 rounded-full bg-white/[0.03] border border-white/[0.06] whitespace-nowrap shadow-sm tracking-tight sm:tracking-normal">
          <span className="whitespace-nowrap shrink-0">Engineered with</span>
          <span className="font-semibold text-slate-200 whitespace-nowrap shrink-0">✨ Gemini 2.5</span>
          <span className="text-slate-600 shrink-0">•</span>
          <span className="font-semibold text-slate-200 whitespace-nowrap shrink-0">⚡ FFmpeg 9.0</span>
          <span className="text-slate-600 shrink-0">•</span>
          <span className="font-semibold text-slate-200 whitespace-nowrap shrink-0">🛡️ Lossless WAV</span>
        </p>
      </div>
    </div>
  );
}
