# SonaLoop Studio

A custom soundtrack and lo-fi study beat studio where creators choose a mood, tempo, and instrumentation—or upload a scene photograph—to generate royalty-free music loops, full arrangements, and uncompressed studio WAV masters.

## Screenshots

### Mood & Tempo Composer
Configure mood, tempo (`60–130 BPM`), up to six instruments, optional instrumental audio references, and output format alongside the live Web Audio playback deck.

![SonaLoop Studio Mood and Tempo Composer](docs/screenshots/studio-composer.png)

### Scene Photo Scoring Lab
Upload a room, study desk, or landscape photograph—or start from one of the studio scene presets—to compose a 30-second loop or full atmospheric soundtrack matched to the scene.

![SonaLoop Studio Scene Photo Scoring](docs/screenshots/scene-photo-lab.png)

### Session Loops, Recipes & Export Guide
Compare generated audio renders from the current session, search and reload saved prompt recipes, and export royalty-free MP3 or WAV files.

![SonaLoop Studio Session Loops and Licensing Guide](docs/screenshots/session-loops-and-guide.png)

## Features

- **Mood, Tempo & Instrumentation Composer**: Pick from curated moods (*Rainy Midnight*, *Warm Nostalgia*, *Deep Focus*, *Sunlit Morning*, *Melancholy Dusk*, *Analog Drift*), dial in BPM (`60–130`), and combine up to six acoustic and lo-fi instruments.
- **Scene Photo Scoring**: Upload JPEG, PNG, or WebP photos (or load the built-in *Rainy Dusk Window*, *Midnight Oak Library*, and *Morning Greenhouse* presets) to generate 30-second scene loops or full atmospheric soundtracks.
- **Instrumental Sketch Input**: Attach an instrumental MP3 or WAV chord sketch so the arrangement builds drums, bass, and textures around your harmony.
- **Live Web Audio Playback & Texture Deck**:
  - Real-time canvas frequency spectrum visualizer and scrubbable timeline
  - Seamless loop toggle, master volume, and binary Range-enabled audio streaming
  - Real-time Web Audio **Tape Warmth** low-pass shaping, **Vinyl Crackle**, and **Window Rain** texture layering
- **Multi-Turn Track Refinement**: Iteratively edit full-length arrangements (e.g., softening drums, swapping lead instruments, or extending duration) via follow-up instructions.
- **Session History & Recipe Persistence**: Switch between generated tracks in the current session and automatically persist prompt recipes in `localStorage`.

## Music Generation Architecture

All `@google/genai` SDK calls run server-side in `server.ts` using a `v1beta` `GoogleGenAI` client:

- **`lyria-3-clip-preview`**: 30-second seamless study loops and 30-second scene photo loops (`MP3`).
- **`lyria-4`**: Full-length arrangements, uncompressed `WAV` studio masters, instrumental audio reference arrangements, and multi-turn edits via `previous_interaction_id`.
- **`lyria-3.5`**: Full-length atmospheric soundtracks generated from uploaded scene photos.

Generated audio buffers are stored in bounded server memory and streamed via `/api/audio/:id` with HTTP byte-range support (`206 Partial Content`) for smooth seeking, looping, and direct MP3/WAV downloads.

## Project Structure

```text
├── server.ts                       # Express server, Lyria API routes, audio Range streaming, Vite dev middleware
├── src/
│   ├── App.tsx                     # Main studio state and workspace layout
│   ├── audio/
│   │   └── ambienceEngine.ts       # Web Audio API low-pass tape filter, analyzer, vinyl & rain synthesis
│   ├── components/
│   │   ├── ComposerPanel.tsx       # Mood/tempo/instrument controls, audio sketch & scene photo upload
│   │   ├── PlayerDeck.tsx          # Spectrum canvas, transport, texture rack, multi-turn editor
│   │   ├── SessionLoopsList.tsx    # Session A/B track switcher and saved recipe browser
│   │   └── TopBar.tsx              # Studio navigation header
│   ├── data/
│   │   └── presets.ts              # Curated moods, tempos, instruments, edit prompts, and scene presets
│   ├── types/
│   │   └── studio.ts               # Shared TypeScript interfaces
│   └── assets/images/              # Generated studio scene preset imagery
└── docs/screenshots/               # README screenshots
```

## Getting Started

### Prerequisites

- Node.js 22+
- A billing-enabled Gemini API key (`GEMINI_API_KEY`) with access to Lyria models

### Environment Setup

Copy `.env.example` to `.env` (or configure secrets in your hosting environment) and set:

```bash
GEMINI_API_KEY="your_billing_enabled_gemini_api_key"
```

### Install & Run

```bash
npm install
npm run dev
```

The app runs on `http://localhost:3000`.

### Build & Production Start

```bash
npm run build
npm run lint
npm start
```
