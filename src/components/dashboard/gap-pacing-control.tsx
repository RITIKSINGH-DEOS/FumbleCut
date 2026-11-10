"use client";

import React from "react";
import { Sliders, Zap, Mic, BookOpen, Wand2, Loader2, Volume2 } from "lucide-react";
import { CADENCE_PRESETS } from "@/lib/constants";
import { formatSecondsToTimestamp } from "@/lib/utils";

interface GapPacingControlProps {
  gapMs: number;
  onGapChange: (val: number) => void;
  selectedTakeCount: number;
  selectedTakesDurationSec: number;
  rawDurationSec: number;
  isCompiling: boolean;
  onCompile: () => void;
}

export function GapPacingControl({
  gapMs,
  onGapChange,
  selectedTakeCount,
  selectedTakesDurationSec,
  rawDurationSec,
  isCompiling,
  onCompile,
}: GapPacingControlProps) {
  const totalGapsDurationSec =
    selectedTakeCount > 1 ? ((selectedTakeCount - 1) * gapMs) / 1000 : 0;
  const estimatedFinalSec = Math.max(0, selectedTakesDurationSec + totalGapsDurationSec);
  const estimatedTimeSavedSec = Math.max(0, rawDurationSec - estimatedFinalSec);

  const getPacingDescriptor = (ms: number) => {
    if (ms <= 160) return "⚡ Ultra-Fast (Shorts & Reels retention)";
    if (ms <= 320) return "🎙️ Natural Conversational (YouTube standard)";
    return "📖 Spacious & Relaxed (Podcast / Narration)";
  };

  return (
    <div className="p-6 rounded-3xl bg-[#0b101e]/90 border border-white/[0.12] shadow-2xl space-y-6 animate-in fade-in duration-200 backdrop-blur-xl">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-white/[0.08]">
        <div>
          <div className="flex items-center gap-2">
            <Sliders className="w-4 h-4 text-bolt-400" />
            <h4 className="text-base font-semibold text-white">Cadence & Pacing Control</h4>
          </div>
          <p className="text-xs text-slate-400 mt-0.5">
            Adjust the breathing gap between phrases. Crossfaded smoothly with zero clicking.
          </p>
        </div>

        <div className="flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/[0.05] border border-white/[0.08] text-xs font-mono text-bolt-400">
          <Volume2 className="w-3.5 h-3.5" />
          <span>25ms Equal-Power Crossfade</span>
        </div>
      </div>

      {/* Preset Buttons */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <button
          type="button"
          onClick={() => onGapChange(CADENCE_PRESETS.shorts.gapMs)}
          className={`p-3.5 rounded-2xl border text-left transition ${
            gapMs === CADENCE_PRESETS.shorts.gapMs
              ? "bg-[#101b38] border-bolt-500/70 text-white shadow-lg shadow-bolt-500/20"
              : "bg-[#060913] border-white/[0.06] text-slate-300 hover:border-white/[0.15] hover:bg-[#0c1222]"
          }`}
        >
          <div className="flex items-center justify-between mb-1">
            <span className="text-xs font-bold flex items-center gap-1.5">
              <Zap className="w-3.5 h-3.5 text-amber-400" />
              <span>{CADENCE_PRESETS.shorts.label}</span>
            </span>
            <span className="text-[11px] font-mono text-bolt-400 font-semibold">
              {CADENCE_PRESETS.shorts.gapMs}ms
            </span>
          </div>
          <p className="text-[11px] text-slate-400">
            {CADENCE_PRESETS.shorts.description}
          </p>
        </button>

        <button
          type="button"
          onClick={() => onGapChange(CADENCE_PRESETS.standard.gapMs)}
          className={`p-3.5 rounded-2xl border text-left transition ${
            gapMs === CADENCE_PRESETS.standard.gapMs
              ? "bg-[#101b38] border-bolt-500/70 text-white shadow-lg shadow-bolt-500/20"
              : "bg-[#060913] border-white/[0.06] text-slate-300 hover:border-white/[0.15] hover:bg-[#0c1222]"
          }`}
        >
          <div className="flex items-center justify-between mb-1">
            <span className="text-xs font-bold flex items-center gap-1.5">
              <Mic className="w-3.5 h-3.5 text-bolt-400" />
              <span>{CADENCE_PRESETS.standard.label}</span>
            </span>
            <span className="text-[11px] font-mono text-bolt-400 font-semibold">
              {CADENCE_PRESETS.standard.gapMs}ms
            </span>
          </div>
          <p className="text-[11px] text-slate-400">
            {CADENCE_PRESETS.standard.description}
          </p>
        </button>

        <button
          type="button"
          onClick={() => onGapChange(CADENCE_PRESETS.relaxed.gapMs)}
          className={`p-3.5 rounded-2xl border text-left transition ${
            gapMs === CADENCE_PRESETS.relaxed.gapMs
              ? "bg-[#101b38] border-bolt-500/70 text-white shadow-lg shadow-bolt-500/20"
              : "bg-[#060913] border-white/[0.06] text-slate-300 hover:border-white/[0.15] hover:bg-[#0c1222]"
          }`}
        >
          <div className="flex items-center justify-between mb-1">
            <span className="text-xs font-bold flex items-center gap-1.5">
              <BookOpen className="w-3.5 h-3.5 text-sky-400" />
              <span>{CADENCE_PRESETS.relaxed.label}</span>
            </span>
            <span className="text-[11px] font-mono text-bolt-400 font-semibold">
              {CADENCE_PRESETS.relaxed.gapMs}ms
            </span>
          </div>
          <p className="text-[11px] text-slate-400">
            {CADENCE_PRESETS.relaxed.description}
          </p>
        </button>
      </div>

      {/* Interactive Slider */}
      <div className="p-4 rounded-2xl bg-[#060913] border border-white/[0.06] space-y-3">
        <div className="flex items-center justify-between text-xs">
          <span className="font-medium text-slate-300">Custom Silence Gap:</span>
          <span className="font-mono font-bold text-bolt-400 text-sm">
            {gapMs} ms
          </span>
        </div>

        <input
          type="range"
          min="80"
          max="500"
          step="10"
          value={gapMs}
          onChange={(e) => onGapChange(parseInt(e.target.value, 10))}
          className="w-full accent-bolt-500 h-2 bg-slate-800 rounded-lg cursor-pointer"
        />

        <div className="flex items-center justify-between text-[11px] text-slate-500">
          <span>80ms (Ultra Snappy)</span>
          <span className="text-slate-400 font-medium">
            {getPacingDescriptor(gapMs)}
          </span>
          <span>500ms (Spacious)</span>
        </div>
      </div>

      {/* Assembly Bar & Render Action */}
      <div className="flex flex-col sm:flex-row items-center justify-between gap-4 pt-2">
        <div className="flex items-center gap-4 text-xs">
          <div>
            <span className="text-slate-500 block text-[10px] uppercase font-bold">
              Estimated Master Runtime
            </span>
            <span className="font-mono text-base font-bold text-white">
              {formatSecondsToTimestamp(estimatedFinalSec)}
            </span>
          </div>

          <div className="h-7 w-[1px] bg-white/[0.08]" />

          <div>
            <span className="text-slate-500 block text-[10px] uppercase font-bold">
              Dead Air & Fumbles Eliminated
            </span>
            <span className="font-mono text-base font-bold text-emerald-400">
              ~{estimatedTimeSavedSec.toFixed(1)}s
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={onCompile}
          disabled={isCompiling || selectedTakeCount === 0}
          className="w-full sm:w-auto flex items-center justify-center gap-2 px-6 py-3 rounded-2xl bg-bolt-600 hover:bg-bolt-500 disabled:opacity-40 text-white text-xs font-bold transition shadow-lg shadow-bolt-600/35"
        >
          {isCompiling ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Crossfading Audio Takes...</span>
            </>
          ) : (
            <>
              <Wand2 className="w-4 h-4" />
              <span>Stitch & Render Clean Master</span>
            </>
          )}
        </button>
      </div>
    </div>
  );
}
