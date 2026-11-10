"use client";

import React, { useState, useRef } from "react";
import { UploadCloud, Plus, Wand2, Loader2, Zap, Mic, BookOpen, Volume2, AlertCircle } from "lucide-react";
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
      {/* Bolt-style Floating Prompt / Ingestion Card */}
      <div
        onDrop={handleDrop}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onClick={() => !isUploading && fileInputRef.current?.click()}
        className={`group relative rounded-3xl p-6 sm:p-7 transition-all duration-200 cursor-pointer border backdrop-blur-2xl ${
          isDragOver
            ? "border-bolt-400 bg-[#0f172a]/95 shadow-[0_0_80px_rgba(0,102,255,0.5)] scale-[1.01]"
            : "border-blue-500/25 bg-[#090e1c]/90 hover:border-blue-400/45 hover:bg-[#0c1428]/95 shadow-[0_0_60px_-15px_rgba(0,102,255,0.35)]"
        } ${isUploading ? "pointer-events-none opacity-80" : ""}`}
      >
        <input
          ref={fileInputRef}
          type="file"
          accept={AUDIO_CONSTRAINTS.SUPPORTED_EXTENSIONS.join(",")}
          onChange={handleFileInputChange}
          className="hidden"
        />

        <div className="min-h-[110px] flex flex-col justify-between">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-xl bg-white/[0.06] border border-white/[0.08] flex items-center justify-center text-slate-300 group-hover:text-bolt-400 group-hover:border-bolt-500/30 transition">
              {isUploading ? (
                <Loader2 className="w-5 h-5 animate-spin text-bolt-400" />
              ) : (
                <UploadCloud className="w-5 h-5" />
              )}
            </div>
            <div>
              <p className="text-sm sm:text-base font-medium text-slate-200 group-hover:text-white transition">
                {isUploading ? "Uploading & extracting acoustic profile..." : "Drop your raw voice recording here..."}
              </p>
              <p className="text-xs text-slate-400 mt-1">
                Drag .mp3, .wav, or .m4a. False starts & dead air are pruned automatically.
              </p>
            </div>
          </div>

          {/* Bottom Bar styled like Bolt's (+ Plan Mic Clean now) */}
          <div className="flex items-center justify-between pt-4 mt-4 border-t border-white/[0.06]">
            <div className="flex items-center gap-2 text-slate-400 text-xs">
              <span className="w-7 h-7 rounded-lg bg-white/[0.06] border border-white/[0.08] flex items-center justify-center text-slate-300 group-hover:bg-white/[0.1] transition">
                <Plus className="w-4 h-4" />
              </span>
              <span className="hidden sm:inline text-[11px] text-slate-400">
                Studio crossfade enabled
              </span>
            </div>

            <button
              type="button"
              disabled={isUploading}
              className="flex items-center gap-2 px-5 py-2 rounded-xl bg-bolt-600 hover:bg-bolt-500 text-white text-xs font-semibold transition shadow-md shadow-bolt-600/30 group-hover:shadow-bolt-500/40"
            >
              <span>{isUploading ? "Processing..." : "Upload Voiceover"}</span>
              <span className="text-xs">➔</span>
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

      {/* Bolt-style 4 Quick Squircle Buttons below the box */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1">
        <button
          type="button"
          onClick={() => onSelectPreset(140)}
          className={`flex flex-col items-center justify-center p-3.5 rounded-2xl border transition ${
            selectedPresetMs === 140
              ? "bg-[#101b38] border-bolt-500/60 shadow-lg shadow-bolt-500/20"
              : "bg-[#0b101e]/80 border-white/[0.08] hover:border-white/[0.18] hover:bg-[#0e162b]"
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
          className={`flex flex-col items-center justify-center p-3.5 rounded-2xl border transition ${
            selectedPresetMs === 280
              ? "bg-[#101b38] border-bolt-500/60 shadow-lg shadow-bolt-500/20"
              : "bg-[#0b101e]/80 border-white/[0.08] hover:border-white/[0.18] hover:bg-[#0e162b]"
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
          className={`flex flex-col items-center justify-center p-3.5 rounded-2xl border transition ${
            selectedPresetMs === 420
              ? "bg-[#101b38] border-bolt-500/60 shadow-lg shadow-bolt-500/20"
              : "bg-[#0b101e]/80 border-white/[0.08] hover:border-white/[0.18] hover:bg-[#0e162b]"
          }`}
        >
          <div className="w-8 h-8 rounded-xl bg-white/[0.05] border border-white/[0.08] flex items-center justify-center text-sky-400 mb-1.5">
            <BookOpen className="w-4 h-4" />
          </div>
          <span className="text-xs font-semibold text-white">Podcast</span>
          <span className="text-[10px] text-slate-400 mt-0.5">420ms relaxed</span>
        </button>

        <div className="flex flex-col items-center justify-center p-3.5 rounded-2xl border bg-[#0b101e]/80 border-white/[0.08]">
          <div className="w-8 h-8 rounded-xl bg-white/[0.05] border border-white/[0.08] flex items-center justify-center text-emerald-400 mb-1.5">
            <Volume2 className="w-4 h-4" />
          </div>
          <span className="text-xs font-semibold text-white">Equal-Power</span>
          <span className="text-[10px] text-slate-400 mt-0.5">25ms crossfade</span>
        </div>
      </div>

      {/* Bolt-style Footer Pill Bar */}
      <div className="text-center pt-2">
        <p className="text-[11px] text-slate-400 inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-white/[0.03] border border-white/[0.06]">
          <span>Engineered with</span>
          <span className="font-semibold text-slate-200">✨ Gemini 2.5</span>
          <span>•</span>
          <span className="font-semibold text-slate-200">⚡ FFmpeg 9.0</span>
          <span>•</span>
          <span className="font-semibold text-slate-200">🛡️ Lossless WAV</span>
        </p>
      </div>
    </div>
  );
}
