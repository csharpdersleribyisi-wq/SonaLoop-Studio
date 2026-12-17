import { useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  Download,
  Loader2,
  Pause,
  Play,
  Repeat,
  RotateCcw,
  SlidersHorizontal,
  Volume2,
  Wand2,
} from "lucide-react";
import { StudioAmbienceEngine } from "../audio/ambienceEngine";
import { EDIT_SUGGESTIONS } from "../data/presets";
import type { GeneratedTrack } from "../types/studio";

interface PlayerDeckProps {
  track: GeneratedTrack | null;
  onApplyEdit: (instruction: string, format: "full-mp3" | "master-wav") => Promise<void>;
  isEditing: boolean;
  editError: string | null;
}

function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return "0:00";
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${secs.toString().padStart(2, "0")}`;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function PlayerDeck({ track, onApplyEdit, isEditing, editError }: PlayerDeckProps) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<StudioAmbienceEngine | null>(null);
  const rafRef = useRef<number | null>(null);

  const [isPlaying, setIsPlaying] = useState(false);
  const [isLooping, setIsLooping] = useState(true);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [masterVolume, setMasterVolume] = useState(88);

  // Real-time Web Audio lo-fi texture controls
  const [tapeWarmth, setTapeWarmth] = useState(22);
  const [vinylLevel, setVinylLevel] = useState(0);
  const [rainLevel, setRainLevel] = useState(0);

  // Multi-turn track edit prompt (lyria-4)
  const [editInstruction, setEditInstruction] = useState("");

  useEffect(() => {
    const engine = new StudioAmbienceEngine();
    engineRef.current = engine;
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      engine.dispose();
    };
  }, []);

  // Reset playback state when track switches
  useEffect(() => {
    setIsPlaying(false);
    setCurrentTime(0);
    setDuration(0);
    if (audioRef.current && track) {
      audioRef.current.pause();
      audioRef.current.load();
    }
  }, [track?.id]);

  // Sync audio parameters to Web Audio engine
  useEffect(() => {
    const engine = engineRef.current;
    if (!engine) return;
    engine.setMasterVolume(masterVolume / 100);
    engine.setTapeWarmth(tapeWarmth);
    engine.setVinylLevel(vinylLevel, isPlaying);
    engine.setRainLevel(rainLevel, isPlaying);
  }, [masterVolume, tapeWarmth, vinylLevel, rainLevel, isPlaying]);

  // Real-time frequency bar visualizer driven by AnalyserNode
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const bins = new Uint8Array(new ArrayBuffer(64));

    const drawFrame = () => {
      const width = canvas.width;
      const height = canvas.height;
      ctx.clearRect(0, 0, width, height);

      const hasAudioData = isPlaying && engineRef.current?.getFrequencyData(bins);
      const barCount = 48;
      const gap = 3;
      const barWidth = (width - gap * (barCount - 1)) / barCount;
      const progressRatio = duration > 0 ? currentTime / duration : 0;

      for (let i = 0; i < barCount; i++) {
        const rawVal = hasAudioData ? bins[i] / 255 : 0.08 + Math.sin(i * 0.45) * 0.04;
        const barHeight = Math.max(4, rawVal * (height - 8));
        const x = i * (barWidth + gap);
        const y = height - barHeight;
        const barRatio = i / barCount;

        ctx.fillStyle = barRatio <= progressRatio ? "#E5984E" : "#2D3648";
        ctx.beginPath();
        ctx.roundRect(x, y, barWidth, barHeight, 2);
        ctx.fill();
      }

      if (isPlaying && !prefersReducedMotion) {
        rafRef.current = requestAnimationFrame(drawFrame);
      }
    };

    drawFrame();

    return () => {
      if (rafRef.current) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [isPlaying, currentTime, duration, track?.id]);

  const togglePlay = async () => {
    const audio = audioRef.current;
    const engine = engineRef.current;
    if (!audio || !engine || !track) return;

    engine.connectAudioElement(audio);
    await engine.resume();

    if (audio.paused) {
      await audio.play();
      setIsPlaying(true);
    } else {
      audio.pause();
      setIsPlaying(false);
    }
  };

  const handleRestart = async () => {
    const audio = audioRef.current;
    const engine = engineRef.current;
    if (!audio || !engine || !track) return;
    engine.connectAudioElement(audio);
    await engine.resume();
    audio.currentTime = 0;
    setCurrentTime(0);
    if (audio.paused) {
      await audio.play();
      setIsPlaying(true);
    }
  };

  const handleSeek = (ratio: number) => {
    const audio = audioRef.current;
    if (!audio || !duration) return;
    const next = Math.max(0, Math.min(duration, ratio * duration));
    audio.currentTime = next;
    setCurrentTime(next);
  };

  if (!track) {
    return (
      <section
        aria-label="Studio Playback Deck"
        className="flex min-h-[420px] flex-col justify-between rounded-xl border border-[#232A38] bg-[#131822] p-6"
      >
        <div>
          <h2 className="font-display text-xl font-semibold tracking-tight text-[#F3F5F8]">
            Playback &amp; Texture Deck
          </h2>
          <p className="mt-1 text-xs text-[#9BA3B4]">
            Your generated music loop or soundtrack will load here for seamless looping, tape warmth shaping, and export.
          </p>
        </div>

        <div className="my-8 flex flex-col items-center justify-center rounded-lg border border-dashed border-[#2A3344] bg-[#0B0E14]/60 px-6 py-14 text-center">
          <SlidersHorizontal className="h-7 w-7 text-[#6E778B]" aria-hidden="true" />
          <p className="mt-3 text-sm font-medium text-[#E6E9F0]">Ready to compose</p>
          <p className="mt-1 max-w-sm text-xs leading-relaxed text-[#8892A6]">
            Select a mood, tempo, and instrumentation on the left—or switch to Scene Photo to score directly from an image.
          </p>
        </div>

        <div className="border-t border-[#232A38] pt-4 text-xs text-[#8892A6]">
          <span className="font-medium text-[#CBD2E0]">Built-in Playback Textures:</span>{" "}
          Real-time Web Audio tape roll-off, subtle vinyl crackle, and soft window rain layer seamlessly over any generated loop.
        </div>
      </section>
    );
  }

  return (
    <section
      aria-label="Studio Playback Deck"
      className="rounded-xl border border-[#232A38] bg-[#131822] p-6"
    >
      {/* Track Header */}
      <div className="flex flex-col gap-3 border-b border-[#232A38] pb-5 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <h2 className="truncate font-display text-xl font-semibold tracking-tight text-[#F3F5F8]">
            {track.title}
          </h2>
          <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-mono tabular-nums text-[#9BA3B4]">
            <span>{track.bpm} BPM</span>
            <span aria-hidden="true">·</span>
            <span>{track.mood}</span>
            <span aria-hidden="true">·</span>
            <span>{track.formatLabel}</span>
            <span aria-hidden="true">·</span>
            <span>{formatBytes(track.byteLength)}</span>
            <span aria-hidden="true">·</span>
            <span>{track.model}</span>
          </div>
        </div>

        <a
          href={track.downloadUrl}
          download
          className="inline-flex items-center gap-2 rounded-lg border border-[#323C4F] bg-[#181F2C] px-3.5 py-2 text-xs font-medium text-[#F3F5F8] hover:border-[#E5984E] transition-colors whitespace-nowrap shrink-0"
        >
          <Download className="h-3.5 w-3.5 text-[#E5984E]" aria-hidden="true" />
          Download {track.mimeType === "audio/wav" ? "WAV" : "MP3"}
        </a>
      </div>

      {/* Hidden HTML5 Audio Source connected to StudioAmbienceEngine */}
      <audio
        ref={audioRef}
        src={track.audioUrl}
        loop={isLooping}
        preload="auto"
        onLoadedMetadata={(e) => setDuration(e.currentTarget.duration || 0)}
        onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
        onEnded={() => {
          if (!isLooping) setIsPlaying(false);
        }}
        onPause={() => setIsPlaying(false)}
        onPlay={() => setIsPlaying(true)}
      />

      {/* Spectrum Visualizer & Scrubbable Progress */}
      <div className="mt-5 rounded-lg border border-[#232A38] bg-[#0B0E14] p-4">
        <canvas
          ref={canvasRef}
          width={640}
          height={96}
          onClick={(e) => {
            const rect = e.currentTarget.getBoundingClientRect();
            const ratio = (e.clientX - rect.left) / rect.width;
            handleSeek(ratio);
          }}
          aria-label="Live audio spectrum and timeline scrubber"
          className="h-24 w-full cursor-pointer"
        />

        <div className="mt-3 flex items-center justify-between text-xs font-mono tabular-nums text-[#8892A6]">
          <span>{formatTime(currentTime)}</span>
          <input
            type="range"
            aria-label="Seek track timeline"
            min={0}
            max={duration || 100}
            step={0.1}
            value={currentTime}
            onChange={(e) => {
              const next = Number(e.target.value);
              if (audioRef.current) audioRef.current.currentTime = next;
              setCurrentTime(next);
            }}
            className="studio-slider mx-4 flex-1"
          />
          <span>{formatTime(duration)}</span>
        </div>
      </div>

      {/* Transport Controls */}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => void togglePlay()}
            className="inline-flex items-center gap-2 rounded-lg bg-[#E5984E] px-4 py-2 text-xs font-semibold text-[#0B0E14] hover:bg-[#EEAA67] transition-colors whitespace-nowrap shrink-0"
          >
            {isPlaying ? (
              <>
                <Pause className="h-3.5 w-3.5" aria-hidden="true" />
                Pause
              </>
            ) : (
              <>
                <Play className="h-3.5 w-3.5" aria-hidden="true" />
                Play Loop
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() => void handleRestart()}
            aria-label="Restart track"
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#232A38] bg-[#0B0E14] px-3 py-2 text-xs font-medium text-[#CBD2E0] hover:border-[#3A455A] transition-colors whitespace-nowrap shrink-0"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            Restart
          </button>

          <button
            type="button"
            aria-pressed={isLooping}
            onClick={() => setIsLooping((prev) => !prev)}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              isLooping
                ? "border-[#E5984E] bg-[#1D2432] text-[#F3F5F8]"
                : "border-[#232A38] bg-[#0B0E14] text-[#9BA3B4]"
            }`}
          >
            <Repeat className="h-3.5 w-3.5" aria-hidden="true" />
            {isLooping ? "Loop On" : "Loop Off"}
          </button>
        </div>

        <div className="flex items-center gap-2.5">
          <Volume2 className="h-4 w-4 text-[#9BA3B4]" aria-hidden="true" />
          <input
            type="range"
            aria-label="Master volume"
            min={0}
            max={100}
            value={masterVolume}
            onChange={(e) => setMasterVolume(Number(e.target.value))}
            className="studio-slider w-24"
          />
          <span className="w-9 text-right font-mono text-xs tabular-nums text-[#9BA3B4]">
            {masterVolume}%
          </span>
        </div>
      </div>

      {/* Analog Lo-Fi Texture Rack (Web Audio API) */}
      <div className="mt-6 border-t border-[#232A38] pt-5">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-medium text-[#F3F5F8]">Analog Playback Textures</h3>
          <span className="text-xs text-[#8892A6]">Live Web Audio shaping</span>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div className="rounded-lg border border-[#232A38] bg-[#0B0E14] p-3.5">
            <div className="flex items-center justify-between text-xs">
              <label htmlFor="tape-warmth" className="font-medium text-[#E6E9F0]">
                Tape Warmth
              </label>
              <span className="font-mono tabular-nums text-[#E5984E]">{tapeWarmth}%</span>
            </div>
            <input
              id="tape-warmth"
              type="range"
              min={0}
              max={100}
              value={tapeWarmth}
              onChange={(e) => setTapeWarmth(Number(e.target.value))}
              className="studio-slider mt-2.5 w-full"
            />
          </div>

          <div className="rounded-lg border border-[#232A38] bg-[#0B0E14] p-3.5">
            <div className="flex items-center justify-between text-xs">
              <label htmlFor="vinyl-crackle" className="font-medium text-[#E6E9F0]">
                Vinyl Crackle
              </label>
              <span className="font-mono tabular-nums text-[#E5984E]">{vinylLevel}%</span>
            </div>
            <input
              id="vinyl-crackle"
              type="range"
              min={0}
              max={100}
              value={vinylLevel}
              onChange={(e) => setVinylLevel(Number(e.target.value))}
              className="studio-slider mt-2.5 w-full"
            />
          </div>

          <div className="rounded-lg border border-[#232A38] bg-[#0B0E14] p-3.5">
            <div className="flex items-center justify-between text-xs">
              <label htmlFor="window-rain" className="font-medium text-[#E6E9F0]">
                Window Rain
              </label>
              <span className="font-mono tabular-nums text-[#E5984E]">{rainLevel}%</span>
            </div>
            <input
              id="window-rain"
              type="range"
              min={0}
              max={100}
              value={rainLevel}
              onChange={(e) => setRainLevel(Number(e.target.value))}
              className="studio-slider mt-2.5 w-full"
            />
          </div>
        </div>
      </div>

      {/* Multi-Turn Track Refinement (lyria-4 only) */}
      {track.canEdit && (
        <div className="mt-6 border-t border-[#232A38] pt-5">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-medium text-[#F3F5F8]">Refine Arrangement</h3>
            <span className="text-xs text-[#8892A6]">Multi-turn edit on current track</span>
          </div>

          <div className="mt-2.5 flex flex-wrap gap-2">
            {EDIT_SUGGESTIONS.map((suggestion) => (
              <button
                key={suggestion}
                type="button"
                onClick={() => setEditInstruction(suggestion)}
                className="rounded-md border border-[#232A38] bg-[#0B0E14] px-2.5 py-1.5 text-left text-xs text-[#9BA3B4] hover:border-[#3A455A] hover:text-[#F3F5F8] transition-colors"
              >
                {suggestion}
              </button>
            ))}
          </div>

          <form
            className="mt-3 flex flex-col gap-2.5 sm:flex-row"
            onSubmit={(e) => {
              e.preventDefault();
              if (!editInstruction.trim() || isEditing) return;
              const targetFormat = track.mimeType === "audio/wav" ? "master-wav" : "full-mp3";
              void onApplyEdit(editInstruction.trim(), targetFormat);
            }}
          >
            <input
              type="text"
              value={editInstruction}
              onChange={(e) => setEditInstruction(e.target.value)}
              placeholder="e.g. Between 0:20 and 0:40, replace the piano with a warm muted trumpet..."
              className="flex-1 rounded-lg border border-[#232A38] bg-[#0B0E14] px-3.5 py-2 text-sm text-[#F3F5F8] placeholder:text-[#5F687B] focus:border-[#E5984E] focus:outline-none"
            />
            <button
              type="submit"
              disabled={!editInstruction.trim() || isEditing}
              className="inline-flex items-center justify-center gap-2 rounded-lg border border-[#E5984E] bg-[#1D2432] px-4 py-2 text-xs font-semibold text-[#F3F5F8] hover:bg-[#263044] disabled:cursor-not-allowed disabled:opacity-45 transition-colors whitespace-nowrap shrink-0"
            >
              {isEditing ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Wand2 className="h-3.5 w-3.5 text-[#E5984E]" aria-hidden="true" />
              )}
              {isEditing ? "Refining..." : "Apply Edit"}
            </button>
          </form>

          {editError && (
            <div
              role="alert"
              className="mt-3 flex items-start gap-2.5 rounded-lg border border-[#DC2626]/40 bg-[#DC2626]/10 px-3.5 py-2.5 text-xs text-[#FCA5A5]"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#EF4444]" aria-hidden="true" />
              <span>{editError}</span>
            </div>
          )}
        </div>
      )}

      {/* Instruments Summary */}
      {track.instruments.length > 0 && (
        <div className="mt-5 border-t border-[#232A38] pt-4 text-xs text-[#8892A6]">
          <span className="font-medium text-[#CBD2E0]">Instrumentation:</span>{" "}
          {track.instruments.join(" · ")}
        </div>
      )}
    </section>
  );
}
