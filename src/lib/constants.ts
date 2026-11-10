export const AUDIO_CONSTRAINTS = {
  MAX_FILE_SIZE_BYTES: 100 * 1024 * 1024, // 100 MB
  SUPPORTED_MIME_TYPES: [
    "audio/mpeg",
    "audio/mp3",
    "audio/wav",
    "audio/x-wav",
    "audio/wave",
    "audio/x-m4a",
    "audio/m4a",
    "audio/ogg",
    "audio/flac",
  ],
  SUPPORTED_EXTENSIONS: [".mp3", ".wav", ".m4a", ".ogg", ".flac"],
} as const;

export const CADENCE_PRESETS = {
  shorts: {
    label: "Shorts & Reels",
    gapMs: 140,
    description: "Ultra-tight, high retention pacing with near-zero dead air.",
  },
  standard: {
    label: "YouTube & Video",
    gapMs: 280,
    description: "Natural conversational breathing room for normal storytelling.",
  },
  relaxed: {
    label: "Podcast & Narration",
    gapMs: 420,
    description: "Spacious, comfortable pauses for dramatic or long-form audio.",
  },
} as const;

export const DSP_DEFAULTS = {
  SILENCE_THRESHOLD_DB: -35.0,
  MIN_SILENCE_DURATION_SEC: 0.35,
  PRE_PAD_SEC: 0.06, // 60ms breath / attack safety cushion
  POST_PAD_SEC: 0.08, // 80ms release / consonant safety cushion
  CROSSFADE_MS: 25, // 25ms equal-power S-curve crossfade
} as const;
