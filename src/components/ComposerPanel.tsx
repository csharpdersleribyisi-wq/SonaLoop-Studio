import { useRef, useState } from "react";
import {
  AlertCircle,
  AudioLines,
  Disc3,
  Image as ImageIcon,
  Loader2,
  Music2,
  Upload,
  X,
} from "lucide-react";
import {
  INSTRUMENT_OPTIONS,
  KEY_ROOTS,
  KEY_SCALES,
  MOOD_OPTIONS,
  SCENE_PRESETS,
  TEMPO_PRESETS,
} from "../data/presets";
import type {
  MusicalScale,
  OutputFormat,
  SceneDurationMode,
  ScenePreset,
  StudioMode,
} from "../types/studio";

export interface ComposerValues {
  mode: StudioMode;
  mood: string;
  bpm: number;
  keyRoot: string;
  keyScale: MusicalScale;
  swing: number;
  energy: number;
  instruments: string[];
  format: OutputFormat;
  sceneDuration: SceneDurationMode;
  customPrompt: string;
  scenePreviewUrl: string;
  imageData: string;
  imageMimeType: string;
  sceneLabel: string;
  audioRefData: string;
  audioRefMimeType: string;
  audioRefName: string;
}

interface ComposerPanelProps {
  values: ComposerValues;
  onChange: (updater: (prev: ComposerValues) => ComposerValues) => void;
  onGenerate: () => void;
  onRenderSynthLoop: () => void;
  isGenerating: boolean;
  isRenderingSynth: boolean;
  elapsedSeconds: number;
  errorMessage: string | null;
  onDismissError: () => void;
}

function readFileAsBase64(file: File): Promise<{ base64: string; dataUrl: string }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || "");
      const commaIdx = result.indexOf(",");
      if (commaIdx === -1) {
        reject(new Error("Could not read file contents."));
        return;
      }
      resolve({
        base64: result.slice(commaIdx + 1),
        dataUrl: result,
      });
    };
    reader.onerror = () => reject(new Error("Failed to read file."));
    reader.readAsDataURL(file);
  });
}

async function fetchImageUrlAsBase64(url: string): Promise<{ base64: string; mimeType: string }> {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error("Could not load scene preset image.");
  }
  const blob = await response.blob();
  const mimeType = blob.type || "image/jpeg";
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || "");
      const commaIdx = result.indexOf(",");
      if (commaIdx === -1) {
        reject(new Error("Invalid image encoding."));
        return;
      }
      resolve({ base64: result.slice(commaIdx + 1), mimeType });
    };
    reader.onerror = () => reject(new Error("Failed to convert scene image."));
    reader.readAsDataURL(blob);
  });
}

export function ComposerPanel({
  values,
  onChange,
  onGenerate,
  onRenderSynthLoop,
  isGenerating,
  isRenderingSynth,
  elapsedSeconds,
  errorMessage,
  onDismissError,
}: ComposerPanelProps) {
  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const audioInputRef = useRef<HTMLInputElement | null>(null);
  const [localFileError, setLocalFileError] = useState<string | null>(null);
  const [failedThumbIds, setFailedThumbIds] = useState<Record<string, boolean>>({});
  const [isLoadingPreset, setIsLoadingPreset] = useState<string | null>(null);

  const selectedMoodObj = MOOD_OPTIONS.find((m) => m.label === values.mood) ?? MOOD_OPTIONS[0];

  const handleSelectMood = (moodLabel: string) => {
    const option = MOOD_OPTIONS.find((m) => m.label === moodLabel);
    onChange((prev) => ({
      ...prev,
      mood: moodLabel,
      ...(option
        ? {
            keyRoot: option.defaultKeyRoot,
            keyScale: option.defaultKeyScale,
            swing: option.defaultSwing,
            energy: option.defaultEnergy,
          }
        : {}),
    }));
  };

  const handleToggleInstrument = (instrument: string) => {
    onChange((prev) => {
      const exists = prev.instruments.includes(instrument);
      if (exists) {
        return { ...prev, instruments: prev.instruments.filter((i) => i !== instrument) };
      }
      if (prev.instruments.length >= 6) {
        return prev;
      }
      return { ...prev, instruments: [...prev.instruments, instrument] };
    });
  };

  const handleImageFile = async (file: File | undefined) => {
    if (!file) return;
    setLocalFileError(null);

    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      setLocalFileError("Please choose a JPEG, PNG, or WebP scene photo.");
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setLocalFileError("Scene photo must be 10 MB or smaller.");
      return;
    }

    try {
      const { base64, dataUrl } = await readFileAsBase64(file);
      onChange((prev) => ({
        ...prev,
        mode: "scene",
        imageData: base64,
        imageMimeType: file.type,
        scenePreviewUrl: dataUrl,
        sceneLabel: file.name.replace(/\.[^.]+$/, ""),
      }));
    } catch (err) {
      setLocalFileError(err instanceof Error ? err.message : "Could not load image.");
    }
  };

  const handleAudioRefFile = async (file: File | undefined) => {
    if (!file) return;
    setLocalFileError(null);

    const allowedTypes = ["audio/mpeg", "audio/mp3", "audio/wav", "audio/x-wav", "audio/wave"];
    const ext = file.name.toLowerCase().split(".").pop();
    if (!allowedTypes.includes(file.type) && ext !== "mp3" && ext !== "wav") {
      setLocalFileError("Instrumental reference must be an MP3 or WAV audio file.");
      return;
    }
    if (file.size > 15 * 1024 * 1024) {
      setLocalFileError("Instrumental reference must be 15 MB or smaller.");
      return;
    }

    try {
      const { base64 } = await readFileAsBase64(file);
      const mimeType = file.type || (ext === "wav" ? "audio/wav" : "audio/mpeg");
      onChange((prev) => ({
        ...prev,
        audioRefData: base64,
        audioRefMimeType: mimeType,
        audioRefName: file.name,
        format: prev.format === "loop-30s" ? "full-mp3" : prev.format,
      }));
    } catch (err) {
      setLocalFileError(err instanceof Error ? err.message : "Could not read audio reference.");
    }
  };

  const handleSelectScenePreset = async (preset: ScenePreset) => {
    setLocalFileError(null);
    setIsLoadingPreset(preset.id);
    try {
      const { base64, mimeType } = await fetchImageUrlAsBase64(preset.imageUrl);
      onChange((prev) => ({
        ...prev,
        mode: "scene",
        imageData: base64,
        imageMimeType: mimeType,
        scenePreviewUrl: preset.imageUrl,
        sceneLabel: preset.title,
        mood: preset.suggestedMood,
        bpm: preset.suggestedBpm,
        keyRoot: preset.suggestedKeyRoot ?? prev.keyRoot,
        keyScale: preset.suggestedKeyScale ?? prev.keyScale,
        swing: preset.suggestedSwing ?? prev.swing,
        energy: preset.suggestedEnergy ?? prev.energy,
        instruments: preset.suggestedInstruments,
        customPrompt: preset.promptHint,
      }));
    } catch (err) {
      setLocalFileError(err instanceof Error ? err.message : "Unable to load scene preset.");
    } finally {
      setIsLoadingPreset(null);
    }
  };

  const generateButtonLabel = (() => {
    if (isGenerating) {
      return `Composing (${elapsedSeconds}s)`;
    }
    if (values.mode === "scene") {
      return values.sceneDuration === "loop-30s"
        ? "Generate 30s Scene Loop"
        : "Compose Scene Soundtrack";
    }
    if (values.format === "master-wav") return "Generate Studio WAV";
    if (values.format === "full-mp3") return "Generate Full Track";
    return "Generate 30s Loop";
  })();

  const canSubmit =
    !isGenerating &&
    (values.mode === "composer" || (values.mode === "scene" && Boolean(values.imageData)));

  const swingLabel =
    values.swing <= 12
      ? "Straight"
      : values.swing <= 32
      ? "Light"
      : values.swing <= 52
      ? "Lo-Fi"
      : "Lazy";

  const energyLabel =
    values.energy <= 25
      ? "Sparse"
      : values.energy <= 55
      ? "Calm"
      : values.energy <= 80
      ? "Steady"
      : "Full";

  return (
    <section
      id="composer"
      aria-label="Soundtrack and Loop Composer"
      className="rounded-xl border border-[#232A38] bg-[#131822] p-6"
    >
      {/* Workspace Mode Segmented Switch */}
      <div className="flex flex-col gap-4 border-b border-[#232A38] pb-5 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="font-display text-xl font-semibold tracking-tight text-[#F3F5F8]">
            Studio Composer
          </h2>
          <p className="mt-1 text-xs text-[#9BA3B4]">
            Shape mood, key, swing, and instrumentation—live preview locally or score with Lyria.
          </p>
        </div>

        <div
          role="tablist"
          aria-label="Composition input mode"
          className="inline-flex items-center gap-1 rounded-lg border border-[#232A38] bg-[#0B0E14] p-1 shrink-0"
        >
          <button
            type="button"
            role="tab"
            aria-selected={values.mode === "composer"}
            onClick={() => onChange((prev) => ({ ...prev, mode: "composer" }))}
            className={`inline-flex items-center gap-2 rounded-md px-3.5 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              values.mode === "composer"
                ? "bg-[#1D2432] text-[#F3F5F8]"
                : "text-[#9BA3B4] hover:text-[#F3F5F8]"
            }`}
          >
            <Music2 className="h-3.5 w-3.5" aria-hidden="true" />
            Mood &amp; Tempo
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={values.mode === "scene"}
            onClick={() => onChange((prev) => ({ ...prev, mode: "scene" }))}
            className={`inline-flex items-center gap-2 rounded-md px-3.5 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              values.mode === "scene"
                ? "bg-[#1D2432] text-[#F3F5F8]"
                : "text-[#9BA3B4] hover:text-[#F3F5F8]"
            }`}
          >
            <ImageIcon className="h-3.5 w-3.5" aria-hidden="true" />
            Scene Photo
          </button>
        </div>
      </div>

      <div className="mt-5 space-y-5">
        {values.mode === "scene" && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <span className="text-sm font-medium text-[#F3F5F8]">Scene Photo Reference</span>
              {values.scenePreviewUrl && (
                <button
                  type="button"
                  onClick={() =>
                    onChange((prev) => ({
                      ...prev,
                      imageData: "",
                      imageMimeType: "",
                      scenePreviewUrl: "",
                      sceneLabel: "",
                    }))
                  }
                  className="inline-flex items-center gap-1 text-xs text-[#9BA3B4] hover:text-[#F3F5F8] transition-colors whitespace-nowrap shrink-0"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                  Clear Photo
                </button>
              )}
            </div>

            {values.scenePreviewUrl ? (
              <div className="relative overflow-hidden rounded-lg border border-[#232A38] bg-[#0B0E14]">
                <img
                  src={values.scenePreviewUrl}
                  alt={values.sceneLabel || "Uploaded scene reference"}
                  referrerPolicy="no-referrer"
                  className="h-44 w-full object-cover"
                />
                <div className="flex items-center justify-between border-t border-[#232A38] bg-[#0B0E14]/90 px-4 py-2.5 text-xs text-[#9BA3B4]">
                  <span className="truncate font-medium text-[#E6E9F0]">
                    {values.sceneLabel || "Custom Scene Photo"}
                  </span>
                  <button
                    type="button"
                    onClick={() => imageInputRef.current?.click()}
                    className="ml-4 text-[#E5984E] hover:underline whitespace-nowrap shrink-0"
                  >
                    Replace
                  </button>
                </div>
              </div>
            ) : (
              <div
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  void handleImageFile(e.dataTransfer.files?.[0]);
                }}
                className="flex flex-col items-center justify-center rounded-lg border border-dashed border-[#323C4F] bg-[#0B0E14]/60 px-6 py-6 text-center"
              >
                <Upload className="h-5 w-5 text-[#9BA3B4]" aria-hidden="true" />
                <p className="mt-2 text-sm font-medium text-[#E6E9F0]">
                  Drop a study desk, cityscape, or landscape photo
                </p>
                <p className="mt-1 text-xs text-[#8892A6]">JPEG, PNG, or WebP up to 10 MB</p>
                <button
                  type="button"
                  onClick={() => imageInputRef.current?.click()}
                  className="mt-3.5 rounded-lg border border-[#323C4F] bg-[#181F2C] px-4 py-2 text-xs font-medium text-[#E6E9F0] hover:border-[#E5984E]/60 transition-colors whitespace-nowrap shrink-0"
                >
                  Choose Scene Photo
                </button>
              </div>
            )}

            <input
              ref={imageInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="hidden"
              onChange={(e) => {
                void handleImageFile(e.target.files?.[0]);
                e.target.value = "";
              }}
            />

            <div>
              <p className="mb-2 text-xs font-medium text-[#9BA3B4]">
                Or start from a studio scene preset
              </p>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                {SCENE_PRESETS.map((preset) => {
                  const isActive = values.scenePreviewUrl === preset.imageUrl;
                  const isFailed = failedThumbIds[preset.id];
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => void handleSelectScenePreset(preset)}
                      disabled={isLoadingPreset !== null}
                      className={`group overflow-hidden rounded-lg border text-left transition-colors ${
                        isActive
                          ? "border-[#E5984E] bg-[#1D2432]"
                          : "border-[#232A38] bg-[#0B0E14] hover:border-[#3A455A]"
                      }`}
                    >
                      <div className="relative aspect-[4/3] w-full overflow-hidden bg-[#181F2C]">
                        {isFailed ? (
                          <div className="flex h-full w-full flex-col items-center justify-center bg-gradient-to-br from-[#1A2130] to-[#0E131C] p-3 text-center">
                            <ImageIcon className="h-5 w-5 text-[#9BA3B4]" aria-hidden="true" />
                            <span className="mt-1.5 text-xs font-medium text-[#E6E9F0]">
                              {preset.title}
                            </span>
                          </div>
                        ) : (
                          <img
                            src={preset.imageUrl}
                            alt={preset.subtitle}
                            referrerPolicy="no-referrer"
                            onError={() =>
                              setFailedThumbIds((prev) => ({ ...prev, [preset.id]: true }))
                            }
                            className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-[1.03]"
                          />
                        )}
                      </div>
                      <div className="p-2.5">
                        <p className="truncate text-xs font-medium text-[#F3F5F8]">
                          {isLoadingPreset === preset.id ? "Loading scene..." : preset.title}
                        </p>
                        <p className="mt-0.5 truncate text-[11px] font-mono tabular-nums text-[#8892A6]">
                          {preset.suggestedBpm} BPM · {preset.suggestedKeyRoot}{" "}
                          {preset.suggestedKeyScale}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <span className="block text-sm font-medium text-[#F3F5F8]">Scene Output Length</span>
              <div className="mt-2 grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => onChange((prev) => ({ ...prev, sceneDuration: "loop-30s" }))}
                  className={`rounded-lg border px-3.5 py-2 text-left transition-colors ${
                    values.sceneDuration === "loop-30s"
                      ? "border-[#E5984E] bg-[#1D2432] text-[#F3F5F8]"
                      : "border-[#232A38] bg-[#0B0E14] text-[#9BA3B4] hover:text-[#F3F5F8]"
                  }`}
                >
                  <div className="text-xs font-semibold">30s Scene Loop</div>
                  <div className="mt-0.5 text-[11px] text-[#8892A6]">Tight background loop · MP3</div>
                </button>
                <button
                  type="button"
                  onClick={() => onChange((prev) => ({ ...prev, sceneDuration: "full-song" }))}
                  className={`rounded-lg border px-3.5 py-2 text-left transition-colors ${
                    values.sceneDuration === "full-song"
                      ? "border-[#E5984E] bg-[#1D2432] text-[#F3F5F8]"
                      : "border-[#232A38] bg-[#0B0E14] text-[#9BA3B4] hover:text-[#F3F5F8]"
                  }`}
                >
                  <div className="text-xs font-semibold">Full Atmospheric Track</div>
                  <div className="mt-0.5 text-[11px] text-[#8892A6]">Up to 3 min soundtrack · MP3</div>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Mood Selector */}
        <div>
          <div className="flex items-baseline justify-between gap-4">
            <span className="text-sm font-medium text-[#F3F5F8]">
              {values.mode === "scene" ? "Mood Direction" : "Mood & Atmosphere"}
            </span>
            <span className="truncate text-xs text-[#8892A6]">{selectedMoodObj.descriptor}</span>
          </div>

          <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3">
            {MOOD_OPTIONS.map((option) => {
              const active = values.mood === option.label;
              return (
                <button
                  key={option.id}
                  type="button"
                  onClick={() => handleSelectMood(option.label)}
                  className={`rounded-lg border px-3 py-2 text-left text-xs font-medium transition-colors whitespace-nowrap truncate ${
                    active
                      ? "border-[#E5984E] bg-[#1D2432] text-[#F3F5F8]"
                      : "border-[#232A38] bg-[#0B0E14] text-[#9BA3B4] hover:border-[#3A455A] hover:text-[#F3F5F8]"
                  }`}
                >
                  {option.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Tempo / BPM Control */}
        <div>
          <div className="flex items-center justify-between">
            <label htmlFor="bpm-slider" className="text-sm font-medium text-[#F3F5F8]">
              Tempo
            </label>
            <span className="font-mono text-sm font-medium tabular-nums text-[#E5984E]">
              {values.bpm} BPM
            </span>
          </div>

          <input
            id="bpm-slider"
            type="range"
            min={60}
            max={130}
            step={1}
            value={values.bpm}
            onChange={(e) => onChange((prev) => ({ ...prev, bpm: Number(e.target.value) }))}
            className="studio-slider mt-2.5 w-full"
          />

          <div className="mt-2.5 flex flex-wrap gap-2">
            {TEMPO_PRESETS.map((preset) => {
              const active = values.bpm === preset.bpm;
              return (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => onChange((prev) => ({ ...prev, bpm: preset.bpm }))}
                  className={`rounded-md border px-2.5 py-1 text-xs font-mono tabular-nums transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? "border-[#E5984E] bg-[#1D2432] text-[#F3F5F8]"
                      : "border-[#232A38] bg-[#0B0E14] text-[#9BA3B4] hover:text-[#F3F5F8]"
                  }`}
                >
                  {preset.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Key, Swing, and Energy Row */}
        <div className="grid grid-cols-1 gap-4 border-t border-[#232A38] pt-4 sm:grid-cols-3">
          <div>
            <span className="block text-xs font-medium text-[#F3F5F8]">Musical Key</span>
            <div className="mt-2 grid grid-cols-2 gap-1.5">
              <select
                aria-label="Key root note"
                value={values.keyRoot}
                onChange={(e) => onChange((prev) => ({ ...prev, keyRoot: e.target.value }))}
                className="rounded-lg border border-[#232A38] bg-[#0B0E14] px-2.5 py-2 text-xs font-mono text-[#F3F5F8] focus:border-[#E5984E] focus:outline-none"
              >
                {KEY_ROOTS.map((root) => (
                  <option key={root} value={root}>
                    {root}
                  </option>
                ))}
              </select>
              <select
                aria-label="Key scale"
                value={values.keyScale}
                onChange={(e) =>
                  onChange((prev) => ({ ...prev, keyScale: e.target.value as MusicalScale }))
                }
                className="rounded-lg border border-[#232A38] bg-[#0B0E14] px-2 py-2 text-xs font-medium text-[#F3F5F8] focus:border-[#E5984E] focus:outline-none"
              >
                {KEY_SCALES.map((scale) => (
                  <option key={scale} value={scale}>
                    {scale}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between text-xs">
              <label htmlFor="swing-slider" className="font-medium text-[#F3F5F8]">
                Swing
              </label>
              <span className="font-mono tabular-nums text-[#E5984E]">
                {values.swing}% · {swingLabel}
              </span>
            </div>
            <input
              id="swing-slider"
              type="range"
              min={0}
              max={70}
              step={1}
              value={values.swing}
              onChange={(e) => onChange((prev) => ({ ...prev, swing: Number(e.target.value) }))}
              className="studio-slider mt-3.5 w-full"
            />
          </div>

          <div>
            <div className="flex items-center justify-between text-xs">
              <label htmlFor="energy-slider" className="font-medium text-[#F3F5F8]">
                Energy
              </label>
              <span className="font-mono tabular-nums text-[#E5984E]">
                {values.energy}% · {energyLabel}
              </span>
            </div>
            <input
              id="energy-slider"
              type="range"
              min={0}
              max={100}
              step={1}
              value={values.energy}
              onChange={(e) => onChange((prev) => ({ ...prev, energy: Number(e.target.value) }))}
              className="studio-slider mt-3.5 w-full"
            />
          </div>
        </div>

        {/* Instrumentation Selector */}
        <div>
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium text-[#F3F5F8]">Instrumentation</span>
            <span className="font-mono text-xs tabular-nums text-[#8892A6]">
              {values.instruments.length} of 6 selected
            </span>
          </div>

          <div className="mt-2 flex flex-wrap gap-1.5">
            {INSTRUMENT_OPTIONS.map((inst) => {
              const active = values.instruments.includes(inst);
              return (
                <button
                  key={inst}
                  type="button"
                  onClick={() => handleToggleInstrument(inst)}
                  className={`rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? "border-[#E5984E] bg-[#1D2432] text-[#F3F5F8]"
                      : "border-[#232A38] bg-[#0B0E14] text-[#9BA3B4] hover:border-[#3A455A] hover:text-[#F3F5F8]"
                  }`}
                >
                  {inst}
                </button>
              );
            })}
          </div>
        </div>

        {/* Format & Instrumental Reference (Composer mode) */}
        {values.mode === "composer" && (
          <div className="space-y-4 border-t border-[#232A38] pt-4">
            <div>
              <span className="block text-sm font-medium text-[#F3F5F8]">Lyria Output Format</span>
              <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-3">
                <button
                  type="button"
                  disabled={Boolean(values.audioRefData)}
                  onClick={() => onChange((prev) => ({ ...prev, format: "loop-30s" }))}
                  className={`rounded-lg border px-3 py-2 text-left transition-colors disabled:opacity-40 ${
                    values.format === "loop-30s"
                      ? "border-[#E5984E] bg-[#1D2432] text-[#F3F5F8]"
                      : "border-[#232A38] bg-[#0B0E14] text-[#9BA3B4] hover:text-[#F3F5F8]"
                  }`}
                >
                  <div className="text-xs font-semibold">30s Loop</div>
                  <div className="mt-0.5 text-[11px] text-[#8892A6]">Study loop · MP3</div>
                </button>
                <button
                  type="button"
                  onClick={() => onChange((prev) => ({ ...prev, format: "full-mp3" }))}
                  className={`rounded-lg border px-3 py-2 text-left transition-colors ${
                    values.format === "full-mp3"
                      ? "border-[#E5984E] bg-[#1D2432] text-[#F3F5F8]"
                      : "border-[#232A38] bg-[#0B0E14] text-[#9BA3B4] hover:text-[#F3F5F8]"
                  }`}
                >
                  <div className="text-xs font-semibold">Full Arrangement</div>
                  <div className="mt-0.5 text-[11px] text-[#8892A6]">Editable · MP3</div>
                </button>
                <button
                  type="button"
                  onClick={() => onChange((prev) => ({ ...prev, format: "master-wav" }))}
                  className={`rounded-lg border px-3 py-2 text-left transition-colors ${
                    values.format === "master-wav"
                      ? "border-[#E5984E] bg-[#1D2432] text-[#F3F5F8]"
                      : "border-[#232A38] bg-[#0B0E14] text-[#9BA3B4] hover:text-[#F3F5F8]"
                  }`}
                >
                  <div className="text-xs font-semibold">Studio Master</div>
                  <div className="mt-0.5 text-[11px] text-[#8892A6]">Editable · WAV</div>
                </button>
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-[#F3F5F8]">
                  Instrumental Audio Reference (Optional)
                </span>
                {values.audioRefName && (
                  <button
                    type="button"
                    onClick={() =>
                      onChange((prev) => ({
                        ...prev,
                        audioRefData: "",
                        audioRefMimeType: "",
                        audioRefName: "",
                      }))
                    }
                    className="inline-flex items-center gap-1 text-xs text-[#9BA3B4] hover:text-[#F3F5F8]"
                  >
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                    Remove
                  </button>
                )}
              </div>

              <div className="mt-2 flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => audioInputRef.current?.click()}
                  className="inline-flex items-center gap-2 rounded-lg border border-[#232A38] bg-[#0B0E14] px-3 py-1.5 text-xs font-medium text-[#E6E9F0] hover:border-[#3A455A] transition-colors whitespace-nowrap shrink-0"
                >
                  <AudioLines className="h-3.5 w-3.5 text-[#E5984E]" aria-hidden="true" />
                  {values.audioRefName ? "Replace Sketch" : "Attach Instrumental Audio"}
                </button>
                {values.audioRefName ? (
                  <span className="truncate text-xs font-mono text-[#9BA3B4]">
                    {values.audioRefName}
                  </span>
                ) : (
                  <span className="text-xs text-[#8892A6]">
                    WAV or MP3 chord sketch, no vocals
                  </span>
                )}
              </div>

              <input
                ref={audioInputRef}
                type="file"
                accept="audio/mpeg,audio/mp3,audio/wav,audio/x-wav"
                className="hidden"
                onChange={(e) => {
                  void handleAudioRefFile(e.target.files?.[0]);
                  e.target.value = "";
                }}
              />
            </div>
          </div>
        )}

        {/* Custom Arrangement Notes */}
        <div>
          <label htmlFor="arrangement-notes" className="block text-xs font-medium text-[#F3F5F8]">
            Arrangement Notes (Optional)
          </label>
          <textarea
            id="arrangement-notes"
            rows={2}
            value={values.customPrompt}
            onChange={(e) => onChange((prev) => ({ ...prev, customPrompt: e.target.value }))}
            placeholder="e.g. Sparse Rhodes intro for 4 bars, sidechained kick, subtle jazz brush groove..."
            className="mt-1.5 w-full rounded-lg border border-[#232A38] bg-[#0B0E14] px-3.5 py-2 text-sm text-[#F3F5F8] placeholder:text-[#5F687B] focus:border-[#E5984E] focus:outline-none"
          />
        </div>

        {/* Inline Validation / API Errors */}
        {(localFileError || errorMessage) && (
          <div
            role="alert"
            className="flex items-start gap-3 rounded-lg border border-[#DC2626]/40 bg-[#DC2626]/10 px-4 py-3 text-xs text-[#FCA5A5]"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#EF4444]" aria-hidden="true" />
            <div className="flex-1 leading-relaxed">{localFileError || errorMessage}</div>
            <button
              type="button"
              onClick={() => {
                setLocalFileError(null);
                onDismissError();
              }}
              aria-label="Dismiss message"
              className="shrink-0 text-[#FCA5A5] hover:text-white"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        )}

        {/* Actions: Render Local Synth Loop (always works offline) + Generate with Lyria */}
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          <button
            type="button"
            disabled={isRenderingSynth || isGenerating}
            onClick={onRenderSynthLoop}
            className="flex items-center justify-center gap-2 rounded-lg border border-[#323C4F] bg-[#181F2C] px-4 py-3 text-xs font-semibold text-[#F3F5F8] hover:border-[#E5984E] disabled:cursor-not-allowed disabled:opacity-45 transition-all whitespace-nowrap"
          >
            {isRenderingSynth ? (
              <Loader2 className="h-4 w-4 animate-spin text-[#E5984E]" aria-hidden="true" />
            ) : (
              <Disc3 className="h-4 w-4 text-[#E5984E]" aria-hidden="true" />
            )}
            <span>{isRenderingSynth ? "Rendering WAV..." : "Save 8-Bar Synth WAV"}</span>
          </button>

          <button
            type="button"
            disabled={!canSubmit || isRenderingSynth}
            onClick={onGenerate}
            className="flex items-center justify-center gap-2 rounded-lg bg-[#E5984E] px-4 py-3 text-xs font-semibold text-[#0B0E14] hover:bg-[#EEAA67] disabled:cursor-not-allowed disabled:opacity-45 transition-all whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E5984E]"
          >
            {isGenerating && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
            <span>{generateButtonLabel}</span>
          </button>
        </div>
      </div>
    </section>
  );
}
