import type { MusicalScale, ScenePreset } from "../types/studio";

export interface MoodOption {
  id: string;
  label: string;
  descriptor: string;
  defaultKeyRoot: string;
  defaultKeyScale: MusicalScale;
  defaultSwing: number;
  defaultEnergy: number;
}

export const MOOD_OPTIONS: MoodOption[] = [
  {
    id: "rainy-midnight",
    label: "Rainy Midnight",
    descriptor: "Subdued minor-seventh chords, gentle reverb, late-night calm",
    defaultKeyRoot: "D",
    defaultKeyScale: "Minor",
    defaultSwing: 42,
    defaultEnergy: 38,
  },
  {
    id: "warm-nostalgia",
    label: "Warm Nostalgia",
    descriptor: "Dusty tape saturation, bittersweet melody, relaxed swing",
    defaultKeyRoot: "F",
    defaultKeyScale: "Major",
    defaultSwing: 52,
    defaultEnergy: 50,
  },
  {
    id: "deep-focus",
    label: "Deep Focus",
    descriptor: "Minimalist pulse, steady groove, distraction-free harmony",
    defaultKeyRoot: "C",
    defaultKeyScale: "Dorian",
    defaultSwing: 28,
    defaultEnergy: 32,
  },
  {
    id: "sunlit-morning",
    label: "Sunlit Morning",
    descriptor: "Bright acoustic voicings, airy chords, unhurried optimism",
    defaultKeyRoot: "G",
    defaultKeyScale: "Major",
    defaultSwing: 36,
    defaultEnergy: 58,
  },
  {
    id: "melancholy-dusk",
    label: "Melancholy Dusk",
    descriptor: "Wistful strings, slow felt keys, reflective evening tone",
    defaultKeyRoot: "A",
    defaultKeyScale: "Minor",
    defaultSwing: 30,
    defaultEnergy: 28,
  },
  {
    id: "analog-drift",
    label: "Analog Drift",
    descriptor: "Detuned tape pads, subtle sub bass, hypnotic study texture",
    defaultKeyRoot: "Eb",
    defaultKeyScale: "Lydian",
    defaultSwing: 22,
    defaultEnergy: 44,
  },
];

export const KEY_ROOTS: string[] = [
  "C",
  "Db",
  "D",
  "Eb",
  "E",
  "F",
  "Gb",
  "G",
  "Ab",
  "A",
  "Bb",
  "B",
];

export const KEY_SCALES: MusicalScale[] = ["Major", "Minor", "Dorian", "Lydian"];

export const TEMPO_PRESETS = [
  { label: "68 Downtempo", bpm: 68 },
  { label: "78 Classic Lo-Fi", bpm: 78 },
  { label: "88 Chillhop", bpm: 88 },
  { label: "102 Study Groove", bpm: 102 },
];

export const INSTRUMENT_OPTIONS: string[] = [
  "Rhodes Electric Piano",
  "Felt Upright Piano",
  "Nylon Acoustic Guitar",
  "Muted Jazz Trumpet",
  "Brushed Jazz Drums",
  "Dusty Boom-Bap Kit",
  "Upright Acoustic Bass",
  "Analog Tape Synth",
  "Warm Cello",
  "Soft Kalimba",
];

export const EDIT_SUGGESTIONS: string[] = [
  "Soften the drums and keep only gentle brushed percussion",
  "Swap the main keyboard for a warm nylon acoustic guitar",
  "Add a subtle warm cello counter-melody in the second half",
  "Extend this arrangement smoothly by another 30 seconds",
];

export const SCENE_PRESETS: ScenePreset[] = [
  {
    id: "rainy-window",
    title: "Rainy Dusk Window",
    subtitle: "Warm desk lamp overlooking wet city streets",
    imageUrl: "/src/assets/images/scene_rainy_window_1797547362674.jpg",
    suggestedMood: "Rainy Midnight",
    suggestedBpm: 74,
    suggestedKeyRoot: "D",
    suggestedKeyScale: "Minor",
    suggestedSwing: 44,
    suggestedEnergy: 38,
    suggestedInstruments: ["Rhodes Electric Piano", "Brushed Jazz Drums", "Upright Acoustic Bass"],
    promptHint: "Muted Rhodes chords, soft brushed snare, distant city dusk warmth",
  },
  {
    id: "midnight-library",
    title: "Midnight Oak Library",
    subtitle: "Quiet study desk beside floor-to-ceiling books",
    imageUrl: "/src/assets/images/scene_midnight_library_1797547363953.jpg",
    suggestedMood: "Deep Focus",
    suggestedBpm: 70,
    suggestedKeyRoot: "C",
    suggestedKeyScale: "Dorian",
    suggestedSwing: 26,
    suggestedEnergy: 30,
    suggestedInstruments: ["Felt Upright Piano", "Warm Cello", "Upright Acoustic Bass"],
    promptHint: "Intimate felt piano notes with soft cello sustain and minimal percussion",
  },
  {
    id: "sunlit-greenhouse",
    title: "Morning Greenhouse",
    subtitle: "Filtered sunlight across cedar benches and ferns",
    imageUrl: "/src/assets/images/scene_sunlit_greenhouse_1797547362756.jpg",
    suggestedMood: "Sunlit Morning",
    suggestedBpm: 84,
    suggestedKeyRoot: "G",
    suggestedKeyScale: "Major",
    suggestedSwing: 38,
    suggestedEnergy: 60,
    suggestedInstruments: ["Nylon Acoustic Guitar", "Soft Kalimba", "Brushed Jazz Drums"],
    promptHint: "Breezy fingerpicked nylon guitar, gentle kalimba accents, relaxed morning swing",
  },
];
