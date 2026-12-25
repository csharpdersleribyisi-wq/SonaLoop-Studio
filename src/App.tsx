import { useEffect, useRef, useState } from "react";
import { renderLofiLoopToWav } from "./audio/lofiSynth";
import { ComposerPanel, type ComposerValues } from "./components/ComposerPanel";
import { PlayerDeck } from "./components/PlayerDeck";
import { SessionLoopsList, type SavedRecipe } from "./components/SessionLoopsList";
import { TopBar } from "./components/TopBar";
import { deleteTrackFromDB, loadTracksFromDB, saveTrackToDB } from "./storage/trackStore";
import type { GeneratedTrack, MusicalParams, StudioMode } from "./types/studio";

const RECIPES_STORAGE_KEY = "sonaloop_saved_recipes_v1";

const DEFAULT_COMPOSER: ComposerValues = {
  mode: "composer",
  mood: "Rainy Midnight",
  bpm: 78,
  keyRoot: "D",
  keyScale: "Minor",
  swing: 42,
  energy: 38,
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
  const [trackBlobs, setTrackBlobs] = useState<Record<string, Blob>>({});
  const [activeTrackId, setActiveTrackId] = useState<string | null>(null);
  const [recipes, setRecipes] = useState<SavedRecipe[]>(() => loadSavedRecipes());

  const [isGenerating, setIsGenerating] = useState(false);
  const [isRenderingSynth, setIsRenderingSynth] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [isEditing, setIsEditing] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);

  const timerRef = useRef<number | null>(null);
  const createdUrlsRef = useRef<string[]>([]);

  // Hydrate persisted tracks and audio blobs from IndexedDB on mount
  useEffect(() => {
    let cancelled = false;
    void loadTracksFromDB().then(({ tracks: hydratedTracks, blobs }) => {
      if (cancelled || hydratedTracks.length === 0) return;
      const blobRecord: Record<string, Blob> = {};
      blobs.forEach((blob, id) => {
        blobRecord[id] = blob;
      });
      hydratedTracks.forEach((t) => createdUrlsRef.current.push(t.audioUrl));
      setTracks(hydratedTracks);
      setTrackBlobs(blobRecord);
    });

    return () => {
      cancelled = true;
      createdUrlsRef.current.forEach((u) => URL.revokeObjectURL(u));
    };
  }, []);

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
  const activeTrackBlob = activeTrack ? trackBlobs[activeTrack.id] ?? null : null;

  const musicalParams: MusicalParams = {
    mood: composer.mood,
    bpm: composer.bpm,
    keyRoot: composer.keyRoot,
    keyScale: composer.keyScale,
    swing: composer.swing,
    energy: composer.energy,
    instruments: composer.instruments,
  };

  const saveRecipe = (values: ComposerValues, title: string) => {
    const nextRecipe: SavedRecipe = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      title,
      mood: values.mood,
      bpm: values.bpm,
      keyRoot: values.keyRoot,
      keyScale: values.keyScale,
      swing: values.swing,
      energy: values.energy,
      instruments: values.instruments,
      customPrompt: values.customPrompt,
      createdAt: Date.now(),
    };
    setRecipes((prev) => [nextRecipe, ...prev].slice(0, 20));
  };

  const persistTrackLocally = async (track: GeneratedTrack, blob: Blob) => {
    const objectUrl = URL.createObjectURL(blob);
    createdUrlsRef.current.push(objectUrl);
    const localTrack: GeneratedTrack = {
      ...track,
      audioUrl: objectUrl,
      downloadUrl: objectUrl,
      byteLength: blob.size,
      persisted: true,
    };

    setTrackBlobs((prev) => ({ ...prev, [localTrack.id]: blob }));
    setTracks((prev) => [localTrack, ...prev]);
    setActiveTrackId(localTrack.id);

    try {
      await saveTrackToDB(localTrack, blob);
    } catch {
      // keep in memory even if storage quota is blocked
    }
  };

  const handleRenderSynthLoop = async () => {
    if (isRenderingSynth || isGenerating) return;
    setErrorMessage(null);
    setEditError(null);
    setIsRenderingSynth(true);

    try {
      const { blob } = await renderLofiLoopToWav(musicalParams, 8);
      const trackId = `synth-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const trackTitle = `${composer.mood} Synth Loop (${composer.keyRoot} ${composer.keyScale})`;

      const synthTrack: GeneratedTrack = {
        id: trackId,
        title: trackTitle,
        model: "preview-synth",
        mimeType: "audio/wav",
        audioUrl: "",
        downloadUrl: "",
        byteLength: blob.size,
        createdAt: Date.now(),
        mode: composer.mode,
        mood: composer.mood,
        bpm: composer.bpm,
        keyRoot: composer.keyRoot,
        keyScale: composer.keyScale,
        swing: composer.swing,
        energy: composer.energy,
        instruments: [...composer.instruments],
        formatLabel: "8-Bar Synth Loop · WAV",
        promptSummary: `${composer.mood} · ${composer.bpm} BPM · ${composer.keyRoot} ${composer.keyScale}`,
        canEdit: false,
      };

      await persistTrackLocally(synthTrack, blob);
      saveRecipe(composer, trackTitle);
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : "Could not render procedural synth loop."
      );
    } finally {
      setIsRenderingSynth(false);
    }
  };

  const handleGenerate = async () => {
    if (isGenerating || isRenderingSynth) return;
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
          keyRoot: composer.keyRoot,
          keyScale: composer.keyScale,
          swing: composer.swing,
          energy: composer.energy,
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

      const audioRes = await fetch(payload.audioUrl);
      if (!audioRes.ok) {
        throw new Error("Audio generated, but downloading the stream into local storage failed.");
      }
      const audioBlob = await audioRes.blob();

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
        byteLength: audioBlob.size || payload.byteLength || 0,
        createdAt: Date.now(),
        mode: composer.mode,
        mood: composer.mood,
        bpm: composer.bpm,
        keyRoot: composer.keyRoot,
        keyScale: composer.keyScale,
        swing: composer.swing,
        energy: composer.energy,
        instruments: [...composer.instruments],
        formatLabel: payload.formatLabel || "Studio Loop",
        promptSummary: payload.promptSummary || "",
        notes: payload.notes,
        scenePreviewUrl: composer.mode === "scene" ? composer.scenePreviewUrl : undefined,
        canEdit: Boolean(payload.canEdit),
      };

      await persistTrackLocally(newTrack, audioBlob);
      saveRecipe(composer, trackTitle);
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : "An unexpected error occurred while generating music."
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

      const audioRes = await fetch(payload.audioUrl);
      if (!audioRes.ok) {
        throw new Error("Edited audio was returned, but caching failed.");
      }
      const audioBlob = await audioRes.blob();

      const editedTrack: GeneratedTrack = {
        ...activeTrack,
        id: payload.id,
        title: `${activeTrack.title.replace(/ \(Edited\)$/, "")} (Edited)`,
        interactionId: payload.interactionId,
        mimeType: payload.mimeType || activeTrack.mimeType,
        audioUrl: payload.audioUrl,
        downloadUrl: payload.downloadUrl || payload.audioUrl,
        byteLength: audioBlob.size || payload.byteLength || 0,
        createdAt: Date.now(),
        formatLabel: payload.formatLabel || activeTrack.formatLabel,
        notes: payload.notes,
        canEdit: Boolean(payload.canEdit),
        isEdited: true,
      };

      await persistTrackLocally(editedTrack, audioBlob);
    } catch (err) {
      setEditError(err instanceof Error ? err.message : "Track refinement failed.");
    } finally {
      setIsEditing(false);
    }
  };

  const handleDeleteTrack = (id: string) => {
    setTracks((prev) => {
      const target = prev.find((t) => t.id === id);
      if (target?.audioUrl.startsWith("blob:")) {
        URL.revokeObjectURL(target.audioUrl);
      }
      return prev.filter((t) => t.id !== id);
    });
    setTrackBlobs((prev) => {
      const copy = { ...prev };
      delete copy[id];
      return copy;
    });
    if (activeTrackId === id) {
      setActiveTrackId(null);
    }
    void deleteTrackFromDB(id);
  };

  const handleSelectMode = (mode: StudioMode) => {
    setComposer((prev) => ({ ...prev, mode }));
  };

  const handleNewLoop = () => {
    setErrorMessage(null);
    setEditError(null);
    setActiveTrackId(null);
    setComposer(DEFAULT_COMPOSER);
    document.getElementById("composer")?.scrollIntoView({ behavior: "smooth" });
  };

  const handleLoadRecipe = (recipe: SavedRecipe) => {
    setComposer((prev) => ({
      ...prev,
      mode: "composer",
      mood: recipe.mood,
      bpm: recipe.bpm,
      keyRoot: recipe.keyRoot ?? prev.keyRoot,
      keyScale: recipe.keyScale ?? prev.keyScale,
      swing: typeof recipe.swing === "number" ? recipe.swing : prev.swing,
      energy: typeof recipe.energy === "number" ? recipe.energy : prev.energy,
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
            Dial in mood, key, tempo, swing, and instrumentation—audition live on the built-in lo-fi synth, bake analog textures into WAV, or compose with Lyria.
          </p>
        </div>

        {/* Main 2-Column Studio Console */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
          <div className="lg:col-span-6">
            <ComposerPanel
              values={composer}
              onChange={setComposer}
              onGenerate={() => void handleGenerate()}
              onRenderSynthLoop={() => void handleRenderSynthLoop()}
              isGenerating={isGenerating}
              isRenderingSynth={isRenderingSynth}
              elapsedSeconds={elapsedSeconds}
              errorMessage={errorMessage}
              onDismissError={() => setErrorMessage(null)}
            />
          </div>

          <div className="lg:col-span-6 lg:sticky lg:top-6">
            <PlayerDeck
              track={activeTrack}
              trackBlob={activeTrackBlob}
              musicalParams={musicalParams}
              onClearTrack={() => setActiveTrackId(null)}
              onRenderSynthLoop={() => void handleRenderSynthLoop()}
              isRenderingSynth={isRenderingSynth}
              onApplyEdit={handleApplyEdit}
              isEditing={isEditing}
              editError={editError}
            />
          </div>
        </div>

        {/* Saved Loops & Recipes */}
        <div className="mt-8">
          <SessionLoopsList
            tracks={tracks}
            activeTrackId={activeTrackId}
            recipes={recipes}
            onSelectTrack={(t) => setActiveTrackId(t.id)}
            onDeleteTrack={handleDeleteTrack}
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
            <h3 className="text-sm font-semibold text-[#F3F5F8]">Live Synth &amp; Mixed WAV</h3>
            <p className="mt-1.5 text-xs leading-relaxed text-[#8892A6]">
              Audition your key, swing, and instrumentation live in the deck, save an 8-bar synth loop, and bake tape warmth, vinyl crackle, and rain directly into 16-bit PCM WAV exports.
            </p>
          </div>
          <div>
            <h3 className="text-sm font-semibold text-[#F3F5F8]">Persistent Browser Library</h3>
            <p className="mt-1.5 text-xs leading-relaxed text-[#8892A6]">
              Both procedural synth renders and Lyria tracks are stored locally in IndexedDB so your audio loops and prompt recipes stay available across page reloads.
            </p>
          </div>
          <div>
            <h3 className="text-sm font-semibold text-[#F3F5F8]">Instrumental Sketch Input</h3>
            <p className="mt-1.5 text-xs leading-relaxed text-[#8892A6]">
              Attach an instrumental chord progression in WAV or MP3 format to arrange drums, bass, and lo-fi textures directly around your own harmony with Lyria 4.
            </p>
          </div>
        </section>
      </main>
    </div>
  );
}
