"use client";

import React from "react";
import { Play, Pause, RefreshCw, CheckCircle2, XCircle } from "lucide-react";
import type { SpokenTakeChunk } from "@/types/acoustic";
import { formatSecondsToTimestamp } from "@/lib/utils";

interface TakeCardProps {
  take: SpokenTakeChunk;
  fileId: string;
  isPlaying: boolean;
  onTogglePlay: (chunkId: string, start: number, end: number) => void;
  onSwapTake: (groupId: string, targetChunkId: string) => void;
  onToggleSelection: (chunkId: string) => void;
}

export function TakeCard({
  take,
  fileId,
  isPlaying,
  onTogglePlay,
  onSwapTake,
  onToggleSelection,
}: TakeCardProps) {
  const isSelected = take.isSelected;
  const hasAlternatives = take.totalTakesInGroup > 1;

  const getRejectionLabel = (reason?: string | null) => {
    switch (reason) {
      case "FALSE_START":
        return "False Start / Incomplete";
      case "DUPLICATE_SUPERSEDED":
        return "Duplicate Retake";
      case "LOW_ENERGY_MUMBLE":
        return "Low Energy / Hesitation";
      default:
        return "Excluded";
    }
  };

  return (
    <div
      className={`rounded-2xl border p-4 sm:p-4.5 transition-all duration-200 relative backdrop-blur-xl ${
        isSelected
          ? "border-emerald-500/40 bg-[#06141b]/70 shadow-sm shadow-emerald-500/5"
          : "border-rose-500/25 bg-[#170a12]/60 opacity-85 hover:opacity-100"
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2.5 pb-2.5 border-b border-white/[0.06]">
        <div className="flex items-center gap-2">
          {isSelected ? (
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 text-[11px] font-semibold">
              <CheckCircle2 className="w-3 h-3" />
              <span>Take {take.takeIndex} • Selected</span>
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-rose-500/15 text-rose-400 border border-rose-500/30 text-[11px] font-semibold">
              <XCircle className="w-3 h-3" />
              <span>Take {take.takeIndex} • {getRejectionLabel(take.rejectionReason)}</span>
            </span>
          )}

          <span className="text-[11px] text-slate-400 font-mono">
            {formatSecondsToTimestamp(take.startTimeSec)} → {formatSecondsToTimestamp(take.endTimeSec)}
          </span>
          <span className="text-[11px] text-slate-500">
            ({take.durationSec.toFixed(1)}s)
          </span>
        </div>

        <div className="flex items-center gap-2">
          <span className="text-[10px] px-2 py-0.5 rounded-full bg-white/[0.05] border border-white/[0.08] text-slate-300 font-mono">
            Energy: {Math.round(take.cadenceEnergyScore * 100)}%
          </span>
        </div>
      </div>

      <div className="py-3">
        <p
          className={`text-sm leading-relaxed ${
            isSelected ? "text-slate-100 font-medium" : "text-slate-400 italic line-through decoration-rose-500/40"
          }`}
        >
          &ldquo;{take.transcript}&rdquo;
        </p>
      </div>

      <div className="flex items-center justify-between pt-2 border-t border-white/[0.06]">
        <button
          type="button"
          onClick={() => onTogglePlay(take.chunkId, take.startTimeSec, take.endTimeSec)}
          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border transition ${
            isPlaying
              ? "bg-bolt-600 text-white border-bolt-400 shadow-md shadow-bolt-600/30"
              : "bg-white/[0.05] hover:bg-white/[0.1] text-slate-200 border-white/[0.08]"
          }`}
        >
          {isPlaying ? (
            <>
              <Pause className="w-3.5 h-3.5 fill-current" />
              <span>Auditioning...</span>
            </>
          ) : (
            <>
              <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
              <span>Play Take</span>
            </>
          )}
        </button>

        <div>
          {!isSelected && hasAlternatives ? (
            <button
              type="button"
              onClick={() => onSwapTake(take.groupId, take.chunkId)}
              className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-bolt-600 hover:bg-bolt-500 text-white text-xs font-semibold shadow-sm transition"
              title="Elect this take and discard the alternative"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Use this Take Instead</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => onToggleSelection(take.chunkId)}
              className={`text-xs px-2.5 py-1.5 rounded-xl font-medium border transition ${
                isSelected
                  ? "text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 border-white/[0.08] hover:border-rose-500/20"
                  : "text-emerald-400 hover:bg-emerald-500/10 border-emerald-500/30"
              }`}
            >
              {isSelected ? "Exclude from Master" : "Include in Master"}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
