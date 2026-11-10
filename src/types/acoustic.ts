export type RejectionReason =
  | "FALSE_START"
  | "DUPLICATE_SUPERSEDED"
  | "LOW_ENERGY_MUMBLE";

export interface SpokenTakeChunk {
  chunkId: string;
  groupId: string;
  takeIndex: number;
  totalTakesInGroup: number;
  startTimeSec: number;
  endTimeSec: number;
  durationSec: number;
  transcript: string;
  confidenceScore: number;
  cadenceEnergyScore: number;
  rejectionReason?: RejectionReason | null;
  isSelected: boolean;
}

export type CadencePreset = "shorts" | "standard" | "relaxed";

export interface AudioMetadata {
  fileId: string;
  originalFileName: string;
  fileSizeBytes: number;
  durationSec: number;
  sampleRate: number;
  channels: number;
  format: string;
}

export interface CompilationManifest {
  sourceFileId: string;
  targetGapMs: number;
  crossfadeDurationMs: number;
  exportFormat: "WAV_48K" | "MP3_320K";
  activeChunkIds: string[];
}

export interface CompilationResult {
  cleanWavUrl: string;
  cleanMp3Url: string;
  finalDurationSec: number;
  timeSavedSec: number;
  selectedTakeCount: number;
  trimmedSilenceCount: number;
}
