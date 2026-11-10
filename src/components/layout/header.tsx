"use client";

import React from "react";
import { Mic2, Settings2, Sparkles, Volume2 } from "lucide-react";

interface HeaderProps {
  onOpenSettings: () => void;
  hasApiKey: boolean;
}

export function Header({ onOpenSettings, hasApiKey }: HeaderProps) {
  return (
    <header className="border-b border-studio-800 bg-studio-950/80 backdrop-blur sticky top-0 z-40">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-studio-900 border border-studio-700 flex items-center justify-center text-emerald-400 shadow-inner">
            <Mic2 className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="font-semibold text-lg text-white tracking-tight">FumbleCut</h1>
              <span className="text-[10px] uppercase font-bold tracking-wider px-1.5 py-0.5 rounded bg-studio-800 text-studio-400 border border-studio-700">
                DSP Studio
              </span>
            </div>
            <p className="text-xs text-studio-400">Autonomous Voiceover Auto-Editor</p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <div className="hidden sm:flex items-center gap-2 text-xs text-studio-400 px-3 py-1.5 rounded-lg bg-studio-900 border border-studio-800">
            <Volume2 className="w-3.5 h-3.5 text-emerald-400" />
            <span>FFmpeg 9.0 Active</span>
          </div>

          <button
            onClick={onOpenSettings}
            className={`flex items-center gap-2 px-3 py-1.5 rounded-lg border text-xs font-medium transition ${
              hasApiKey
                ? "bg-studio-900 border-studio-700 text-studio-200 hover:border-studio-600"
                : "bg-amber-500/10 border-amber-500/30 text-amber-300 hover:bg-amber-500/20"
            }`}
          >
            <Settings2 className="w-3.5 h-3.5" />
            <span>Settings</span>
            {!hasApiKey && (
              <span className="w-2 h-2 rounded-full bg-amber-400 animate-pulse" />
            )}
          </button>
        </div>
      </div>
    </header>
  );
}
