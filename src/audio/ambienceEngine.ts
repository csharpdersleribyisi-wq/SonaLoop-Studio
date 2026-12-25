import {
  createRainBuffer,
  createVinylBuffer,
  tapeWarmthToCutoffHz,
} from "./wavExporter";

export class StudioAmbienceEngine {
  private ctx: AudioContext | null = null;
  private sourceNode: MediaElementAudioSourceNode | null = null;
  private filterNode: BiquadFilterNode | null = null;
  private musicGainNode: GainNode | null = null;
  private analyserNode: AnalyserNode | null = null;

  private rainGainNode: GainNode | null = null;
  private rainSourceNode: AudioBufferSourceNode | null = null;

  private vinylGainNode: GainNode | null = null;
  private vinylSourceNode: AudioBufferSourceNode | null = null;

  private connectedElement: HTMLAudioElement | null = null;

  public ensureContext(): { ctx: AudioContext; musicInput: AudioNode } {
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AudioCtx();
    }

    if (!this.filterNode || !this.musicGainNode || !this.analyserNode) {
      this.filterNode = this.ctx.createBiquadFilter();
      this.filterNode.type = "lowpass";
      this.filterNode.frequency.value = 18000;
      this.filterNode.Q.value = 0.72;

      this.musicGainNode = this.ctx.createGain();
      this.musicGainNode.gain.value = 0.88;

      this.analyserNode = this.ctx.createAnalyser();
      this.analyserNode.fftSize = 128;
      this.analyserNode.smoothingTimeConstant = 0.82;

      this.filterNode.connect(this.musicGainNode);
      this.musicGainNode.connect(this.analyserNode);
      this.analyserNode.connect(this.ctx.destination);

      this.initAmbientBuffers();
    }

    return { ctx: this.ctx, musicInput: this.filterNode };
  }

  public connectAudioElement(audioEl: HTMLAudioElement) {
    if (this.connectedElement === audioEl && this.ctx) {
      return;
    }

    const { ctx, musicInput } = this.ensureContext();
    if (this.connectedElement !== audioEl) {
      this.sourceNode?.disconnect();
      this.sourceNode = ctx.createMediaElementSource(audioEl);
      this.connectedElement = audioEl;
      this.sourceNode.connect(musicInput);
    }
  }

  private initAmbientBuffers() {
    if (!this.ctx) return;

    if (!this.rainGainNode) {
      const rainFilter = this.ctx.createBiquadFilter();
      rainFilter.type = "bandpass";
      rainFilter.frequency.value = 1120;
      rainFilter.Q.value = 0.52;

      this.rainGainNode = this.ctx.createGain();
      this.rainGainNode.gain.value = 0;

      this.rainSourceNode = this.ctx.createBufferSource();
      this.rainSourceNode.buffer = createRainBuffer(this.ctx, 4);
      this.rainSourceNode.loop = true;
      this.rainSourceNode.connect(rainFilter);
      rainFilter.connect(this.rainGainNode);
      this.rainGainNode.connect(this.ctx.destination);
      this.rainSourceNode.start();
    }

    if (!this.vinylGainNode) {
      const vinylFilter = this.ctx.createBiquadFilter();
      vinylFilter.type = "highpass";
      vinylFilter.frequency.value = 1750;

      this.vinylGainNode = this.ctx.createGain();
      this.vinylGainNode.gain.value = 0;

      this.vinylSourceNode = this.ctx.createBufferSource();
      this.vinylSourceNode.buffer = createVinylBuffer(this.ctx, 5);
      this.vinylSourceNode.loop = true;
      this.vinylSourceNode.connect(vinylFilter);
      vinylFilter.connect(this.vinylGainNode);
      this.vinylGainNode.connect(this.ctx.destination);
      this.vinylSourceNode.start();
    }
  }

  public async resume() {
    const { ctx } = this.ensureContext();
    if (ctx.state === "suspended") {
      await ctx.resume();
    }
  }

  public setMasterVolume(volume: number) {
    if (this.musicGainNode && this.ctx) {
      this.musicGainNode.gain.setTargetAtTime(
        Math.max(0, Math.min(1, volume)),
        this.ctx.currentTime,
        0.03
      );
    }
  }

  public setTapeWarmth(warmthPercent: number) {
    if (this.filterNode && this.ctx) {
      this.filterNode.frequency.setTargetAtTime(
        tapeWarmthToCutoffHz(warmthPercent),
        this.ctx.currentTime,
        0.04
      );
    }
  }

  public setRainLevel(levelPercent: number, isPlaying: boolean) {
    if (this.rainGainNode && this.ctx) {
      const target = isPlaying ? (Math.max(0, Math.min(100, levelPercent)) / 100) * 0.26 : 0;
      this.rainGainNode.gain.setTargetAtTime(target, this.ctx.currentTime, 0.08);
    }
  }

  public setVinylLevel(levelPercent: number, isPlaying: boolean) {
    if (this.vinylGainNode && this.ctx) {
      const target = isPlaying ? (Math.max(0, Math.min(100, levelPercent)) / 100) * 0.24 : 0;
      this.vinylGainNode.gain.setTargetAtTime(target, this.ctx.currentTime, 0.08);
    }
  }

  public getFrequencyData(target: Uint8Array<ArrayBuffer>): boolean {
    if (!this.analyserNode) return false;
    this.analyserNode.getByteFrequencyData(target);
    return true;
  }

  public dispose() {
    try {
      this.rainSourceNode?.stop();
      this.vinylSourceNode?.stop();
      void this.ctx?.close();
    } catch {
      // ignore cleanup errors
    }
    this.ctx = null;
    this.filterNode = null;
    this.musicGainNode = null;
    this.analyserNode = null;
    this.rainGainNode = null;
    this.rainSourceNode = null;
    this.vinylGainNode = null;
    this.vinylSourceNode = null;
    this.connectedElement = null;
  }
}
