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
} from "lucide-react";
import { formatSecondsToTimestamp } from "@/lib/utils";
import type { DenoiseResult } from "@/lib/noise-remover";

interface NoiseMasterPlayerProps {
  result: DenoiseResult;
  onReset: () => void;
}

export function NoiseMasterPlayer({ result, onReset }: NoiseMasterPlayerProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const wavesurferRef = useRef<WaveSurfer | null>(null);

  const [activeAudioMode, setActiveAudioMode] = useState<"denoised" | "original">("denoised");
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [isReady, setIsReady] = useState(false);
  const [volume, setVolume] = useState(1);
  const [isMuted, setIsMuted] = useState(false);

  const currentUrl =
    activeAudioMode === "denoised" ? result.cleanWavUrl : result.originalAudioUrl;

  useEffect(() => {
    if (!containerRef.current) return;

    setIsReady(false);
    setIsPlaying(false);

    const ws = WaveSurfer.create({
      container: containerRef.current,
      waveColor: activeAudioMode === "denoised" ? "#0284c7" : "#64748b",
      progressColor: activeAudioMode === "denoised" ? "#38bdf8" : "#94a3b8",
      cursorColor: "#60a5fa",
      cursorWidth: 2,
      barWidth: 3,
      barGap: 2,
      barRadius: 3,
      height: 80,
      url: currentUrl,
      normalize: true,
    });

    ws.on("ready", () => {
      setIsReady(true);
      if (currentTime > 0) {
        ws.setTime(currentTime);
      }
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
  }, [currentUrl, activeAudioMode]);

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
      const target = Math.max(0, Math.min(result.durationSec, current + seconds));
      wavesurferRef.current.setTime(target);
    }
  };

  const handleVolumeChange = (newVolume: number) => {
    setVolume(newVolume);
    setIsMuted(newVolume === 0);
    if (wavesurferRef.current) {
      wavesurferRef.current.setVolume(newVolume);
    }
  };

  const toggleMute = () => {
    if (isMuted) {
      setIsMuted(false);
      if (wavesurferRef.current) wavesurferRef.current.setVolume(volume || 1);
    } else {
      setIsMuted(true);
      if (wavesurferRef.current) wavesurferRef.current.setVolume(0);
    }
  };

  const handleSwitchAudio = (mode: "denoised" | "original") => {
    if (mode === activeAudioMode) return;
    const curr = wavesurferRef.current ? wavesurferRef.current.getCurrentTime() : 0;
    setCurrentTime(curr);
    setActiveAudioMode(mode);
  };

  return (
    <div className="w-full max-w-2xl mx-auto rounded-3xl bg-[#090e1c]/95 border border-blue-500/30 shadow-[0_0_80px_rgba(0,102,255,0.35)] backdrop-blur-2xl p-6 sm:p-8 space-y-6 animate-in fade-in duration-300">
      {/* Top Header with Status & A/B Comparison Toggle */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-white/[0.08]">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-2xl bg-sky-500/15 border border-sky-500/30 flex items-center justify-center text-sky-400 shrink-0">
            <Sparkles className="w-5 h-5" />
          </div>
          <div>
            <h4 className="text-base font-bold text-white flex items-center gap-2">
              <span>{result.profileUsed.name}</span>
              <span className="text-[10px] font-semibold uppercase px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                -{result.noiseFloorReductionDb} dB Noise Floor
              </span>
            </h4>
            <p className="text-xs text-slate-400 mt-0.5">{result.profileUsed.tagline}</p>
          </div>
        </div>

        {/* Instant A/B Comparison Switcher */}
        <div className="grid grid-cols-2 p-1 rounded-2xl bg-[#050814] border border-white/[0.08] w-48 sm:w-52 h-10 self-start sm:self-center shrink-0">
          <button
            type="button"
            onClick={() => handleSwitchAudio("denoised")}
            className={`flex items-center justify-center gap-1.5 h-full rounded-xl text-xs font-semibold transition-all cursor-pointer ${
              activeAudioMode === "denoised"
                ? "bg-bolt-600 text-white shadow-md shadow-bolt-600/40"
                : "text-slate-400 hover:text-white"
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>Denoised</span>
          </button>
          <button
            type="button"
            onClick={() => handleSwitchAudio("original")}
            className={`flex items-center justify-center gap-1.5 h-full rounded-xl text-xs font-semibold transition-all cursor-pointer ${
              activeAudioMode === "original"
                ? "bg-bolt-600 text-white shadow-md shadow-bolt-600/40"
                : "text-slate-400 hover:text-white"
            }`}
          >
            <span>Raw</span>
          </button>
        </div>
      </div>

      {/* Waveform Container */}
      <div className="relative rounded-2xl bg-[#030612]/90 border border-white/[0.06] p-4 pt-6">
        <div className="absolute top-2 left-3 flex items-center gap-2">
          <span
            className={`w-2 h-2 rounded-full ${
              activeAudioMode === "denoised" ? "bg-sky-400 animate-pulse" : "bg-slate-400"
            }`}
          />
          <span className="text-[10px] uppercase font-bold tracking-wider text-slate-400">
            {activeAudioMode === "denoised" ? "Clean Studio DSP Output" : "Original Raw Recording"}
          </span>
        </div>
        <div ref={containerRef} className="w-full cursor-pointer" />
      </div>

      {/* Playback Controls & Time */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        {/* Play/Pause & Skips */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={togglePlay}
            disabled={!isReady}
            className="w-12 h-12 rounded-2xl bg-bolt-600 hover:bg-bolt-500 disabled:opacity-40 text-white flex items-center justify-center transition shadow-lg shadow-bolt-600/40 cursor-pointer"
          >
            {isPlaying ? <Pause className="w-5 h-5 fill-current" /> : <Play className="w-5 h-5 fill-current ml-0.5" />}
          </button>

          <button
            type="button"
            onClick={() => handleSkip(-5)}
            disabled={!isReady}
            className="px-3 py-2 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] text-slate-300 text-xs font-mono border border-white/[0.08] transition"
          >
            -5s
          </button>

          <button
            type="button"
            onClick={() => handleSkip(5)}
            disabled={!isReady}
            className="px-3 py-2 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] text-slate-300 text-xs font-mono border border-white/[0.08] transition"
          >
            +5s
          </button>

          <button
            type="button"
            onClick={handleRestart}
            disabled={!isReady}
            className="w-9 h-9 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] text-slate-300 flex items-center justify-center border border-white/[0.08] transition"
          >
            <RotateCcw className="w-4 h-4" />
          </button>
        </div>

        {/* Volume & Timestamp */}
        <div className="flex items-center gap-4">
          <div className="hidden sm:flex items-center gap-2">
            <button
              type="button"
              onClick={toggleMute}
              className="text-slate-400 hover:text-white transition"
            >
              {isMuted ? <VolumeX className="w-4 h-4 text-rose-400" /> : <Volume2 className="w-4 h-4" />}
            </button>
            <input
              type="range"
              min="0"
              max="1"
              step="0.05"
              value={isMuted ? 0 : volume}
              onChange={(e) => handleVolumeChange(parseFloat(e.target.value))}
              className="w-16 accent-bolt-500 h-1.5 bg-slate-800 rounded cursor-pointer"
            />
          </div>

          <div className="text-right font-mono text-sm sm:text-base font-bold text-white">
            {formatSecondsToTimestamp(currentTime)}{" "}
            <span className="text-slate-500 font-normal">/</span>{" "}
            <span className="text-bolt-400">{formatSecondsToTimestamp(result.durationSec)}</span>
          </div>
        </div>
      </div>

      {/* Dual Download Buttons - Strictly Identical Height & Equal Width Grid */}
      <div className="pt-4 border-t border-white/[0.08] grid grid-cols-1 sm:grid-cols-2 gap-3 items-stretch">
        <a
          href={result.cleanWavUrl}
          download="denoised-studio-voiceover.wav"
          className="flex items-center justify-center gap-2 px-4 h-12 rounded-2xl bg-bolt-600 hover:bg-bolt-500 text-white text-xs sm:text-sm font-bold transition shadow-lg shadow-bolt-600/35 text-center whitespace-nowrap"
        >
          <Download className="w-4 h-4 shrink-0" />
          <span>Studio WAV (Lossless)</span>
        </a>

        <a
          href={result.cleanMp3Url}
          download="denoised-studio-voiceover.mp3"
          className="flex items-center justify-center gap-2 px-4 h-12 rounded-2xl bg-white/[0.05] hover:bg-white/[0.1] text-white text-xs sm:text-sm font-semibold border border-white/[0.08] transition text-center whitespace-nowrap"
        >
          <Download className="w-4 h-4 shrink-0" />
          <span>MP3 Audio (320 kbps)</span>
        </a>
      </div>

      {/* Clean Another File Button */}
      <div className="flex justify-center pt-2">
        <button
          type="button"
          onClick={onReset}
          className="text-xs text-slate-400 hover:text-white underline underline-offset-4 transition cursor-pointer"
        >
          ← Clean Another Audio File
        </button>
      </div>
    </div>
  );
}
