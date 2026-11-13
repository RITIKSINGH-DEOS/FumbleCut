"use client";

import React from "react";
import { Sparkles } from "lucide-react";

export function Header() {
  return (
    <header className="border-b border-white/[0.08] bg-[#040711]/60 backdrop-blur-xl sticky top-0 z-40">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
        {/* Brand Logo */}
        <div className="flex items-center gap-1.5 font-bold text-xl tracking-tight text-white cursor-pointer select-none">
          <span className="italic font-extrabold text-white">fumble</span>
          <span className="text-bolt-400 font-medium">.cut</span>
          <span className="w-1.5 h-1.5 rounded-full bg-bolt-500 animate-pulse ml-0.5" />
        </div>

        {/* Studio Engine Indicator */}
        <div className="flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-white/[0.04] border border-white/[0.08] text-xs text-slate-300 font-medium shadow-sm">
          <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
          <span>32-bit Studio Audio DSP</span>
        </div>
      </div>
    </header>
  );
}
