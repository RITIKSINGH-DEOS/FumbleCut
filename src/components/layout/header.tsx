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
                ? "bg-bolt-600 hover:bg-bolt-500 text-white shadow-bolt-500/25 shadow-md"
                : "bg-bolt-600 hover:bg-bolt-500 text-white shadow-bolt-500/30 shadow-lg animate-pulse"
            }`}
          >
            {hasApiKey ? (
              <Settings2 className="w-3.5 h-3.5" />
            ) : (
              <Zap className="w-3.5 h-3.5 fill-current" />
            )}
            <span>{hasApiKey ? "Settings" : "Get Started"}</span>
          </button>
        </div>
      </div>
    </header>
  );
}
