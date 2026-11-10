"use client";

import React, { useEffect, useRef, useState } from "react";
import WaveSurfer from "wavesurfer.js";
import {
  Play,
  Pause,
  RotateCcw,
  Volume2,
  VolumeX,
  Download,
  Sparkles,
  CheckCircle2,
  Clock,
  Scissors,
  Share2,
} from "lucide-react";
import { formatSecondsToTimestamp } from "@/lib/utils";

interface FinalMasterPlayerProps {
  cleanWavUrl: string;
  cleanMp3Url: string;
  finalDurationSec: number;
  timeSavedSec: number;
  originalDurationSec: number;
  selectedTakeCount: number;
  gapMs: number;
}

export function FinalMasterPlayer({
  cleanWavUrl,
  cleanMp3Url,
  finalDurationSec,
  timeSavedSec,
  originalDurationSec,
  selectedTakeCount,
  gapMs,
}: FinalMasterPlayerProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const wavesurferRef = useRef<WaveSurfer | null>(null);

  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [isReady, setIsReady] = useState(false);
  const [volume, setVolume] = useState(1);
  const [isMuted, setIsMuted] = useState(false);

  useEffect(() => {
    if (!containerRef.current) return;

    const ws = WaveSurfer.create({
      container: containerRef.current,
      waveColor: "#1e293b",
      progressColor: "#10b981",
      cursorColor: "#34d399",
      cursorWidth: 2,
      barWidth: 3,
      barGap: 2,
      barRadius: 3,
      height: 80,
      url: cleanWavUrl,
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
  }, [cleanWavUrl]);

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

  const handleSkip = (seconds: number) => {
    if (wavesurferRef.current) {
      const current = wavesurferRef.current.getCurrentTime();
      const target = Math.max(0, Math.min(finalDurationSec, current + seconds));
      wavesurferRef.current.setTime(target);
    }
  };

  const handleVolumeChange = (newVol: number) => {
    setVolume(newVol);
    setIsMuted(newVol === 0);
    if (wavesurferRef.current) {
      wavesurferRef.current.setVolume(newVol);
    }
  };

  const toggleMute = () => {
    if (wavesurferRef.current) {
      if (isMuted) {
        wavesurferRef.current.setVolume(volume || 1);
        setIsMuted(false);
      } else {
        wavesurferRef.current.setVolume(0);
        setIsMuted(true);
      }
    }
  };

  const percentSaved =
    originalDurationSec > 0
      ? Math.round((timeSavedSec / originalDurationSec) * 100)
      : 0;

  return (
    <div className="p-6 sm:p-8 rounded-3xl bg-studio-900/90 border-2 border-emerald-500/40 shadow-2xl space-y-6 animate-in fade-in duration-300">
      {/* Header Banner */}
      <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-studio-800">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-2xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-400 shadow-inner">
            <Sparkles className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-base sm:text-lg font-bold text-white tracking-tight">
                Master Clean Voiceover
              </h3>
              <span className="text-[10px] uppercase font-bold tracking-wider px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                Production Ready
              </span>
            </div>
            <p className="text-xs text-studio-400 mt-0.5">
              Fumbles purged • {gapMs}ms natural cadence • 25ms equal-power crossfade
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <span className="text-xs text-emerald-400 font-mono px-3 py-1 rounded-xl bg-emerald-500/10 border border-emerald-500/20">
            {selectedTakeCount} Takes Stitched
          </span>
        </div>
      </div>

      {/* Metrics Row */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-left">
        <div className="p-3.5 rounded-2xl bg-studio-950 border border-studio-800">
          <span className="text-[11px] text-studio-400">Original Raw Audio</span>
          <div className="text-sm sm:text-base font-bold text-studio-300 font-mono mt-0.5">
            {formatSecondsToTimestamp(originalDurationSec)}
          </div>
        </div>

        <div className="p-3.5 rounded-2xl bg-studio-950 border border-studio-800">
          <span className="text-[11px] text-studio-400">Final Clean Master</span>
          <div className="text-sm sm:text-base font-bold text-emerald-400 font-mono mt-0.5">
            {formatSecondsToTimestamp(finalDurationSec)}
          </div>
        </div>

        <div className="p-3.5 rounded-2xl bg-studio-950 border border-studio-800">
          <span className="text-[11px] text-studio-400">Dead Air & Fumbles Cut</span>
          <div className="text-sm sm:text-base font-bold text-amber-400 font-mono mt-0.5">
            {timeSavedSec.toFixed(1)}s{" "}
            <span className="text-xs font-normal text-studio-400">({percentSaved}%)</span>
          </div>
        </div>

        <div className="p-3.5 rounded-2xl bg-studio-950 border border-studio-800">
          <span className="text-[11px] text-studio-400">Click & Pop Filter</span>
          <div className="text-sm sm:text-base font-bold text-sky-400 font-mono mt-0.5">
            0.0 dB Transient
          </div>
        </div>
      </div>

      {/* Waveform Canvas */}
      <div className="p-4 rounded-2xl bg-studio-950 border border-studio-800">
        <div
          ref={containerRef}
          className={`w-full transition-opacity duration-200 ${
            isReady ? "opacity-100" : "opacity-40 animate-pulse"
          }`}
        />
      </div>

      {/* Player Controls */}
      <div className="flex flex-wrap items-center justify-between gap-4 pt-1">
        <div className="flex items-center gap-2 sm:gap-3">
          <button
            type="button"
            onClick={togglePlay}
            disabled={!isReady}
            className="w-12 h-12 rounded-2xl bg-emerald-500 hover:bg-emerald-600 disabled:opacity-40 text-slate-950 flex items-center justify-center transition shadow-lg shadow-emerald-500/20"
          >
            {isPlaying ? (
              <Pause className="w-5 h-5 fill-current" />
            ) : (
              <Play className="w-5 h-5 fill-current ml-0.5" />
            )}
          </button>

          <button
            type="button"
            onClick={() => handleSkip(-5)}
            disabled={!isReady}
            className="px-2.5 py-1.5 rounded-xl bg-studio-800 hover:bg-studio-700 text-studio-300 text-xs font-mono border border-studio-700 transition"
            title="Rewind 5s"
          >
            -5s
          </button>

          <button
            type="button"
            onClick={() => handleSkip(5)}
            disabled={!isReady}
            className="px-2.5 py-1.5 rounded-xl bg-studio-800 hover:bg-studio-700 text-studio-300 text-xs font-mono border border-studio-700 transition"
            title="Forward 5s"
          >
            +5s
          </button>

          <button
            type="button"
            onClick={handleRestart}
            disabled={!isReady}
            className="w-9 h-9 rounded-xl bg-studio-800 hover:bg-studio-700 disabled:opacity-40 text-studio-300 flex items-center justify-center transition border border-studio-700"
            title="Restart from beginning"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Volume & Time Display */}
        <div className="flex items-center gap-4">
          <div className="hidden sm:flex items-center gap-2">
            <button
              type="button"
              onClick={toggleMute}
              className="text-studio-400 hover:text-white transition"
            >
              {isMuted ? (
                <VolumeX className="w-4 h-4 text-rose-400" />
              ) : (
                <Volume2 className="w-4 h-4" />
              )}
            </button>
            <input
              type="range"
              min="0"
              max="1"
              step="0.05"
              value={isMuted ? 0 : volume}
              onChange={(e) => handleVolumeChange(parseFloat(e.target.value))}
              className="w-16 accent-emerald-500 h-1.5 bg-studio-800 rounded cursor-pointer"
            />
          </div>

          <div className="text-right">
            <div className="font-mono text-sm sm:text-base font-bold text-white">
              {formatSecondsToTimestamp(currentTime)}{" "}
              <span className="text-studio-500 font-normal">/</span>{" "}
              <span className="text-emerald-400">
                {formatSecondsToTimestamp(finalDurationSec)}
              </span>
            </div>
            <span className="text-[10px] text-studio-500 uppercase font-semibold tracking-wider">
              Master Clean Track
            </span>
          </div>
        </div>
      </div>

      {/* Dual Download Action Buttons */}
      <div className="pt-4 border-t border-studio-800 flex flex-col sm:flex-row items-center gap-3">
        <a
          href={cleanWavUrl}
          download="clean-voiceover-master.wav"
          className="w-full sm:flex-1 flex items-center justify-center gap-2 px-5 py-3.5 rounded-2xl bg-emerald-500 hover:bg-emerald-600 text-slate-950 text-xs sm:text-sm font-bold transition shadow-lg shadow-emerald-500/25"
        >
          <Download className="w-4 h-4" />
          <span>Download Studio WAV (Lossless 48kHz / 24-bit)</span>
        </a>

        <a
          href={cleanMp3Url}
          download="clean-voiceover-master.mp3"
          className="w-full sm:flex-1 flex items-center justify-center gap-2 px-5 py-3.5 rounded-2xl bg-studio-800 hover:bg-studio-700 text-white text-xs sm:text-sm font-semibold border border-studio-700 transition"
        >
          <Download className="w-4 h-4" />
          <span>Download MP3 (320 kbps High Bitrate)</span>
        </a>
      </div>
    </div>
  );
}
