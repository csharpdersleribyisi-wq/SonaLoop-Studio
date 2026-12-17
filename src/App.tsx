import { useEffect, useRef, useState } from "react";
import { ComposerPanel, type ComposerValues } from "./components/ComposerPanel";
import { PlayerDeck } from "./components/PlayerDeck";
import { SessionLoopsList, type SavedRecipe } from "./components/SessionLoopsList";
import { TopBar } from "./components/TopBar";
import type { GeneratedTrack, StudioMode } from "./types/studio";

const RECIPES_STORAGE_KEY = "sonaloop_saved_recipes_v1";

const DEFAULT_COMPOSER: ComposerValues = {
  mode: "composer",
  mood: "Rainy Midnight",
  bpm: 78,
  instruments: ["Rhodes Electric Piano", "Brushed Jazz Drums", "Upright Acoustic Bass"],
  format: "loop-30s",
  sceneDuration: "loop-30s",
  customPrompt: "",
  scenePreviewUrl: "",
  imageData: "",
  imageMimeType: "",
  sceneLabel: "",
  audioRefData: "",
  audioRefMimeType: "",
  audioRefName: "",
};

function loadSavedRecipes(): SavedRecipe[] {
  try {
    const raw = localStorage.getItem(RECIPES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export default function App() {
  const [composer, setComposer] = useState<ComposerValues>(DEFAULT_COMPOSER);
  const [tracks, setTracks] = useState<GeneratedTrack[]>([]);
  const [activeTrackId, setActiveTrackId] = useState<string | null>(null);
  const [recipes, setRecipes] = useState<SavedRecipe[]>(() => loadSavedRecipes());

  const [isGenerating, setIsGenerating] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [isEditing, setIsEditing] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);

  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem(RECIPES_STORAGE_KEY, JSON.stringify(recipes.slice(0, 20)));
    } catch {
      // ignore storage quota failures
    }
  }, [recipes]);

  useEffect(() => {
    if (isGenerating) {
      setElapsedSeconds(0);
      timerRef.current = window.setInterval(() => {
        setElapsedSeconds((prev) => prev + 1);
      }, 1000);
    } else if (timerRef.current !== null) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }

    return () => {
      if (timerRef.current !== null) {
        clearInterval(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [isGenerating]);

  const activeTrack = tracks.find((t) => t.id === activeTrackId) ?? null;

  const saveRecipe = (values: ComposerValues, title: string) => {
    const nextRecipe: SavedRecipe = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      title,
      mood: values.mood,
      bpm: values.bpm,
      instruments: values.instruments,
      customPrompt: values.customPrompt,
      createdAt: Date.now(),
    };
    setRecipes((prev) => [nextRecipe, ...prev].slice(0, 20));
  };

  const handleGenerate = async () => {
    if (isGenerating) return;
    setErrorMessage(null);
    setEditError(null);
    setIsGenerating(true);

    try {
      const response = await fetch("/api/music/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: composer.mode,
          mood: composer.mood,
          bpm: composer.bpm,
          instruments: composer.instruments,
          format: composer.format,
          sceneDuration: composer.sceneDuration,
          customPrompt: composer.customPrompt,
          imageData: composer.mode === "scene" ? composer.imageData : undefined,
          imageMimeType: composer.mode === "scene" ? composer.imageMimeType : undefined,
          sceneLabel: composer.mode === "scene" ? composer.sceneLabel : undefined,
          audioRefData: composer.mode === "composer" ? composer.audioRefData || undefined : undefined,
          audioRefMimeType:
            composer.mode === "composer" ? composer.audioRefMimeType || undefined : undefined,
        }),
      });

      const payload = (await response.json()) as {
        id?: string;
        interactionId?: string;
        model?: "lyria-4" | "lyria-3.5" | "lyria-3-clip-preview";
        mimeType?: string;
        audioUrl?: string;
        downloadUrl?: string;
        byteLength?: number;
        notes?: string;
        promptSummary?: string;
        canEdit?: boolean;
        formatLabel?: string;
        error?: string;
      };

      if (!response.ok || !payload.id || !payload.audioUrl) {
        throw new Error(payload.error || "Unable to generate audio loop.");
      }

      const trackTitle =
        composer.mode === "scene" && composer.sceneLabel
          ? `${composer.sceneLabel} — ${composer.mood}`
          : `${composer.mood} Study Beat`;

      const newTrack: GeneratedTrack = {
        id: payload.id,
        title: trackTitle,
        interactionId: payload.interactionId,
        model: payload.model || "lyria-3-clip-preview",
        mimeType: payload.mimeType || "audio/mpeg",
        audioUrl: payload.audioUrl,
        downloadUrl: payload.downloadUrl || payload.audioUrl,
        byteLength: payload.byteLength || 0,
        createdAt: Date.now(),
        mode: composer.mode,
        mood: composer.mood,
        bpm: composer.bpm,
        instruments: [...composer.instruments],
        formatLabel: payload.formatLabel || "Studio Loop",
        promptSummary: payload.promptSummary || "",
        notes: payload.notes,
        scenePreviewUrl: composer.mode === "scene" ? composer.scenePreviewUrl : undefined,
        canEdit: Boolean(payload.canEdit),
      };

      setTracks((prev) => [newTrack, ...prev]);
      setActiveTrackId(newTrack.id);
      saveRecipe(composer, trackTitle);
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : "An unexpected error occurred while generating music.",
      );
    } finally {
      setIsGenerating(false);
    }
  };

  const handleApplyEdit = async (instruction: string, format: "full-mp3" | "master-wav") => {
    if (!activeTrack?.interactionId || isEditing) return;
    setEditError(null);
    setIsEditing(true);

    try {
      const response = await fetch("/api/music/edit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          previousInteractionId: activeTrack.interactionId,
          instruction,
          format,
          parentTitle: activeTrack.title,
        }),
      });

      const payload = (await response.json()) as {
        id?: string;
        interactionId?: string;
        mimeType?: string;
        audioUrl?: string;
        downloadUrl?: string;
        byteLength?: number;
        notes?: string;
        canEdit?: boolean;
        formatLabel?: string;
        error?: string;
      };

      if (!response.ok || !payload.id || !payload.audioUrl) {
        throw new Error(payload.error || "Unable to edit the current track.");
      }

      const editedTrack: GeneratedTrack = {
        ...activeTrack,
        id: payload.id,
        title: `${activeTrack.title.replace(/ \(Edited\)$/, "")} (Edited)`,
        interactionId: payload.interactionId,
        mimeType: payload.mimeType || activeTrack.mimeType,
        audioUrl: payload.audioUrl,
        downloadUrl: payload.downloadUrl || payload.audioUrl,
        byteLength: payload.byteLength || 0,
        createdAt: Date.now(),
        formatLabel: payload.formatLabel || activeTrack.formatLabel,
        notes: payload.notes,
        canEdit: Boolean(payload.canEdit),
        isEdited: true,
      };

      setTracks((prev) => [editedTrack, ...prev]);
      setActiveTrackId(editedTrack.id);
    } catch (err) {
      setEditError(err instanceof Error ? err.message : "Track refinement failed.");
    } finally {
      setIsEditing(false);
    }
  };

  const handleSelectMode = (mode: StudioMode) => {
    setComposer((prev) => ({ ...prev, mode }));
  };

  const handleNewLoop = () => {
    setErrorMessage(null);
    setEditError(null);
    setComposer(DEFAULT_COMPOSER);
    document.getElementById("composer")?.scrollIntoView({ behavior: "smooth" });
  };

  const handleLoadRecipe = (recipe: SavedRecipe) => {
    setComposer((prev) => ({
      ...prev,
      mode: "composer",
      mood: recipe.mood,
      bpm: recipe.bpm,
      instruments: recipe.instruments,
      customPrompt: recipe.customPrompt,
    }));
    document.getElementById("composer")?.scrollIntoView({ behavior: "smooth" });
  };

  return (
    <div className="min-h-screen bg-[#0B0E14] text-[#E6E9F0]">
      <TopBar onSelectMode={handleSelectMode} onNewLoop={handleNewLoop} />

      <main className="mx-auto max-w-[1380px] px-6 py-8">
        {/* Studio Intro */}
        <div className="mb-8 max-w-3xl">
          <h1
            className="font-display font-semibold tracking-tight text-[#F3F5F8] text-balance"
            style={{ fontSize: "clamp(1.85rem, 3vw, 2.5rem)", lineHeight: 1.15 }}
          >
            Custom soundtracks and lo-fi study loops, scored to your scene
          </h1>
          <p className="mt-2.5 text-sm leading-relaxed text-[#9BA3B4]">
            Dial in mood, tempo, and instrumentation—or upload a photograph of your room, desk, or landscape—to compose royalty-free loops and uncompressed WAV masters.
          </p>
        </div>

        {/* Main 2-Column Studio Console */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
          <div className="lg:col-span-6">
            <ComposerPanel
              values={composer}
              onChange={setComposer}
              onGenerate={() => void handleGenerate()}
              isGenerating={isGenerating}
              elapsedSeconds={elapsedSeconds}
              errorMessage={errorMessage}
              onDismissError={() => setErrorMessage(null)}
            />
          </div>

          <div className="lg:col-span-6 lg:sticky lg:top-6">
            <PlayerDeck
              track={activeTrack}
              onApplyEdit={handleApplyEdit}
              isEditing={isEditing}
              editError={editError}
            />
          </div>
        </div>

        {/* Session Audio & Recipes */}
        <div className="mt-8">
          <SessionLoopsList
            tracks={tracks}
            activeTrackId={activeTrackId}
            recipes={recipes}
            onSelectTrack={(t) => setActiveTrackId(t.id)}
            onLoadRecipe={handleLoadRecipe}
          />
        </div>

        {/* Export & Royalty-Free Guide */}
        <section
          id="export-guide"
          aria-label="Export and Licensing Guide"
          className="mt-8 grid grid-cols-1 gap-6 border-t border-[#232A38] pt-8 md:grid-cols-3"
        >
          <div>
            <h3 className="text-sm font-semibold text-[#F3F5F8]">Royalty-Free Creator Use</h3>
            <p className="mt-1.5 text-xs leading-relaxed text-[#8892A6]">
              Export generated loops and tracks for study streams, podcasts, YouTube backgrounds, and indie game prototypes without per-play licensing fees.
            </p>
          </div>
          <div>
            <h3 className="text-sm font-semibold text-[#F3F5F8]">Loop vs. Master WAV</h3>
            <p className="mt-1.5 text-xs leading-relaxed text-[#8892A6]">
              Use 30s Loop mode for compact seamless background loops, or Studio Master WAV when you need uncompressed audio for multi-turn stem editing and DAW mixing.
            </p>
          </div>
          <div>
            <h3 className="text-sm font-semibold text-[#F3F5F8]">Instrumental Sketch Input</h3>
            <p className="mt-1.5 text-xs leading-relaxed text-[#8892A6]">
              Attach an instrumental chord progression in WAV or MP3 format to arrange drums, bass, and lo-fi textures directly around your own harmony.
            </p>
          </div>
        </section>
      </main>
    </div>
  );
}
