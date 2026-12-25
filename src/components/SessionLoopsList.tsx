import { useMemo, useState } from "react";
import { Download, Play, Search, Sliders, Trash2 } from "lucide-react";
import { getTrackDownloadFilename } from "../storage/trackStore";
import type { GeneratedTrack, MusicalScale } from "../types/studio";

export interface SavedRecipe {
  id: string;
  title: string;
  mood: string;
  bpm: number;
  keyRoot?: string;
  keyScale?: MusicalScale;
  swing?: number;
  energy?: number;
  instruments: string[];
  customPrompt: string;
  createdAt: number;
}

interface SessionLoopsListProps {
  tracks: GeneratedTrack[];
  activeTrackId: string | null;
  recipes: SavedRecipe[];
  onSelectTrack: (track: GeneratedTrack) => void;
  onDeleteTrack: (id: string) => void;
  onLoadRecipe: (recipe: SavedRecipe) => void;
}

function formatCreatedTime(ts: number): string {
  return new Date(ts).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

export function SessionLoopsList({
  tracks,
  activeTrackId,
  recipes,
  onSelectTrack,
  onDeleteTrack,
  onLoadRecipe,
}: SessionLoopsListProps) {
  const [query, setQuery] = useState("");
  const [tab, setTab] = useState<"tracks" | "recipes">("tracks");

  const filteredTracks = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return tracks;
    return tracks.filter(
      (t) =>
        t.title.toLowerCase().includes(q) ||
        t.mood.toLowerCase().includes(q) ||
        `${t.keyRoot} ${t.keyScale}`.toLowerCase().includes(q) ||
        t.instruments.some((i) => i.toLowerCase().includes(q))
    );
  }, [tracks, query]);

  const filteredRecipes = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return recipes;
    return recipes.filter(
      (r) =>
        r.title.toLowerCase().includes(q) ||
        r.mood.toLowerCase().includes(q) ||
        r.instruments.some((i) => i.toLowerCase().includes(q))
    );
  }, [recipes, query]);

  return (
    <section
      id="session-loops"
      aria-label="Saved Loops and Recipes"
      className="rounded-xl border border-[#232A38] bg-[#131822] p-6"
    >
      <div className="flex flex-col gap-4 border-b border-[#232A38] pb-5 md:flex-row md:items-center md:justify-between">
        <div>
          <h2 className="font-display text-xl font-semibold tracking-tight text-[#F3F5F8]">
            Saved Loops &amp; Recipes
          </h2>
          <p className="mt-1 text-xs text-[#9BA3B4]">
            Generated and synth-rendered tracks are saved locally in your browser across reloads.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="inline-flex items-center gap-1 rounded-lg border border-[#232A38] bg-[#0B0E14] p-1">
            <button
              type="button"
              onClick={() => setTab("tracks")}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                tab === "tracks"
                  ? "bg-[#1D2432] text-[#F3F5F8]"
                  : "text-[#9BA3B4] hover:text-[#F3F5F8]"
              }`}
            >
              Saved Audio ({tracks.length})
            </button>
            <button
              type="button"
              onClick={() => setTab("recipes")}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                tab === "recipes"
                  ? "bg-[#1D2432] text-[#F3F5F8]"
                  : "text-[#9BA3B4] hover:text-[#F3F5F8]"
              }`}
            >
              Saved Recipes ({recipes.length})
            </button>
          </div>

          <div className="relative">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#6E778B]"
              aria-hidden="true"
            />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter mood, key, or instrument..."
              aria-label="Filter saved loops and recipes"
              className="w-56 rounded-lg border border-[#232A38] bg-[#0B0E14] py-1.5 pl-8 pr-3 text-xs text-[#F3F5F8] placeholder:text-[#5F687B] focus:border-[#E5984E] focus:outline-none"
            />
          </div>
        </div>
      </div>

      {tab === "tracks" ? (
        filteredTracks.length === 0 ? (
          <div className="py-10 text-center">
            <p className="text-sm font-medium text-[#CBD2E0]">No saved audio tracks yet</p>
            <p className="mt-1 text-xs text-[#8892A6]">
              Click Save 8-Bar Synth WAV or compose with Lyria above—tracks persist automatically in IndexedDB.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-[#232A38]">
            {filteredTracks.map((item) => {
              const isSelected = item.id === activeTrackId;
              return (
                <div
                  key={item.id}
                  className={`flex flex-col gap-3 py-3.5 sm:flex-row sm:items-center sm:justify-between ${
                    isSelected ? "bg-[#19202D]/60 -mx-3 px-3 rounded-lg" : ""
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2.5">
                      <span className="truncate text-sm font-medium text-[#F3F5F8]">
                        {item.title}
                      </span>
                      {isSelected && (
                        <span className="text-xs font-medium text-[#E5984E] whitespace-nowrap shrink-0">
                          Loaded
                        </span>
                      )}
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs font-mono tabular-nums text-[#8892A6]">
                      <span>{item.bpm} BPM</span>
                      <span aria-hidden="true">·</span>
                      <span>
                        {item.keyRoot} {item.keyScale}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{item.mood}</span>
                      <span aria-hidden="true">·</span>
                      <span>{item.formatLabel}</span>
                      <span aria-hidden="true">·</span>
                      <span>{formatCreatedTime(item.createdAt)}</span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => onSelectTrack(item)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#232A38] bg-[#0B0E14] px-3 py-1.5 text-xs font-medium text-[#E6E9F0] hover:border-[#E5984E] transition-colors whitespace-nowrap shrink-0"
                    >
                      <Play className="h-3 w-3 text-[#E5984E]" aria-hidden="true" />
                      Load Deck
                    </button>
                    <a
                      href={item.downloadUrl}
                      download={getTrackDownloadFilename(item.title, item.mimeType)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#232A38] bg-[#0B0E14] px-3 py-1.5 text-xs font-medium text-[#9BA3B4] hover:text-[#F3F5F8] transition-colors whitespace-nowrap shrink-0"
                    >
                      <Download className="h-3 w-3" aria-hidden="true" />
                      Export
                    </a>
                    <button
                      type="button"
                      onClick={() => onDeleteTrack(item.id)}
                      aria-label={`Delete ${item.title}`}
                      className="inline-flex items-center justify-center rounded-lg border border-[#232A38] bg-[#0B0E14] p-1.5 text-[#8892A6] hover:border-[#DC2626]/50 hover:text-[#FCA5A5] transition-colors shrink-0"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )
      ) : filteredRecipes.length === 0 ? (
        <div className="py-10 text-center">
          <p className="text-sm font-medium text-[#CBD2E0]">No saved recipes found</p>
          <p className="mt-1 text-xs text-[#8892A6]">
            Recipes are saved automatically each time you render or generate a soundtrack.
          </p>
        </div>
      ) : (
        <div className="divide-y divide-[#232A38]">
          {filteredRecipes.map((recipe) => (
            <div
              key={recipe.id}
              className="flex flex-col gap-3 py-3.5 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="min-w-0">
                <p className="truncate text-sm font-medium text-[#F3F5F8]">{recipe.title}</p>
                <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs font-mono tabular-nums text-[#8892A6]">
                  <span>{recipe.bpm} BPM</span>
                  {recipe.keyRoot && recipe.keyScale && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>
                        {recipe.keyRoot} {recipe.keyScale}
                      </span>
                    </>
                  )}
                  <span aria-hidden="true">·</span>
                  <span>{recipe.mood}</span>
                  {recipe.instruments.length > 0 && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="truncate font-sans">
                        {recipe.instruments.slice(0, 3).join(", ")}
                      </span>
                    </>
                  )}
                </div>
              </div>

              <button
                type="button"
                onClick={() => onLoadRecipe(recipe)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#232A38] bg-[#0B0E14] px-3 py-1.5 text-xs font-medium text-[#E6E9F0] hover:border-[#E5984E] transition-colors whitespace-nowrap shrink-0"
              >
                <Sliders className="h-3 w-3 text-[#E5984E]" aria-hidden="true" />
                Load Settings
              </button>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
