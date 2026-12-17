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

  public connectAudioElement(audioEl: HTMLAudioElement) {
    if (this.connectedElement === audioEl && this.ctx) {
      return;
    }

    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AudioCtx();
    }

    if (this.connectedElement !== audioEl) {
      this.sourceNode?.disconnect();
      this.sourceNode = this.ctx.createMediaElementSource(audioEl);
      this.connectedElement = audioEl;

      this.filterNode = this.ctx.createBiquadFilter();
      this.filterNode.type = "lowpass";
      this.filterNode.frequency.value = 18000;
      this.filterNode.Q.value = 0.7;

      this.musicGainNode = this.ctx.createGain();
      this.musicGainNode.gain.value = 0.9;

      this.analyserNode = this.ctx.createAnalyser();
      this.analyserNode.fftSize = 128;
      this.analyserNode.smoothingTimeConstant = 0.82;

      this.sourceNode.connect(this.filterNode);
      this.filterNode.connect(this.musicGainNode);
      this.musicGainNode.connect(this.analyserNode);
      this.analyserNode.connect(this.ctx.destination);

      this.initAmbientBuffers();
    }
  }

  private initAmbientBuffers() {
    if (!this.ctx) return;

    if (!this.rainGainNode) {
      const sampleRate = this.ctx.sampleRate;
      const length = sampleRate * 4;
      const rainBuffer = this.ctx.createBuffer(1, length, sampleRate);
      const rainData = rainBuffer.getChannelData(0);
      let lastOut = 0;
      for (let i = 0; i < length; i++) {
        const white = Math.random() * 2 - 1;
        rainData[i] = (lastOut + 0.03 * white) / 1.03;
        lastOut = rainData[i];
        rainData[i] *= 2.8;
      }

      const rainFilter = this.ctx.createBiquadFilter();
      rainFilter.type = "bandpass";
      rainFilter.frequency.value = 1100;
      rainFilter.Q.value = 0.55;

      this.rainGainNode = this.ctx.createGain();
      this.rainGainNode.gain.value = 0;

      this.rainSourceNode = this.ctx.createBufferSource();
      this.rainSourceNode.buffer = rainBuffer;
      this.rainSourceNode.loop = true;
      this.rainSourceNode.connect(rainFilter);
      rainFilter.connect(this.rainGainNode);
      this.rainGainNode.connect(this.ctx.destination);
      this.rainSourceNode.start();
    }

    if (!this.vinylGainNode) {
      const sampleRate = this.ctx.sampleRate;
      const length = sampleRate * 5;
      const vinylBuffer = this.ctx.createBuffer(1, length, sampleRate);
      const vinylData = vinylBuffer.getChannelData(0);
      for (let i = 0; i < length; i++) {
        const baseNoise = (Math.random() * 2 - 1) * 0.015;
        const pop = Math.random() < 0.0012 ? (Math.random() * 2 - 1) * 0.45 : 0;
        vinylData[i] = baseNoise + pop;
      }

      const vinylFilter = this.ctx.createBiquadFilter();
      vinylFilter.type = "highpass";
      vinylFilter.frequency.value = 1800;

      this.vinylGainNode = this.ctx.createGain();
      this.vinylGainNode.gain.value = 0;

      this.vinylSourceNode = this.ctx.createBufferSource();
      this.vinylSourceNode.buffer = vinylBuffer;
      this.vinylSourceNode.loop = true;
      this.vinylSourceNode.connect(vinylFilter);
      vinylFilter.connect(this.vinylGainNode);
      this.vinylGainNode.connect(this.ctx.destination);
      this.vinylSourceNode.start();
    }
  }

  public async resume() {
    if (this.ctx && this.ctx.state === "suspended") {
      await this.ctx.resume();
    }
  }

  public setMasterVolume(volume: number) {
    if (this.musicGainNode && this.ctx) {
      this.musicGainNode.gain.setTargetAtTime(Math.max(0, Math.min(1, volume)), this.ctx.currentTime, 0.03);
    }
  }

  public setTapeWarmth(warmthPercent: number) {
    if (this.filterNode && this.ctx) {
      // 0% -> 18000Hz (crisp), 100% -> 1700Hz (warm analog tape rolloff)
      const clamped = Math.max(0, Math.min(100, warmthPercent));
      const freq = 18000 - (clamped / 100) * 16300;
      this.filterNode.frequency.setTargetAtTime(freq, this.ctx.currentTime, 0.04);
    }
  }

  public setRainLevel(levelPercent: number, isPlaying: boolean) {
    if (this.rainGainNode && this.ctx) {
      const target = isPlaying ? (Math.max(0, Math.min(100, levelPercent)) / 100) * 0.28 : 0;
      this.rainGainNode.gain.setTargetAtTime(target, this.ctx.currentTime, 0.08);
    }
  }

  public setVinylLevel(levelPercent: number, isPlaying: boolean) {
    if (this.vinylGainNode && this.ctx) {
      const target = isPlaying ? (Math.max(0, Math.min(100, levelPercent)) / 100) * 0.25 : 0;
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
    this.connectedElement = null;
  }
}
