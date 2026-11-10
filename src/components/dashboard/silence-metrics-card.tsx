"use client";

import React from "react";
import { Scissors, ShieldCheck, Sparkles, Loader2 } from "lucide-react";
import type { SilenceDetectionResult } from "@/services/audio/silence-detector.service";
import { formatSecondsToTimestamp } from "@/lib/utils";

interface SilenceMetricsCardProps {
  result: SilenceDetectionResult | null;
  isAnalyzing: boolean;
  onRunAnalysis: () => void;
}

export function SilenceMetricsCard({
  result,
  isAnalyzing,
  onRunAnalysis,
}: SilenceMetricsCardProps) {
  if (!result) {
    return (
      <div className="p-6 rounded-3xl bg-[#0b101e]/90 border border-white/[0.12] flex flex-col sm:flex-row items-center justify-between gap-4 shadow-xl backdrop-blur-xl">
        <div>
          <h4 className="text-base font-semibold text-white">Silence & Speech Slicing</h4>
          <p className="text-xs text-slate-400 mt-1">
            Detect dead-air zones and isolate clean speech segments with 60ms pre-pad and 80ms post-pad respiration cushions.
          </p>
        </div>

        <button
          onClick={onRunAnalysis}
          disabled={isAnalyzing}
          className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-bolt-600 hover:bg-bolt-500 disabled:opacity-50 text-white text-xs font-semibold transition shadow-lg shadow-bolt-600/30 shrink-0"
        >
          {isAnalyzing ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Analyzing Acoustic Profile...</span>
            </>
          ) : (
            <>
              <Sparkles className="w-4 h-4" />
              <span>Analyze Silences & Speech</span>
            </>
          )}
        </button>
      </div>
    );
  }

  const deadAirPercent =
    result.totalAudioDurationSec > 0
      ? Math.round(
          (result.totalDeadAirRemovedSec / result.totalAudioDurationSec) * 100
        )
      : 0;

  return (
    <div className="p-6 rounded-3xl bg-[#0b101e]/90 border border-white/[0.12] shadow-2xl space-y-5 animate-in fade-in duration-200 backdrop-blur-xl">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-white/[0.08]">
        <div>
          <h4 className="text-sm font-semibold text-white flex items-center gap-2">
            <Scissors className="w-4 h-4 text-bolt-400" />
            <span>Acoustic Silence Detection Report</span>
          </h4>
          <p className="text-xs text-slate-400 mt-0.5">
            Dead-air trimmed with psychoacoustic breath cushions.
          </p>
        </div>

        <div className="flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/[0.05] border border-white/[0.08] text-slate-300 text-xs font-mono">
          <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
          <span>+60ms / +80ms Guard Active</span>
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5 text-left">
        <div className="p-3.5 rounded-2xl bg-[#060913] border border-white/[0.06]">
          <span className="text-[11px] text-slate-400 font-medium">Raw Duration</span>
          <div className="text-base font-bold text-white font-mono mt-1">
            {formatSecondsToTimestamp(result.totalAudioDurationSec)}
          </div>
        </div>

        <div className="p-3.5 rounded-2xl bg-[#060913] border border-white/[0.06]">
          <span className="text-[11px] text-slate-400 font-medium">Spoken Audio</span>
          <div className="text-base font-bold text-emerald-400 font-mono mt-1">
            {formatSecondsToTimestamp(result.totalSpeechDurationSec)}
          </div>
        </div>

        <div className="p-3.5 rounded-2xl bg-[#060913] border border-white/[0.06]">
          <span className="text-[11px] text-slate-400 font-medium">Dead Air Removed</span>
          <div className="text-base font-bold text-amber-400 font-mono mt-1">
            {result.totalDeadAirRemovedSec.toFixed(1)}s{" "}
            <span className="text-xs font-normal text-slate-400">({deadAirPercent}%)</span>
          </div>
        </div>

        <div className="p-3.5 rounded-2xl bg-[#060913] border border-white/[0.06]">
          <span className="text-[11px] text-slate-400 font-medium">Spoken Segments</span>
          <div className="text-base font-bold text-bolt-400 font-mono mt-1">
            {result.speechSegments.length} Takes
          </div>
        </div>
      </div>
    </div>
  );
}
