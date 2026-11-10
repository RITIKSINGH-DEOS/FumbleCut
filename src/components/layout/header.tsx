"use client";

import React from "react";
import { Zap, Settings2 } from "lucide-react";

interface HeaderProps {
  onOpenSettings: () => void;
  hasApiKey: boolean;
}

export function Header({ onOpenSettings, hasApiKey }: HeaderProps) {
  return (
    <header className="border-b border-white/[0.08] bg-[#040711]/60 backdrop-blur-xl sticky top-0 z-40">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
        {/* Brand Logo */}
        <div className="flex items-center gap-1.5 font-bold text-xl tracking-tight text-white cursor-pointer select-none">
          <span className="italic font-extrabold text-white">fumble</span>
          <span className="text-bolt-400 font-medium">.cut</span>
          <span className="w-1.5 h-1.5 rounded-full bg-bolt-500 animate-pulse ml-0.5" />
        </div>

        {/* Functional Actions */}
        <div className="flex items-center gap-3">
          <button
            onClick={onOpenSettings}
            className={`flex items-center gap-2 px-4 py-1.5 rounded-full text-xs font-semibold transition shadow-sm ${
              hasApiKey
                ? "bg-emerald-600/30 hover:bg-emerald-600/40 text-emerald-300 border border-emerald-500/40 shadow-emerald-500/15"
                : "bg-bolt-600 hover:bg-bolt-500 text-white shadow-bolt-500/30 shadow-lg"
            }`}
          >
            {hasApiKey ? (
              <>
                <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                <span>Gemini AI Connected</span>
                <Settings2 className="w-3.5 h-3.5 opacity-70 ml-0.5" />
              </>
            ) : (
              <>
                <Zap className="w-3.5 h-3.5 fill-current" />
                <span>Connect Gemini API Key</span>
              </>
            )}
          </button>
        </div>
      </div>
    </header>
  );
}
