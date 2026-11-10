"use client";

import React, { useState, useRef } from "react";
import { UploadCloud, Music, AlertCircle, Loader2 } from "lucide-react";
import { AUDIO_CONSTRAINTS } from "@/lib/constants";
import { formatBytes } from "@/lib/utils";

interface AudioDropzoneProps {
  onFileSelected: (file: File) => void;
  isUploading: boolean;
}

export function AudioDropzone({ onFileSelected, isUploading }: AudioDropzoneProps) {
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
    <div className="w-full max-w-2xl mx-auto">
      <div
        onDrop={handleDrop}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onClick={() => !isUploading && fileInputRef.current?.click()}
        className={`relative group cursor-pointer border-2 border-dashed rounded-3xl p-8 sm:p-12 text-center transition-all duration-200 ${
          isDragOver
            ? "border-emerald-500 bg-emerald-500/5 scale-[1.01]"
            : "border-studio-800 bg-studio-900/40 hover:border-studio-700 hover:bg-studio-900/70"
        } ${isUploading ? "pointer-events-none opacity-80" : ""}`}
      >
        <input
          ref={fileInputRef}
          type="file"
          accept={AUDIO_CONSTRAINTS.SUPPORTED_EXTENSIONS.join(",")}
          onChange={handleFileInputChange}
          className="hidden"
        />

        <div className="flex flex-col items-center">
          <div
            className={`w-16 h-16 rounded-2xl flex items-center justify-center mb-4 transition-colors ${
              isDragOver
                ? "bg-emerald-500/20 text-emerald-400"
                : "bg-studio-800 text-studio-300 group-hover:text-emerald-400 group-hover:bg-studio-800/80"
            }`}
          >
            {isUploading ? (
              <Loader2 className="w-8 h-8 animate-spin text-emerald-400" />
            ) : (
              <UploadCloud className="w-8 h-8" />
            )}
          </div>

          <h3 className="text-base sm:text-lg font-semibold text-white mb-1">
            {isUploading ? "Uploading & Probing Audio..." : "Drop your raw voice recording here"}
          </h3>
          <p className="text-xs sm:text-sm text-studio-400 max-w-sm mb-4">
            Supports MP3, WAV, M4A, FLAC up to 100 MB. Fumbles and dead air are detected automatically.
          </p>

          <button
            type="button"
            disabled={isUploading}
            className="px-4 py-2 rounded-xl bg-studio-800 hover:bg-studio-700 text-white text-xs font-medium border border-studio-700 transition"
          >
            Browse Audio Files
          </button>
        </div>
      </div>

      {errorMessage && (
        <div className="mt-3.5 flex items-center gap-2 p-3 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-300 text-xs animate-in fade-in">
          <AlertCircle className="w-4 h-4 shrink-0 text-rose-400" />
          <span>{errorMessage}</span>
        </div>
      )}
    </div>
  );
}
