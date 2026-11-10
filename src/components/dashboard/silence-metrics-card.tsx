"use client";

import React from "react";
import { Scissors, Clock, VolumeX, ShieldCheck, Sparkles, Loader2 } from "lucide-react";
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
      <div className="p-6 rounded-3xl bg-studio-900/60 border border-studio-800 flex flex-col sm:flex-row items-center justify-between gap-4">
        <div>
          <h4 className="text-base font-semibold text-white">Silence & Speech Slicing</h4>
          <p className="text-xs text-studio-400 mt-1">
            Detect dead-air zones and isolate clean speech segments with 60ms pre-pad and 80ms post-pad respiration cushions.
          </p>
        </div>

        <button
          onClick={onRunAnalysis}
          disabled={isAnalyzing}
          className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-600 disabled:opacity-50 text-slate-950 text-xs font-semibold transition shadow-lg shadow-emerald-500/20 shrink-0"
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
    <div className="p-6 rounded-3xl bg-studio-900/60 border border-studio-800 shadow-xl space-y-5 animate-in fade-in duration-200">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-studio-800">
        <div>
          <h4 className="text-sm font-semibold text-white flex items-center gap-2">
            <Scissors className="w-4 h-4 text-emerald-400" />
            <span>Acoustic Silence Detection Report</span>
          </h4>
          <p className="text-xs text-studio-400 mt-0.5">
            Dead-air trimmed with psychoacoustic breath cushions.
          </p>
        </div>

        <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-studio-800 text-studio-300 text-xs font-mono">
          <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
          <span>+60ms / +80ms Guard Active</span>
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5 text-left">
        <div className="p-3.5 rounded-2xl bg-studio-950 border border-studio-800">
          <span className="text-[11px] text-studio-400 font-medium">Raw Duration</span>
          <div className="text-base font-bold text-white font-mono mt-1">
            {formatSecondsToTimestamp(result.totalAudioDurationSec)}
          </div>
        </div>

        <div className="p-3.5 rounded-2xl bg-studio-950 border border-studio-800">
          <span className="text-[11px] text-studio-400 font-medium">Spoken Audio</span>
          <div className="text-base font-bold text-emerald-400 font-mono mt-1">
            {formatSecondsToTimestamp(result.totalSpeechDurationSec)}
          </div>
        </div>

        <div className="p-3.5 rounded-2xl bg-studio-950 border border-studio-800">
          <span className="text-[11px] text-studio-400 font-medium">Dead Air Removed</span>
          <div className="text-base font-bold text-amber-400 font-mono mt-1">
            {result.totalDeadAirRemovedSec.toFixed(1)}s{" "}
            <span className="text-xs font-normal text-studio-400">({deadAirPercent}%)</span>
          </div>
        </div>

        <div className="p-3.5 rounded-2xl bg-studio-950 border border-studio-800">
          <span className="text-[11px] text-studio-400 font-medium">Spoken Segments</span>
          <div className="text-base font-bold text-sky-400 font-mono mt-1">
            {result.speechSegments.length} Takes
          </div>
        </div>
      </div>
    </div>
  );
}
