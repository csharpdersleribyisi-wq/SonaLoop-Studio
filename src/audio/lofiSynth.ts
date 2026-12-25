import type { MusicalParams, MusicalScale } from "../types/studio";
import {
  attachAmbientBeds,
  encodeAudioBufferToWav,
  tapeWarmthToCutoffHz,
  type TextureBakeOptions,
} from "./wavExporter";

const ROOT_TO_MIDI: Record<string, number> = {
  C: 60,
  Db: 61,
  D: 62,
  Eb: 63,
  E: 64,
  F: 65,
  Gb: 66,
  G: 67,
  Ab: 68,
  A: 69,
  Bb: 70,
  B: 71,
};

const SCALE_INTERVALS: Record<MusicalScale, number[]> = {
  Major: [0, 2, 4, 5, 7, 9, 11],
  Minor: [0, 2, 3, 5, 7, 8, 10],
  Dorian: [0, 2, 3, 5, 7, 9, 10],
  Lydian: [0, 2, 4, 6, 7, 9, 11],
};

// Warm 4-bar chord degree progressions per scale (1-indexed degrees)
const CHORD_PROGRESSIONS: Record<MusicalScale, number[][]> = {
  Major: [
    [1, 6, 4, 5],
    [4, 3, 2, 1],
  ],
  Minor: [
    [1, 6, 4, 5],
    [1, 7, 6, 4],
  ],
  Dorian: [
    [1, 4, 1, 7],
    [1, 2, 4, 1],
  ],
  Lydian: [
    [1, 2, 5, 1],
    [1, 7, 2, 1],
  ],
};

function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

function getScaleMidi(rootMidi: number, scale: MusicalScale, degreeZeroBased: number): number {
  const intervals = SCALE_INTERVALS[scale];
  const octaveOffset = Math.floor(degreeZeroBased / intervals.length);
  const idx = ((degreeZeroBased % intervals.length) + intervals.length) % intervals.length;
  return rootMidi + octaveOffset * 12 + intervals[idx];
}

function getChordVoicing(
  rootMidi: number,
  scale: MusicalScale,
  chordDegree1Based: number
): { bassMidi: number; chordMidis: number[]; melodyPool: number[] } {
  const d = chordDegree1Based - 1;
  // Drop voicing: mellow 7th/9th jazz lo-fi chord spread
  const root = getScaleMidi(rootMidi - 12, scale, d);
  const third = getScaleMidi(rootMidi, scale, d + 2);
  const fifth = getScaleMidi(rootMidi, scale, d + 4);
  const seventh = getScaleMidi(rootMidi, scale, d + 6);
  const ninth = getScaleMidi(rootMidi, scale, d + 8);
  const bassMidi = root - 12;

  return {
    bassMidi: bassMidi < 36 ? bassMidi + 12 : bassMidi,
    chordMidis: [third - 12, fifth - 12, seventh, ninth],
    melodyPool: [third + 12, fifth + 12, seventh + 12, ninth + 12, root + 24],
  };
}

function seededRand(seed: number): () => number {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

function createNoiseBuffer(ctx: BaseAudioContext, seconds = 0.6): AudioBuffer {
  const len = Math.max(1, Math.floor(ctx.sampleRate * seconds));
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) {
    data[i] = Math.random() * 2 - 1;
  }
  return buf;
}

function hashMood(mood: string): number {
  let h = 17;
  for (let i = 0; i < mood.length; i++) {
    h = (h * 31 + mood.charCodeAt(i)) % 10000;
  }
  return h;
}

function hasInst(list: string[], needle: string): boolean {
  return list.some((i) => i.toLowerCase().includes(needle.toLowerCase()));
}

function scheduleRhodesChord(
  ctx: BaseAudioContext,
  dest: AudioNode,
  midis: number[],
  time: number,
  duration: number,
  velocity: number,
  felt: boolean
) {
  midis.forEach((midi, idx) => {
    const start = time + idx * 0.018;
    const freq = midiToFreq(midi);
    const osc = ctx.createOscillator();
    osc.type = felt ? "triangle" : "sine";
    // Subtle analog wow/detune for lo-fi warmth
    osc.detune.value = (idx % 2 === 0 ? -1 : 1) * (felt ? 4 : 6);
    osc.frequency.setValueAtTime(freq, start);

    const tineOsc = ctx.createOscillator();
    tineOsc.type = "sine";
    tineOsc.frequency.setValueAtTime(freq * 2, start);

    const tineGain = ctx.createGain();
    tineGain.gain.setValueAtTime(0, start);
    tineGain.gain.linearRampToValueAtTime(velocity * (felt ? 0.03 : 0.055), start + 0.008);
    tineGain.gain.exponentialRampToValueAtTime(0.0001, start + (felt ? 0.25 : 0.55));

    const env = ctx.createGain();
    const noteGain = velocity * (felt ? 0.14 : 0.12);
    env.gain.setValueAtTime(0, start);
    env.gain.linearRampToValueAtTime(noteGain, start + (felt ? 0.04 : 0.025));
    env.gain.exponentialRampToValueAtTime(Math.max(0.0005, noteGain * 0.42), start + duration * 0.65);
    env.gain.exponentialRampToValueAtTime(0.0001, start + duration);

    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = felt ? 980 : 1850;

    osc.connect(filter);
    tineOsc.connect(tineGain);
    tineGain.connect(filter);
    filter.connect(env);
    env.connect(dest);

    osc.start(start);
    tineOsc.start(start);
    osc.stop(start + duration + 0.05);
    tineOsc.stop(start + duration + 0.05);
  });
}

function scheduleSynthPadChord(
  ctx: BaseAudioContext,
  dest: AudioNode,
  midis: number[],
  time: number,
  duration: number,
  velocity: number,
  celloMode: boolean
) {
  midis.slice(0, 3).forEach((midi, idx) => {
    const osc = ctx.createOscillator();
    osc.type = celloMode ? "sawtooth" : "triangle";
    osc.frequency.setValueAtTime(midiToFreq(midi - (celloMode ? 12 : 0)), time);
    osc.detune.value = (idx - 1) * (celloMode ? 5 : 8);

    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.setValueAtTime(celloMode ? 620 : 900, time);
    filter.Q.value = 1.1;

    const env = ctx.createGain();
    const peak = velocity * (celloMode ? 0.055 : 0.075);
    env.gain.setValueAtTime(0, time);
    env.gain.linearRampToValueAtTime(peak, time + Math.min(0.65, duration * 0.35));
    env.gain.setValueAtTime(peak * 0.85, time + duration * 0.72);
    env.gain.exponentialRampToValueAtTime(0.0001, time + duration + 0.15);

    osc.connect(filter);
    filter.connect(env);
    env.connect(dest);

    osc.start(time);
    osc.stop(time + duration + 0.25);
  });
}

function schedulePluckNote(
  ctx: BaseAudioContext,
  dest: AudioNode,
  midi: number,
  time: number,
  duration: number,
  velocity: number,
  kind: "guitar" | "kalimba" | "trumpet"
) {
  const freq = midiToFreq(midi);
  const osc = ctx.createOscillator();
  const filter = ctx.createBiquadFilter();
  const env = ctx.createGain();

  if (kind === "guitar") {
    osc.type = "triangle";
    filter.type = "lowpass";
    filter.frequency.setValueAtTime(1900, time);
    filter.frequency.exponentialRampToValueAtTime(520, time + duration);
    env.gain.setValueAtTime(0, time);
    env.gain.linearRampToValueAtTime(velocity * 0.2, time + 0.01);
    env.gain.exponentialRampToValueAtTime(0.0001, time + duration);
  } else if (kind === "kalimba") {
    osc.type = "sine";
    filter.type = "lowpass";
    filter.frequency.value = 3200;
    env.gain.setValueAtTime(0, time);
    env.gain.linearRampToValueAtTime(velocity * 0.16, time + 0.006);
    env.gain.exponentialRampToValueAtTime(0.0001, time + Math.min(duration, 0.9));
  } else {
    // Muted jazz trumpet
    osc.type = "sawtooth";
    filter.type = "bandpass";
    filter.frequency.setValueAtTime(1150, time);
    filter.Q.value = 2.0;
    env.gain.setValueAtTime(0, time);
    env.gain.linearRampToValueAtTime(velocity * 0.095, time + 0.09);
    env.gain.setValueAtTime(velocity * 0.08, time + duration * 0.72);
    env.gain.exponentialRampToValueAtTime(0.0001, time + duration);
  }

  osc.frequency.setValueAtTime(freq, time);
  osc.connect(filter);
  filter.connect(env);
  env.connect(dest);
  osc.start(time);
  osc.stop(time + duration + 0.1);
}

function scheduleBass(
  ctx: BaseAudioContext,
  dest: AudioNode,
  midi: number,
  time: number,
  duration: number,
  velocity: number
) {
  const osc = ctx.createOscillator();
  osc.type = "triangle";
  osc.frequency.setValueAtTime(midiToFreq(midi), time);

  const filter = ctx.createBiquadFilter();
  filter.type = "lowpass";
  filter.frequency.value = 280;

  const env = ctx.createGain();
  const peak = velocity * 0.34;
  env.gain.setValueAtTime(0, time);
  env.gain.linearRampToValueAtTime(peak, time + 0.025);
  env.gain.exponentialRampToValueAtTime(Math.max(0.001, peak * 0.55), time + duration * 0.5);
  env.gain.exponentialRampToValueAtTime(0.0001, time + duration);

  osc.connect(filter);
  filter.connect(env);
  env.connect(dest);

  osc.start(time);
  osc.stop(time + duration + 0.08);
}

function scheduleKick(
  ctx: BaseAudioContext,
  dest: AudioNode,
  time: number,
  velocity: number,
  boomBap: boolean
) {
  const osc = ctx.createOscillator();
  osc.type = "sine";
  osc.frequency.setValueAtTime(boomBap ? 132 : 108, time);
  osc.frequency.exponentialRampToValueAtTime(42, time + (boomBap ? 0.13 : 0.095));

  const env = ctx.createGain();
  const peak = velocity * (boomBap ? 0.56 : 0.38);
  env.gain.setValueAtTime(peak, time);
  env.gain.exponentialRampToValueAtTime(0.0001, time + (boomBap ? 0.32 : 0.24));

  osc.connect(env);
  env.connect(dest);
  osc.start(time);
  osc.stop(time + 0.36);
}

function scheduleSnare(
  ctx: BaseAudioContext,
  dest: AudioNode,
  noiseBuffer: AudioBuffer,
  time: number,
  velocity: number,
  brushed: boolean
) {
  const src = ctx.createBufferSource();
  src.buffer = noiseBuffer;

  const filter = ctx.createBiquadFilter();
  filter.type = brushed ? "bandpass" : "highpass";
  filter.frequency.value = brushed ? 2200 : 1150;
  filter.Q.value = brushed ? 0.9 : 0.7;

  const env = ctx.createGain();
  const peak = velocity * (brushed ? 0.16 : 0.24);
  env.gain.setValueAtTime(peak, time);
  env.gain.exponentialRampToValueAtTime(0.0001, time + (brushed ? 0.21 : 0.16));

  src.connect(filter);
  filter.connect(env);
  env.connect(dest);
  src.start(time);
  src.stop(time + 0.25);

  if (!brushed) {
    const body = ctx.createOscillator();
    body.type = "triangle";
    body.frequency.setValueAtTime(195, time);
    body.frequency.exponentialRampToValueAtTime(125, time + 0.06);
    const bodyEnv = ctx.createGain();
    bodyEnv.gain.setValueAtTime(velocity * 0.14, time);
    bodyEnv.gain.exponentialRampToValueAtTime(0.0001, time + 0.09);
    body.connect(bodyEnv);
    bodyEnv.connect(dest);
    body.start(time);
    body.stop(time + 0.11);
  }
}

function scheduleHat(
  ctx: BaseAudioContext,
  dest: AudioNode,
  noiseBuffer: AudioBuffer,
  time: number,
  velocity: number,
  brushed: boolean
) {
  const src = ctx.createBufferSource();
  src.buffer = noiseBuffer;

  const filter = ctx.createBiquadFilter();
  filter.type = "highpass";
  filter.frequency.value = brushed ? 5400 : 6800;

  const env = ctx.createGain();
  const peak = velocity * (brushed ? 0.065 : 0.085);
  env.gain.setValueAtTime(peak, time);
  env.gain.exponentialRampToValueAtTime(0.0001, time + (brushed ? 0.09 : 0.048));

  src.connect(filter);
  filter.connect(env);
  env.connect(dest);
  src.start(time);
  src.stop(time + 0.11);
}

function scheduleStep(
  ctx: BaseAudioContext,
  dest: AudioNode,
  noiseBuffer: AudioBuffer,
  params: MusicalParams,
  stepIndex: number,
  time: number,
  barDuration: number,
  eighthDuration: number
) {
  const bar = Math.floor(stepIndex / 8) % 4;
  const stepInBar = stepIndex % 8; // 0..7 eighth-note grid
  const rootMidi = ROOT_TO_MIDI[params.keyRoot] ?? 62;
  const progList = CHORD_PROGRESSIONS[params.keyScale] ?? CHORD_PROGRESSIONS.Minor;
  const prog = progList[hashMood(params.mood) % progList.length];
  const degree = prog[bar];
  const voicing = getChordVoicing(rootMidi, params.keyScale, degree);
  const energy = Math.max(0, Math.min(100, params.energy)) / 100;
  const rand = seededRand(hashMood(params.mood) * 97 + bar * 31 + stepInBar * 13);

  const insts = params.instruments;
  const useRhodes = hasInst(insts, "rhodes") || insts.length === 0;
  const useFelt = hasInst(insts, "felt");
  const useGuitar = hasInst(insts, "guitar");
  const useTrumpet = hasInst(insts, "trumpet");
  const useBrushed = hasInst(insts, "brushed");
  const useBoomBap = hasInst(insts, "boom-bap") || hasInst(insts, "kit");
  const useBass = hasInst(insts, "bass") || insts.length === 0;
  const useSynth = hasInst(insts, "synth");
  const useCello = hasInst(insts, "cello");
  const useKalimba = hasInst(insts, "kalimba");

  // Harmonic bed on downbeat (and gentle comping on higher energy)
  if (stepInBar === 0) {
    if (useRhodes) {
      scheduleRhodesChord(ctx, dest, voicing.chordMidis, time, barDuration * 0.96, 0.72 + energy * 0.25, false);
    }
    if (useFelt) {
      scheduleRhodesChord(ctx, dest, voicing.chordMidis, time, barDuration * 0.92, 0.68 + energy * 0.22, true);
    }
    if (useSynth) {
      scheduleSynthPadChord(ctx, dest, voicing.chordMidis, time, barDuration * 1.02, 0.6 + energy * 0.3, false);
    }
    if (useCello) {
      scheduleSynthPadChord(ctx, dest, voicing.chordMidis, time, barDuration * 1.02, 0.62 + energy * 0.28, true);
    }
  } else if (stepInBar === 5 && energy > 0.45 && (useRhodes || useFelt)) {
    scheduleRhodesChord(
      ctx,
      dest,
      voicing.chordMidis.slice(1),
      time,
      eighthDuration * 2.5,
      0.34 + energy * 0.22,
      useFelt && !useRhodes
    );
  }

  // Bassline
  if (useBass) {
    if (stepInBar === 0) {
      scheduleBass(ctx, dest, voicing.bassMidi, time, eighthDuration * 3.4, 0.72 + energy * 0.25);
    } else if (stepInBar === 4 && energy > 0.2) {
      scheduleBass(ctx, dest, voicing.bassMidi + (bar % 2 === 1 ? 7 : 0), time, eighthDuration * 2.4, 0.56 + energy * 0.25);
    } else if (stepInBar === 6 && energy > 0.58) {
      scheduleBass(ctx, dest, voicing.bassMidi + 5, time, eighthDuration * 1.5, 0.48 + energy * 0.2);
    }
  }

  // Melodic plucks / leads (Guitar, Kalimba, Trumpet)
  if (useGuitar && (stepInBar === 0 || stepInBar === 2 || stepInBar === 4 || (energy > 0.5 && stepInBar === 6))) {
    const pick = voicing.chordMidis[(stepInBar + bar) % voicing.chordMidis.length] + 12;
    schedulePluckNote(ctx, dest, pick, time, eighthDuration * 2.2, 0.55 + energy * 0.25, "guitar");
  }
  if (useKalimba && (stepInBar === 1 || stepInBar === 3 || (energy > 0.4 && stepInBar === 6))) {
    if (rand() < 0.75 || energy > 0.5) {
      const note = voicing.melodyPool[(stepInBar + bar * 2) % voicing.melodyPool.length];
      schedulePluckNote(ctx, dest, note, time, eighthDuration * 1.8, 0.52 + energy * 0.24, "kalimba");
    }
  }
  if (useTrumpet && bar % 2 === 0 && stepInBar === 2 && energy > 0.25) {
    const note = voicing.melodyPool[(bar + 1) % voicing.melodyPool.length] - 12;
    schedulePluckNote(ctx, dest, note, time, eighthDuration * 3.2, 0.55 + energy * 0.25, "trumpet");
  }

  // Drums (Brushed Jazz or Dusty Boom-Bap)
  if (useBrushed || useBoomBap) {
    const boomBap = useBoomBap;
    const brushed = useBrushed && !useBoomBap;

    if (stepInBar === 0 || (energy > 0.55 && stepInBar === 5) || (boomBap && bar % 2 === 1 && stepInBar === 3 && energy > 0.35)) {
      scheduleKick(ctx, dest, time, 0.65 + energy * 0.35, boomBap);
    }

    if (stepInBar === 2 || stepInBar === 6) {
      scheduleSnare(ctx, dest, noiseBuffer, time, 0.62 + energy * 0.35, brushed);
    }

    // Hats scale with energy
    const playHat =
      energy > 0.45
        ? true
        : energy > 0.2
        ? stepInBar % 2 === 0 || stepInBar === 7
        : stepInBar % 4 === 0;
    if (playHat) {
      const accent = stepInBar % 2 === 0 ? 0.72 : 0.44;
      scheduleHat(ctx, dest, noiseBuffer, time, accent * (0.55 + energy * 0.45), brushed);
    }
  }
}

export class LofiPreviewScheduler {
  private timerId: number | null = null;
  private isRunning = false;
  private nextNoteTime = 0;
  private stepIndex = 0;
  private params: MusicalParams;
  private noiseBuffer: AudioBuffer | null = null;
  private ctx: AudioContext | null = null;
  private dest: AudioNode | null = null;
  private onStepCallback?: (barProgress: number) => void;

  constructor(initialParams: MusicalParams, onStep?: (barProgress: number) => void) {
    this.params = initialParams;
    this.onStepCallback = onStep;
  }

  public updateParams(next: MusicalParams) {
    this.params = next;
  }

  public start(ctx: AudioContext, destination: AudioNode) {
    if (this.isRunning) return;
    this.ctx = ctx;
    this.dest = destination;
    if (!this.noiseBuffer || this.noiseBuffer.sampleRate !== ctx.sampleRate) {
      this.noiseBuffer = createNoiseBuffer(ctx, 0.5);
    }
    this.isRunning = true;
    this.stepIndex = 0;
    this.nextNoteTime = ctx.currentTime + 0.06;

    this.timerId = window.setInterval(() => this.schedulerTick(), 30);
  }

  public stop() {
    this.isRunning = false;
    if (this.timerId !== null) {
      clearInterval(this.timerId);
      this.timerId = null;
    }
  }

  public get active(): boolean {
    return this.isRunning;
  }

  private schedulerTick() {
    if (!this.isRunning || !this.ctx || !this.dest || !this.noiseBuffer) return;

    const lookaheadSeconds = 0.14;
    while (this.nextNoteTime < this.ctx.currentTime + lookaheadSeconds) {
      const bpm = Math.max(55, Math.min(140, this.params.bpm || 78));
      const eighthDuration = 60 / bpm / 2;
      const barDuration = eighthDuration * 8;
      // Swing delays odd eighth notes slightly (0% straight -> 70% deep laid-back swing)
      const swingRatio = Math.max(0, Math.min(70, this.params.swing)) / 100;
      const isOffbeat = this.stepIndex % 2 === 1;
      const swingOffset = isOffbeat ? swingRatio * 0.42 * eighthDuration : 0;

      scheduleStep(
        this.ctx,
        this.dest,
        this.noiseBuffer,
        this.params,
        this.stepIndex,
        this.nextNoteTime + swingOffset,
        barDuration,
        eighthDuration
      );

      this.onStepCallback?.((this.stepIndex % 32) / 32);
      this.nextNoteTime += eighthDuration;
      this.stepIndex = (this.stepIndex + 1) % 32;
    }
  }
}

export async function renderLofiLoopToWav(
  params: MusicalParams,
  bars: 4 | 8 = 8,
  textures?: TextureBakeOptions
): Promise<{ blob: Blob; durationSeconds: number }> {
  const sampleRate = 44100;
  const bpm = Math.max(55, Math.min(140, params.bpm || 78));
  const eighthDuration = 60 / bpm / 2;
  const barDuration = eighthDuration * 8;
  const totalDuration = barDuration * bars;
  const tailSeconds = 0.25; // Small tail folded back or clean resolve
  const totalFrames = Math.ceil((totalDuration + tailSeconds) * sampleRate);

  const offline = new OfflineAudioContext(2, totalFrames, sampleRate);
  const musicBus = offline.createGain();
  musicBus.gain.value = 0.92;

  const filter = offline.createBiquadFilter();
  filter.type = "lowpass";
  filter.frequency.value = textures ? tapeWarmthToCutoffHz(textures.tapeWarmth) : 16500;
  filter.Q.value = 0.7;

  musicBus.connect(filter);
  filter.connect(offline.destination);

  const noiseBuffer = createNoiseBuffer(offline, 0.5);
  const swingRatio = Math.max(0, Math.min(70, params.swing)) / 100;
  const totalSteps = bars * 8;

  for (let step = 0; step < totalSteps; step++) {
    const isOffbeat = step % 2 === 1;
    const swingOffset = isOffbeat ? swingRatio * 0.42 * eighthDuration : 0;
    const time = step * eighthDuration + swingOffset;
    scheduleStep(offline, musicBus, noiseBuffer, params, step, time, barDuration, eighthDuration);
  }

  if (textures) {
    attachAmbientBeds(offline, offline.destination, textures.rainLevel, textures.vinylLevel, totalDuration + tailSeconds);
  }

  const rendered = await offline.startRendering();

  // Trim exactly to bar loop boundary with tiny 12ms fade out to eliminate clicks on loop wrap
  const loopFrames = Math.floor(totalDuration * sampleRate);
  const trimmed = offline.createBuffer(2, loopFrames, sampleRate);
  const fadeSamples = Math.min(Math.floor(sampleRate * 0.015), Math.floor(loopFrames / 10));

  for (let ch = 0; ch < 2; ch++) {
    const src = rendered.getChannelData(ch);
    const dst = trimmed.getChannelData(ch);
    for (let i = 0; i < loopFrames; i++) {
      let s = src[i];
      if (i > loopFrames - fadeSamples) {
        s *= (loopFrames - i) / fadeSamples;
      } else if (i < Math.floor(sampleRate * 0.005)) {
        s *= i / Math.floor(sampleRate * 0.005);
      }
      dst[i] = s;
    }
  }

  return {
    blob: encodeAudioBufferToWav(trimmed),
    durationSeconds: totalDuration,
  };
}
