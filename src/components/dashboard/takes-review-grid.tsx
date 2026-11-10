"use client";

import React, { useState, useRef, useEffect } from "react";
import { TakeCard } from "./take-card";
import type { SpokenTakeChunk, RejectionReason } from "@/types/acoustic";
import { Layers } from "lucide-react";

interface TakesReviewGridProps {
  takes: SpokenTakeChunk[];
  fileId: string;
  audioSourceUrl?: string;
  onUpdateTakes: (newTakes: SpokenTakeChunk[]) => void;
}

export function TakesReviewGrid({
  takes,
  fileId,
  audioSourceUrl,
  onUpdateTakes,
}: TakesReviewGridProps) {
  const [activePlayingId, setActivePlayingId] = useState<string | null>(null);
  const [filterMode, setFilterMode] = useState<"all" | "retakes_only" | "selected_only">("all");
  const audioPlayerRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    return () => {
      if (audioPlayerRef.current) {
        audioPlayerRef.current.pause();
        audioPlayerRef.current = null;
      }
    };
  }, []);

  const handleTogglePlay = (chunkId: string, start: number, end: number) => {
    if (activePlayingId === chunkId) {
      if (audioPlayerRef.current) {
        audioPlayerRef.current.pause();
      }
      setActivePlayingId(null);
      return;
    }

    if (audioPlayerRef.current) {
      audioPlayerRef.current.pause();
    }

    // Instant browser-native slice auditioning using local audio source URL
    if (audioSourceUrl) {
      const audio = new Audio(audioSourceUrl);
      audio.currentTime = Math.max(0, start);

      const checkTime = () => {
        if (audio.currentTime >= end) {
          audio.pause();
          audio.removeEventListener("timeupdate", checkTime);
          setActivePlayingId(null);
        }
      };

      audio.addEventListener("timeupdate", checkTime);
      audio.onended = () => {
        audio.removeEventListener("timeupdate", checkTime);
        setActivePlayingId(null);
      };
      audio.onerror = () => {
        audio.removeEventListener("timeupdate", checkTime);
        setActivePlayingId(null);
      };

      audio.play().catch(() => setActivePlayingId(null));
      audioPlayerRef.current = audio;
      setActivePlayingId(chunkId);
      return;
    }

    const auditionUrl = `/api/audition?fileId=${fileId}&start=${start}&end=${end}`;
    const audio = new Audio(auditionUrl);

    audio.onended = () => {
      setActivePlayingId(null);
    };

    audio.onerror = () => {
      setActivePlayingId(null);
    };

    audio.play();
    audioPlayerRef.current = audio;
    setActivePlayingId(chunkId);
  };

  const handleSwapTake = (groupId: string, targetChunkId: string) => {
    const updated: SpokenTakeChunk[] = takes.map((t) => {
      if (t.groupId === groupId) {
        if (t.chunkId === targetChunkId) {
          return { ...t, isSelected: true, rejectionReason: null };
        } else {
          const fallbackReason: RejectionReason = "DUPLICATE_SUPERSEDED";
          return {
            ...t,
            isSelected: false,
            rejectionReason: t.rejectionReason || fallbackReason,
          };
        }
      }
      return t;
    });

    onUpdateTakes(updated);
  };

  const handleToggleSelection = (chunkId: string) => {
    const updated: SpokenTakeChunk[] = takes.map((t) => {
      if (t.chunkId === chunkId) {
        const fallbackReason: RejectionReason = "LOW_ENERGY_MUMBLE";
        return {
          ...t,
          isSelected: !t.isSelected,
          rejectionReason: !t.isSelected ? null : fallbackReason,
        };
      }
      return t;
    });

    onUpdateTakes(updated);
  };

  // Group takes by groupId
  const groupMap = new Map<string, SpokenTakeChunk[]>();
  for (const take of takes) {
    const existing = groupMap.get(take.groupId) || [];
    existing.push(take);
    groupMap.set(take.groupId, existing);
  }

  const groups = Array.from(groupMap.entries()).filter(([_, groupTakes]) => {
    if (filterMode === "retakes_only") {
      return groupTakes.length > 1;
    }
    if (filterMode === "selected_only") {
      return groupTakes.some((t) => t.isSelected);
    }
    return true;
  });

  const selectedCount = takes.filter((t) => t.isSelected).length;
  const discardedCount = takes.filter((t) => !t.isSelected).length;

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      <div className="flex flex-wrap items-center justify-between gap-4 p-5 rounded-3xl bg-[#0b101e]/90 border border-white/[0.12] shadow-2xl backdrop-blur-xl">
        <div>
          <div className="flex items-center gap-2">
            <Layers className="w-4 h-4 text-bolt-400" />
            <h3 className="text-base font-semibold text-white">Review & Manual Swap Dashboard</h3>
          </div>
          <p className="text-xs text-slate-400 mt-1">
            Audition individual takes. If the AI elected the wrong take, click 🔄 <strong>&ldquo;Use this Take Instead&rdquo;</strong> to swap instantly.
          </p>
        </div>

        <div className="flex items-center gap-2 text-xs">
          <span className="px-3 py-1 rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/25 font-semibold">
            🟢 {selectedCount} Included
          </span>
          <span className="px-3 py-1 rounded-full bg-rose-500/10 text-rose-400 border border-rose-500/25 font-semibold">
            🔴 {discardedCount} Discarded
          </span>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 px-1">
        <div className="flex items-center gap-1.5 p-1 rounded-2xl bg-[#0b101e]/80 border border-white/[0.08] text-xs">
          <button
            type="button"
            onClick={() => setFilterMode("all")}
            className={`px-3.5 py-1.5 rounded-xl font-semibold transition ${
              filterMode === "all" ? "bg-bolt-600 text-white shadow-sm shadow-bolt-600/30" : "text-slate-400 hover:text-white"
            }`}
          >
            All Takes ({takes.length})
          </button>
          <button
            type="button"
            onClick={() => setFilterMode("retakes_only")}
            className={`px-3.5 py-1.5 rounded-xl font-semibold transition ${
              filterMode === "retakes_only" ? "bg-bolt-600 text-white shadow-sm shadow-bolt-600/30" : "text-slate-400 hover:text-white"
            }`}
          >
            Has Retakes ({Array.from(groupMap.values()).filter((g) => g.length > 1).length})
          </button>
          <button
            type="button"
            onClick={() => setFilterMode("selected_only")}
            className={`px-3.5 py-1.5 rounded-xl font-semibold transition ${
              filterMode === "selected_only" ? "bg-bolt-600 text-white shadow-sm shadow-bolt-600/30" : "text-slate-400 hover:text-white"
            }`}
          >
            Selected Only
          </button>
        </div>
      </div>

      <div className="space-y-4">
        {groups.map(([groupId, groupTakes], groupIdx) => {
          const hasMultiple = groupTakes.length > 1;

          return (
            <div
              key={groupId}
              className={`p-4 rounded-3xl border transition-colors backdrop-blur-xl ${
                hasMultiple
                  ? "bg-[#0c1222]/80 border-white/[0.12]"
                  : "bg-[#090d19]/60 border-white/[0.06]"
              }`}
            >
              <div className="flex items-center justify-between mb-3 px-1">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-semibold text-slate-200">
                    Line {groupIdx + 1}
                  </span>
                  {hasMultiple && (
                    <span className="text-[10px] uppercase font-bold tracking-wider px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-300 border border-amber-500/30">
                      {groupTakes.length} Retakes Attempted
                    </span>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3">
                {groupTakes.map((take) => (
                  <TakeCard
                    key={take.chunkId}
                    take={take}
                    fileId={fileId}
                    isPlaying={activePlayingId === take.chunkId}
                    onTogglePlay={handleTogglePlay}
                    onSwapTake={handleSwapTake}
                    onToggleSelection={handleToggleSelection}
                  />
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
