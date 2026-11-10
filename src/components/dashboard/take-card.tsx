"use client";

import React from "react";
import { Play, Pause, RefreshCw, CheckCircle2, XCircle, AlertTriangle } from "lucide-react";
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
      className={`rounded-2xl border p-4 sm:p-4.5 transition-all duration-200 relative ${
        isSelected
          ? "border-emerald-500/40 bg-emerald-500/[0.04] shadow-sm shadow-emerald-500/5"
          : "border-rose-500/30 bg-rose-500/[0.03] opacity-85 hover:opacity-100"
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2.5 pb-2.5 border-b border-studio-800/80">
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

          <span className="text-[11px] text-studio-400 font-mono">
            {formatSecondsToTimestamp(take.startTimeSec)} → {formatSecondsToTimestamp(take.endTimeSec)}
          </span>
          <span className="text-[11px] text-studio-500">
            ({take.durationSec.toFixed(1)}s)
          </span>
        </div>

        <div className="flex items-center gap-2">
          <span className="text-[10px] px-2 py-0.5 rounded bg-studio-800 text-studio-400 font-mono">
            Energy: {Math.round(take.cadenceEnergyScore * 100)}%
          </span>
        </div>
      </div>

      <div className="py-3">
        <p
          className={`text-sm leading-relaxed ${
            isSelected ? "text-slate-100 font-medium" : "text-studio-400 italic line-through decoration-rose-500/40"
          }`}
        >
          &ldquo;{take.transcript}&rdquo;
        </p>
      </div>

      <div className="flex items-center justify-between pt-2 border-t border-studio-800/60">
        <button
          type="button"
          onClick={() => onTogglePlay(take.chunkId, take.startTimeSec, take.endTimeSec)}
          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium border transition ${
            isPlaying
              ? "bg-emerald-500 text-slate-950 border-emerald-400 shadow-md shadow-emerald-500/20"
              : "bg-studio-800 hover:bg-studio-700 text-studio-200 border-studio-700"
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
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-studio-800 hover:bg-studio-700 text-emerald-400 hover:text-emerald-300 text-xs font-semibold border border-studio-700 transition"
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
                  ? "text-studio-400 hover:text-rose-400 hover:bg-rose-500/10 border-studio-800 hover:border-rose-500/20"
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
