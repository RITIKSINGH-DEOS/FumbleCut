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
  MIN_SILENCE_DURATION_SEC: 0.20, // 200ms threshold isolates pauses before lip smacks
  PRE_PAD_SEC: 0.015, // 15ms attack safety cushion (eliminates pre-speech tongue click)
  POST_PAD_SEC: 0.000, // 0ms release cushion (clean cut at voice energy decay, prevents mouth-closing clicks)
  MIN_SPEECH_DURATION_SEC: 0.35, // 350ms minimum speech threshold to purge isolated mouth clicks & saliva pops
  CROSSFADE_MS: 25, // 25ms equal-power S-curve crossfade
} as const;
