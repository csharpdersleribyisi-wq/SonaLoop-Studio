import "dotenv/config";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import express from "express";
import type { Request, Response } from "express";
import { GoogleGenAI } from "@google/genai";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === "production";

const mediaBetaAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: "v1beta",
  httpOptions: {
    timeout: 300_000,
    headers: { "User-Agent": "aistudio-build" },
  },
});

interface StoredAudioEntry {
  buffer: Buffer;
  mimeType: string;
  createdAt: number;
}

const MAX_AUDIO_ENTRIES = 32;
const audioStore = new Map<string, StoredAudioEntry>();

function storeAudio(buffer: Buffer, mimeType: string): string {
  const id = crypto.randomUUID();
  if (audioStore.size >= MAX_AUDIO_ENTRIES) {
    const oldestKey = audioStore.keys().next().value;
    if (oldestKey) {
      audioStore.delete(oldestKey);
    }
  }
  audioStore.set(id, { buffer, mimeType, createdAt: Date.now() });
  return id;
}

function normalizeAudioMimeType(raw?: string): "audio/wav" | "audio/mpeg" | null {
  if (!raw) return null;
  const lower = raw.toLowerCase().trim();
  if (lower === "audio/mp3" || lower === "audio/mpeg") return "audio/mpeg";
  if (lower === "audio/wav" || lower === "audio/x-wav" || lower === "audio/wave") return "audio/wav";
  return null;
}

function normalizeImageMimeType(raw?: string): "image/jpeg" | "image/png" | "image/webp" | null {
  if (!raw) return null;
  const lower = raw.toLowerCase().trim();
  if (lower === "image/jpeg" || lower === "image/jpg") return "image/jpeg";
  if (lower === "image/png") return "image/png";
  if (lower === "image/webp") return "image/webp";
  return null;
}

function describeSwing(swing: number): string {
  if (swing <= 12) return "straight, quantized pocket";
  if (swing <= 32) return "subtle, relaxed swing";
  if (swing <= 52) return "classic dusty lo-fi swing";
  return "deep, laid-back lazy swing";
}

function describeEnergy(energy: number): string {
  if (energy <= 25) return "sparse, ambient, minimal percussion";
  if (energy <= 50) return "calm, unhurried study groove";
  if (energy <= 75) return "warm, steady rhythmic pulse";
  return "full, rich layered groove with active percussion";
}

function buildComposerPrompt(params: {
  mood: string;
  bpm: number;
  keyRoot: string;
  keyScale: string;
  swing: number;
  energy: number;
  instruments: string[];
  format: "loop-30s" | "full-mp3" | "master-wav";
  customPrompt?: string;
  hasAudioRef: boolean;
}): string {
  const instrumentList =
    params.instruments.length > 0
      ? params.instruments.join(", ")
      : "warm Rhodes electric piano, upright bass, brushed drums";

  const durationDirective =
    params.format === "loop-30s"
      ? "Create a seamless 30-second instrumental study loop that resolves cleanly at the bar boundary for continuous looping."
      : "Create a ~60-second cohesive instrumental soundtrack arrangement with gentle textural evolution and steady groove.";

  const refDirective = params.hasAudioRef
    ? "Preserve the harmonic progression and timing of the provided instrumental audio reference, arranging the requested lo-fi textures and instrumentation around it. "
    : "";

  const notesDirective = params.customPrompt?.trim()
    ? `Creator arrangement notes: ${params.customPrompt.trim()}. `
    : "";

  return (
    `${refDirective}${durationDirective} ` +
    `Mood and atmosphere: ${params.mood}. ` +
    `Key: ${params.keyRoot} ${params.keyScale}. ` +
    `Tempo: strictly around ${params.bpm} BPM with ${describeSwing(params.swing)} (${params.swing}% swing). ` +
    `Arrangement energy: ${describeEnergy(params.energy)}. ` +
    `Primary instrumentation: ${instrumentList}. ` +
    `${notesDirective}` +
    `Purely instrumental, warm analog tape character, royalty-free study and background soundtrack production, zero vocals.`
  );
}

function buildScenePrompt(params: {
  mood: string;
  bpm: number;
  keyRoot: string;
  keyScale: string;
  swing: number;
  energy: number;
  instruments: string[];
  sceneDuration: "loop-30s" | "full-song";
  customPrompt?: string;
  sceneLabel?: string;
}): string {
  const instrumentHint =
    params.instruments.length > 0
      ? `Incorporate ${params.instruments.join(", ")}. `
      : "";
  const sceneContext = params.sceneLabel ? `Scene setting: ${params.sceneLabel}. ` : "";
  const durationDirective =
    params.sceneDuration === "loop-30s"
      ? "Compose a seamless 30-second instrumental lo-fi loop inspired directly by the lighting, weather, and mood of this scene photo."
      : "Compose an evocative instrumental soundtrack (~90 seconds) inspired directly by the atmosphere, lighting, and textures of this scene photo.";
  const notesDirective = params.customPrompt?.trim()
    ? `Additional direction: ${params.customPrompt.trim()}. `
    : "";

  return (
    `${durationDirective} ${sceneContext}` +
    `Target mood: ${params.mood}. Key: ${params.keyRoot} ${params.keyScale}. ` +
    `Target tempo: around ${params.bpm} BPM with ${describeSwing(params.swing)}. ` +
    `Arrangement energy: ${describeEnergy(params.energy)}. ` +
    `${instrumentHint}${notesDirective}` +
    `Purely instrumental, warm tactile acoustic and lo-fi production, no vocals.`
  );
}

function formatApiError(err: unknown): { status: number; message: string; code: string } {
  const rawMessage = err instanceof Error ? err.message : String(err);
  const lower = rawMessage.toLowerCase();

  if (!process.env.GEMINI_API_KEY) {
    return {
      status: 400,
      code: "MISSING_API_KEY",
      message:
        "No Gemini API key is configured on the server. Add a billing-enabled GEMINI_API_KEY in Settings > Secrets.",
    };
  }

  if (lower.includes("api_key_invalid") || lower.includes("permission_denied") || lower.includes("403")) {
    return {
      status: 403,
      code: "AUTH_ERROR",
      message:
        "The Gemini API rejected the request (403 / invalid or unauthorized key). Please check your billing-enabled API key in Settings > Secrets.",
    };
  }

  if (lower.includes("resource_exhausted") || lower.includes("429") || lower.includes("quota")) {
    return {
      status: 429,
      code: "QUOTA_EXHAUSTED",
      message:
        "Lyria music generation requires a paid-tier Gemini API key or your quota is currently exhausted. Select a billing-enabled API key in Settings > Secrets.",
    };
  }

  if (lower.includes("prohibited_content")) {
    return {
      status: 400,
      code: "PROHIBITED_CONTENT",
      message:
        "The audio reference or prompt was declined by safety filters. Note that uploaded audio references must be purely instrumental (no vocals).",
    };
  }

  return {
    status: 500,
    code: "GENERATION_FAILED",
    message: rawMessage || "Music generation failed upstream. Please try again.",
  };
}

function sanitizeFilename(name: string): string {
  return name.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 80) || "sonaloop_track";
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: "30mb" }));

  app.get("/api/health", (_req: Request, res: Response) => {
    res.json({ ok: true });
  });

  app.get("/api/audio/:id", (req: Request, res: Response) => {
    const id = String(req.params.id || "");
    const entry = audioStore.get(id);
    if (!entry) {
      res.status(404).json({ error: "Audio track expired or not found in current server memory." });
      return;
    }

    const { buffer, mimeType } = entry;
    const totalLength = buffer.length;
    const ext = mimeType === "audio/wav" ? "wav" : "mp3";
    const isDownload = req.query.download === "1";
    const baseName = sanitizeFilename(String(req.query.filename || `sonaloop-${id.slice(0, 8)}`));
    const finalName = baseName.endsWith(`.${ext}`) ? baseName : `${baseName}.${ext}`;

    res.setHeader("Content-Type", mimeType);
    res.setHeader("Accept-Ranges", "bytes");
    res.setHeader("Cache-Control", "private, max-age=3600");

    if (isDownload) {
      res.setHeader("Content-Disposition", `attachment; filename="${finalName}"`);
    }

    const rangeHeader = req.headers.range;
    if (rangeHeader && rangeHeader.startsWith("bytes=")) {
      const [startStr, endStr] = rangeHeader.replace("bytes=", "").split("-");
      const start = startStr ? Number.parseInt(startStr, 10) : 0;
      const end = endStr ? Math.min(Number.parseInt(endStr, 10), totalLength - 1) : totalLength - 1;

      if (Number.isNaN(start) || Number.isNaN(end) || start > end || start >= totalLength) {
        res.status(416).setHeader("Content-Range", `bytes */${totalLength}`).end();
        return;
      }

      const chunk = buffer.subarray(start, end + 1);
      res.status(206);
      res.setHeader("Content-Range", `bytes ${start}-${end}/${totalLength}`);
      res.setHeader("Content-Length", String(chunk.length));
      res.end(chunk);
      return;
    }

    res.setHeader("Content-Length", String(totalLength));
    res.end(buffer);
  });

  app.post("/api/music/generate", async (req: Request, res: Response) => {
    try {
      const body = req.body as {
        mode?: "composer" | "scene";
        mood?: string;
        bpm?: number;
        keyRoot?: string;
        keyScale?: string;
        swing?: number;
        energy?: number;
        instruments?: string[];
        format?: "loop-30s" | "full-mp3" | "master-wav";
        sceneDuration?: "loop-30s" | "full-song";
        customPrompt?: string;
        imageData?: string;
        imageMimeType?: string;
        sceneLabel?: string;
        audioRefData?: string;
        audioRefMimeType?: string;
      };

      const mode = body.mode === "scene" ? "scene" : "composer";
      const mood = String(body.mood || "Warm Nostalgia").slice(0, 80);
      const bpm = Math.max(50, Math.min(160, Number(body.bpm || 80)));
      const keyRoot = String(body.keyRoot || "D").slice(0, 4);
      const allowedScales = ["Major", "Minor", "Dorian", "Lydian"];
      const keyScale = allowedScales.includes(String(body.keyScale))
        ? String(body.keyScale)
        : "Minor";
      const swing = Math.max(0, Math.min(70, Number(body.swing ?? 40)));
      const energy = Math.max(0, Math.min(100, Number(body.energy ?? 42)));
      const instruments = Array.isArray(body.instruments)
        ? body.instruments.map((item) => String(item).slice(0, 50)).slice(0, 10)
        : [];
      const format =
        body.format === "master-wav" || body.format === "full-mp3" ? body.format : "loop-30s";
      const sceneDuration = body.sceneDuration === "full-song" ? "full-song" : "loop-30s";

      if (mode === "scene") {
        const cleanMime = normalizeImageMimeType(body.imageMimeType);
        if (!body.imageData || !cleanMime) {
          res.status(400).json({ error: "Please upload or select a valid JPEG, PNG, or WebP scene photo." });
          return;
        }

        const model = sceneDuration === "loop-30s" ? "lyria-3-clip-preview" : "lyria-3.5";
        const promptText = buildScenePrompt({
          mood,
          bpm,
          keyRoot,
          keyScale,
          swing,
          energy,
          instruments,
          sceneDuration,
          customPrompt: body.customPrompt,
          sceneLabel: body.sceneLabel,
        });

        const interaction = await mediaBetaAi.interactions.create({
          model,
          input: [
            { type: "text", text: promptText },
            { type: "image", data: body.imageData, mime_type: cleanMime },
          ],
          store: false,
        });

        const generatedAudio = interaction.output_audio;
        if (!generatedAudio?.data) {
          throw new Error(`No audio output returned (status: ${interaction.status ?? "unknown"})`);
        }

        const mimeType = generatedAudio.mime_type || "audio/mpeg";
        const audioBuffer = Buffer.from(generatedAudio.data, "base64");
        const audioId = storeAudio(audioBuffer, mimeType);
        const titleBase = sanitizeFilename(body.sceneLabel || mood).toLowerCase();

        res.json({
          id: audioId,
          model,
          mimeType,
          audioUrl: `/api/audio/${audioId}`,
          downloadUrl: `/api/audio/${audioId}?download=1&filename=${titleBase}`,
          byteLength: audioBuffer.length,
          notes: interaction.output_text ?? "",
          promptSummary: promptText,
          canEdit: false,
          formatLabel: sceneDuration === "loop-30s" ? "30s Scene Loop · MP3" : "Scene Soundtrack · MP3",
        });
        return;
      }

      // Composer mode
      const hasAudioRef = Boolean(body.audioRefData);
      const effectiveFormat = hasAudioRef && format === "loop-30s" ? "full-mp3" : format;
      const model = effectiveFormat === "loop-30s" ? "lyria-3-clip-preview" : "lyria-4";

      const promptText = buildComposerPrompt({
        mood,
        bpm,
        keyRoot,
        keyScale,
        swing,
        energy,
        instruments,
        format: effectiveFormat,
        customPrompt: body.customPrompt,
        hasAudioRef,
      });

      let interaction;

      if (model === "lyria-3-clip-preview") {
        interaction = await mediaBetaAi.interactions.create({
          model: "lyria-3-clip-preview",
          input: promptText,
          store: false,
        });
      } else if (hasAudioRef && body.audioRefData) {
        const refMime = normalizeAudioMimeType(body.audioRefMimeType);
        if (!refMime) {
          res.status(400).json({ error: "Audio reference must be a valid instrumental MP3 or WAV file." });
          return;
        }
        const refBuffer = Buffer.from(body.audioRefData, "base64");
        const audioRef = await mediaBetaAi.files.upload({
          file: new Blob([new Uint8Array(refBuffer)], { type: refMime }),
          config: { mimeType: refMime },
        });
        if (!audioRef.uri) {
          throw new Error("Audio reference upload failed: missing URI.");
        }
        const uploadedMime =
          audioRef.mimeType === "audio/mpeg" || audioRef.mimeType === "audio/wav"
            ? audioRef.mimeType
            : refMime;

        interaction = await mediaBetaAi.interactions.create({
          model: "lyria-4",
          input: [
            { type: "text", text: promptText },
            { type: "audio", uri: audioRef.uri, mime_type: uploadedMime },
          ],
          ...(effectiveFormat === "master-wav"
            ? { response_format: { type: "audio", mime_type: "audio/wav" } }
            : {}),
        });
      } else {
        interaction = await mediaBetaAi.interactions.create({
          model: "lyria-4",
          input: promptText,
          ...(effectiveFormat === "master-wav"
            ? { response_format: { type: "audio", mime_type: "audio/wav" } }
            : {}),
        });
      }

      const generatedAudio = interaction.output_audio;
      if (!generatedAudio?.data) {
        throw new Error(`No audio output returned (status: ${interaction.status ?? "unknown"})`);
      }

      const mimeType =
        generatedAudio.mime_type || (effectiveFormat === "master-wav" ? "audio/wav" : "audio/mpeg");
      const audioBuffer = Buffer.from(generatedAudio.data, "base64");
      const audioId = storeAudio(audioBuffer, mimeType);
      const titleBase = sanitizeFilename(`${mood}-${bpm}bpm`).toLowerCase();

      res.json({
        id: audioId,
        interactionId: model === "lyria-4" ? interaction.id : undefined,
        model,
        mimeType,
        audioUrl: `/api/audio/${audioId}`,
        downloadUrl: `/api/audio/${audioId}?download=1&filename=${titleBase}`,
        byteLength: audioBuffer.length,
        notes: interaction.output_text ?? "",
        promptSummary: promptText,
        canEdit: model === "lyria-4" && Boolean(interaction.id),
        formatLabel:
          effectiveFormat === "master-wav"
            ? "Studio Master · WAV"
            : effectiveFormat === "full-mp3"
            ? "Full Arrangement · MP3"
            : "30s Seamless Loop · MP3",
      });
    } catch (err) {
      const formatted = formatApiError(err);
      res.status(formatted.status).json({ error: formatted.message, code: formatted.code });
    }
  });

  app.post("/api/music/edit", async (req: Request, res: Response) => {
    try {
      const body = req.body as {
        previousInteractionId?: string;
        instruction?: string;
        format?: "full-mp3" | "master-wav";
        parentTitle?: string;
      };

      const previousInteractionId = String(body.previousInteractionId || "").trim();
      const instruction = String(body.instruction || "").trim();
      if (!previousInteractionId || !instruction) {
        res.status(400).json({ error: "Both previousInteractionId and an edit instruction are required." });
        return;
      }

      const format = body.format === "master-wav" ? "master-wav" : "full-mp3";
      const edited = await mediaBetaAi.interactions.create({
        model: "lyria-4",
        previous_interaction_id: previousInteractionId,
        input: instruction,
        ...(format === "master-wav"
          ? { response_format: { type: "audio", mime_type: "audio/wav" } }
          : {}),
      });

      const generatedAudio = edited.output_audio;
      if (!generatedAudio?.data) {
        throw new Error(`No edited audio returned (status: ${edited.status ?? "unknown"})`);
      }

      const mimeType =
        generatedAudio.mime_type || (format === "master-wav" ? "audio/wav" : "audio/mpeg");
      const audioBuffer = Buffer.from(generatedAudio.data, "base64");
      const audioId = storeAudio(audioBuffer, mimeType);
      const titleBase = sanitizeFilename(`${body.parentTitle || "sonaloop"}-edit`).toLowerCase();

      res.json({
        id: audioId,
        interactionId: edited.id,
        model: "lyria-4",
        mimeType,
        audioUrl: `/api/audio/${audioId}`,
        downloadUrl: `/api/audio/${audioId}?download=1&filename=${titleBase}`,
        byteLength: audioBuffer.length,
        notes: edited.output_text ?? "",
        canEdit: Boolean(edited.id),
        formatLabel: format === "master-wav" ? "Edited Master · WAV" : "Edited Track · MP3",
      });
    } catch (err) {
      const formatted = formatApiError(err);
      res.status(formatted.status).json({ error: formatted.message, code: formatted.code });
    }
  });

  if (!isProduction) {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, "dist");
    app.use(express.static(distDir));
    app.get("*", (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`SonaLoop Studio server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error("Failed to start SonaLoop Studio server:", err);
  process.exit(1);
});
