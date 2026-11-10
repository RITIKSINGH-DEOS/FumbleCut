"use client";

import React, { useState } from "react";
import { KeyRound, X, Check, ExternalLink, ShieldCheck } from "lucide-react";

interface ApiKeyModalProps {
  isOpen: boolean;
  onClose: () => void;
  apiKey: string;
  onSaveApiKey: (key: string) => void;
  onProceedWithoutKey?: () => void;
  isPromptOnUpload?: boolean;
}

export function ApiKeyModal({
  isOpen,
  onClose,
  apiKey,
  onSaveApiKey,
  onProceedWithoutKey,
  isPromptOnUpload,
}: ApiKeyModalProps) {
  const [inputVal, setInputVal] = useState(apiKey);
  const [saved, setSaved] = useState(false);

  if (!isOpen) return null;

  const handleSave = () => {
    const trimmed = inputVal.trim();
    onSaveApiKey(trimmed);
    setSaved(true);
    setTimeout(() => {
      setSaved(false);
      onClose();
    }, 400);
  };

  const handleClear = () => {
    setInputVal("");
    onSaveApiKey("");
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md animate-in fade-in duration-150">
      <div className="w-full max-w-md bg-[#0c1222] border border-blue-500/30 rounded-3xl p-6 shadow-2xl text-slate-100">
        <div className="flex items-center justify-between pb-4 border-b border-white/[0.08]">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-blue-600/20 text-blue-400 border border-blue-500/30">
              <KeyRound className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-white">
                {isPromptOnUpload ? "Enable Gemini AI Retake Pruning" : "AI Engine Settings"}
              </h2>
              <p className="text-xs text-slate-400">
                Google Gemini Transcript & Semantic Deduplication
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-full text-slate-400 hover:text-white hover:bg-white/[0.08] transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="mt-5 space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">
              Google Gemini API Key (100% Free)
            </label>
            <input
              type="password"
              placeholder="AIzaSy..."
              value={inputVal}
              onChange={(e) => setInputVal(e.target.value)}
              className="w-full px-3.5 py-2.5 bg-[#060913] border border-blue-500/25 rounded-xl text-sm text-white placeholder-slate-500 focus:outline-none focus:border-blue-500 transition font-mono"
            />
            <p className="text-[11px] text-slate-400 mt-2">
              Saved locally in your browser. Used to transcribe and eliminate repeated takes.
            </p>
          </div>

          <div className="p-3.5 rounded-2xl bg-[#060913] border border-white/[0.08] space-y-2">
            <div className="flex items-start gap-2 text-xs text-slate-300">
              <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
              <span>
                <strong>Why Gemini is Needed:</strong> Gemini transcribes every word to detect which lines were repeated and which are new sentences, guaranteeing 0 real lines are ever deleted.
              </span>
            </div>
            <a
              href="https://aistudio.google.com/app/apikey"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 text-xs text-blue-400 hover:underline pt-1"
            >
              <span>Get your free Gemini API key from Google AI Studio</span>
              <ExternalLink className="w-3 h-3" />
            </a>
          </div>

          <div className="flex flex-col sm:flex-row items-center justify-end gap-2.5 pt-3">
            {isPromptOnUpload && onProceedWithoutKey && (
              <button
                type="button"
                onClick={onProceedWithoutKey}
                className="w-full sm:w-auto px-3 py-2 rounded-xl text-xs font-medium text-slate-400 hover:text-white hover:bg-white/[0.06] transition"
              >
                Skip AI (Acoustic Only)
              </button>
            )}

            {!isPromptOnUpload && apiKey && (
              <button
                type="button"
                onClick={handleClear}
                className="px-3 py-2 rounded-xl text-xs font-medium text-rose-400 hover:bg-rose-500/10 transition"
              >
                Remove Key
              </button>
            )}

            <button
              type="button"
              onClick={handleSave}
              className="w-full sm:w-auto flex items-center justify-center gap-1.5 px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold shadow-lg shadow-blue-600/30 transition"
            >
              {saved ? (
                <>
                  <Check className="w-3.5 h-3.5" />
                  <span>Key Saved!</span>
                </>
              ) : (
                <span>{isPromptOnUpload ? "Enable AI & Process" : "Save Settings"}</span>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
