"use client";

import React, { useEffect, useRef, useState } from "react";
import WaveSurfer from "wavesurfer.js";
import { Play, Pause, RotateCcw, Volume2, FileAudio, Trash2 } from "lucide-react";
import type { AudioMetadata } from "@/types/acoustic";
import { formatSecondsToTimestamp, formatBytes } from "@/lib/utils";

interface WaveformPlayerProps {
  audioUrl: string;
  metadata: AudioMetadata;
  onReset: () => void;
}

export function WaveformPlayer({
  audioUrl,
  metadata,
  onReset,
}: WaveformPlayerProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const wavesurferRef = useRef<WaveSurfer | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [isReady, setIsReady] = useState(false);

  useEffect(() => {
    if (!containerRef.current) return;

    const ws = WaveSurfer.create({
      container: containerRef.current,
      waveColor: "#334155",
      progressColor: "#10b981",
      cursorColor: "#34d399",
      cursorWidth: 2,
      barWidth: 3,
      barGap: 2,
      barRadius: 2,
      height: 72,
      url: audioUrl,
      normalize: true,
    });

    ws.on("ready", () => {
      setIsReady(true);
    });

    ws.on("play", () => setIsPlaying(true));
    ws.on("pause", () => setIsPlaying(false));
    ws.on("timeupdate", (time) => setCurrentTime(time));
    ws.on("finish", () => {
      setIsPlaying(false);
      setCurrentTime(0);
    });

    wavesurferRef.current = ws;

    return () => {
      ws.destroy();
    };
  }, [audioUrl]);

  const togglePlay = () => {
    if (wavesurferRef.current) {
      wavesurferRef.current.playPause();
    }
  };

  const handleRestart = () => {
    if (wavesurferRef.current) {
      wavesurferRef.current.seekTo(0);
      wavesurferRef.current.play();
    }
  };

  return (
    <div className="w-full bg-studio-900/60 border border-studio-800 rounded-3xl p-6 sm:p-7 shadow-xl">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-5 border-b border-studio-800">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-studio-800 border border-studio-700 flex items-center justify-center text-emerald-400">
            <FileAudio className="w-4 h-4" />
          </div>
          <div>
            <h4 className="text-sm font-semibold text-white tracking-tight truncate max-w-[260px] sm:max-w-md">
              {metadata.originalFileName}
            </h4>
            <div className="flex items-center gap-2 text-[11px] text-studio-400 mt-0.5">
              <span>{formatBytes(metadata.fileSizeBytes)}</span>
              <span>•</span>
              <span>{metadata.sampleRate} Hz</span>
              <span>•</span>
              <span>{metadata.channels === 1 ? "Mono" : "Stereo"}</span>
              <span>•</span>
              <span className="uppercase">{metadata.format}</span>
            </div>
          </div>
        </div>

        <button
          onClick={onReset}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium text-studio-400 hover:text-rose-400 hover:bg-rose-500/10 border border-studio-800 hover:border-rose-500/20 transition"
        >
          <Trash2 className="w-3.5 h-3.5" />
          <span>Upload Another</span>
        </button>
      </div>

      <div className="py-6">
        <div
          ref={containerRef}
          className={`w-full transition-opacity duration-200 ${
            isReady ? "opacity-100" : "opacity-40 animate-pulse"
          }`}
        />
      </div>

      <div className="flex items-center justify-between pt-4 border-t border-studio-800">
        <div className="flex items-center gap-2">
          <button
            onClick={togglePlay}
            disabled={!isReady}
            className="w-10 h-10 rounded-xl bg-emerald-500 hover:bg-emerald-600 disabled:opacity-40 text-slate-950 flex items-center justify-center transition shadow-lg shadow-emerald-500/20"
          >
            {isPlaying ? (
              <Pause className="w-4 h-4 fill-current" />
            ) : (
              <Play className="w-4 h-4 fill-current ml-0.5" />
            )}
          </button>

          <button
            onClick={handleRestart}
            disabled={!isReady}
            className="w-9 h-9 rounded-xl bg-studio-800 hover:bg-studio-700 disabled:opacity-40 text-studio-300 flex items-center justify-center transition border border-studio-700"
            title="Restart from beginning"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="text-right">
          <div className="font-mono text-sm font-semibold text-white">
            {formatSecondsToTimestamp(currentTime)}{" "}
            <span className="text-studio-500 font-normal">/</span>{" "}
            <span className="text-studio-300">
              {formatSecondsToTimestamp(metadata.durationSec)}
            </span>
          </div>
          <span className="text-[10px] text-studio-500 uppercase tracking-wider font-semibold">
            Raw Recording
          </span>
        </div>
      </div>
    </div>
  );
}
