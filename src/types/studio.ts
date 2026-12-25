export type StudioMode = "composer" | "scene";

export type OutputFormat = "loop-30s" | "full-mp3" | "master-wav";

export type SceneDurationMode = "loop-30s" | "full-song";

export type MusicalScale = "Major" | "Minor" | "Dorian" | "Lydian";

export type TrackSource =
  | "lyria-4"
  | "lyria-3.5"
  | "lyria-3-clip-preview"
  | "preview-synth";

export interface MusicalParams {
  mood: string;
  bpm: number;
  keyRoot: string;
  keyScale: MusicalScale;
  swing: number; // 0 to 70 (%)
  energy: number; // 0 to 100 (%)
  instruments: string[];
}

export interface GenerateMusicRequest extends MusicalParams {
  mode: StudioMode;
  format: OutputFormat;
  sceneDuration?: SceneDurationMode;
  customPrompt?: string;
  imageData?: string;
  imageMimeType?: string;
  sceneLabel?: string;
  audioRefData?: string;
  audioRefMimeType?: string;
  audioRefName?: string;
}

export interface EditMusicRequest {
  previousInteractionId: string;
  instruction: string;
  format: "full-mp3" | "master-wav";
  parentTitle?: string;
  mood?: string;
  bpm?: number;
  instruments?: string[];
}

export interface GeneratedTrack {
  id: string;
  title: string;
  interactionId?: string;
  model: TrackSource;
  mimeType: string;
  audioUrl: string;
  downloadUrl: string;
  byteLength: number;
  createdAt: number;
  mode: StudioMode;
  mood: string;
  bpm: number;
  keyRoot: string;
  keyScale: MusicalScale;
  swing: number;
  energy: number;
  instruments: string[];
  formatLabel: string;
  promptSummary: string;
  notes?: string;
  scenePreviewUrl?: string;
  canEdit: boolean;
  isEdited?: boolean;
  persisted?: boolean;
}

export interface ScenePreset {
  id: string;
  title: string;
  subtitle: string;
  imageUrl: string;
  suggestedMood: string;
  suggestedBpm: number;
  suggestedKeyRoot?: string;
  suggestedKeyScale?: MusicalScale;
  suggestedSwing?: number;
  suggestedEnergy?: number;
  suggestedInstruments: string[];
  promptHint: string;
}
