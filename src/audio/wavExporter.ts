export interface TextureBakeOptions {
  tapeWarmth: number; // 0-100
  vinylLevel: number; // 0-100
  rainLevel: number; // 0-100
  masterVolume: number; // 0-100
}

export function tapeWarmthToCutoffHz(warmthPercent: number): number {
  const clamped = Math.max(0, Math.min(100, warmthPercent));
  // Smooth exponential curve: 0% -> 18500Hz (crisp), 100% -> 1650Hz (warm analog tape roll-off)
  const minHz = 1650;
  const maxHz = 18500;
  return maxHz * Math.pow(minHz / maxHz, clamped / 100);
}

export function createRainBuffer(ctx: BaseAudioContext, durationSeconds = 4): AudioBuffer {
  const sampleRate = ctx.sampleRate;
  const length = Math.max(1, Math.floor(sampleRate * durationSeconds));
  const buffer = ctx.createBuffer(2, length, sampleRate);

  for (let ch = 0; ch < 2; ch++) {
    const data = buffer.getChannelData(ch);
    let lastOut = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      lastOut = (lastOut + 0.03 * white) / 1.03;
      data[i] = lastOut * 2.75;
    }
    // Crossfade tail into head so looping has zero seam click
    const fadeSamples = Math.min(Math.floor(sampleRate * 0.08), Math.floor(length / 4));
    for (let i = 0; i < fadeSamples; i++) {
      const t = i / fadeSamples;
      const tailIdx = length - fadeSamples + i;
      data[i] = data[i] * t + data[tailIdx] * (1 - t);
    }
  }
  return buffer;
}

export function createVinylBuffer(ctx: BaseAudioContext, durationSeconds = 5): AudioBuffer {
  const sampleRate = ctx.sampleRate;
  const length = Math.max(1, Math.floor(sampleRate * durationSeconds));
  const buffer = ctx.createBuffer(2, length, sampleRate);

  for (let ch = 0; ch < 2; ch++) {
    const data = buffer.getChannelData(ch);
    let dust = 0;
    for (let i = 0; i < length; i++) {
      const hiss = (Math.random() * 2 - 1) * 0.014;
      dust = dust * 0.92 + hiss * 0.08;
      const pop = Math.random() < 0.0009 ? (Math.random() * 2 - 1) * 0.42 : 0;
      const crackle = Math.random() < 0.004 ? (Math.random() * 2 - 1) * 0.14 : 0;
      data[i] = hiss * 0.65 + dust * 2.0 + pop + crackle;
    }
  }
  return buffer;
}

export function attachAmbientBeds(
  ctx: BaseAudioContext,
  destination: AudioNode,
  rainPercent: number,
  vinylPercent: number,
  durationSeconds?: number
): { rainGain: GainNode; vinylGain: GainNode; stop: () => void } {
  const rainFilter = ctx.createBiquadFilter();
  rainFilter.type = "bandpass";
  rainFilter.frequency.value = 1120;
  rainFilter.Q.value = 0.52;

  const rainGain = ctx.createGain();
  rainGain.gain.value = (Math.max(0, Math.min(100, rainPercent)) / 100) * 0.26;

  const rainSrc = ctx.createBufferSource();
  rainSrc.buffer = createRainBuffer(ctx, 4);
  rainSrc.loop = true;
  rainSrc.connect(rainFilter);
  rainFilter.connect(rainGain);
  rainGain.connect(destination);
  rainSrc.start(0);

  const vinylFilter = ctx.createBiquadFilter();
  vinylFilter.type = "highpass";
  vinylFilter.frequency.value = 1750;

  const vinylGain = ctx.createGain();
  vinylGain.gain.value = (Math.max(0, Math.min(100, vinylPercent)) / 100) * 0.24;

  const vinylSrc = ctx.createBufferSource();
  vinylSrc.buffer = createVinylBuffer(ctx, 5);
  vinylSrc.loop = true;
  vinylSrc.connect(vinylFilter);
  vinylFilter.connect(vinylGain);
  vinylGain.connect(destination);
  vinylSrc.start(0);

  if (durationSeconds && durationSeconds > 0) {
    rainSrc.stop(durationSeconds);
    vinylSrc.stop(durationSeconds);
  }

  return {
    rainGain,
    vinylGain,
    stop: () => {
      try {
        rainSrc.stop();
        vinylSrc.stop();
      } catch {
        // already stopped
      }
    },
  };
}

export function encodeAudioBufferToWav(buffer: AudioBuffer): Blob {
  const numChannels = Math.min(2, buffer.numberOfChannels);
  const sampleRate = buffer.sampleRate;
  const numFrames = buffer.length;
  const bytesPerSample = 2; // 16-bit PCM
  const blockAlign = numChannels * bytesPerSample;
  const dataSize = numFrames * blockAlign;
  const headerSize = 44;

  const arrayBuffer = new ArrayBuffer(headerSize + dataSize);
  const view = new DataView(arrayBuffer);

  const writeString = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeString(0, "RIFF");
  view.setUint32(4, 36 + dataSize, true);
  writeString(8, "WAVE");
  writeString(12, "fmt ");
  view.setUint32(16, 16, true); // PCM chunk length
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * blockAlign, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, 16, true); // bits per sample
  writeString(36, "data");
  view.setUint32(40, dataSize, true);

  const channels: Float32Array[] = [];
  for (let ch = 0; ch < numChannels; ch++) {
    channels.push(buffer.getChannelData(ch));
  }

  let offset = 44;
  for (let i = 0; i < numFrames; i++) {
    for (let ch = 0; ch < numChannels; ch++) {
      // Gentle tanh soft limiting prevents clipping when textures stack
      const raw = channels[ch][i];
      const limited = Math.tanh(raw * 0.98);
      const clamped = Math.max(-1, Math.min(1, limited));
      view.setInt16(offset, clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff, true);
      offset += 2;
    }
  }

  return new Blob([arrayBuffer], { type: "audio/wav" });
}

export async function exportBlobWithTexturesToWav(
  sourceBlob: Blob,
  textures: TextureBakeOptions
): Promise<Blob> {
  const arrayBuffer = await sourceBlob.arrayBuffer();
  const tempCtx = new AudioContext();
  let decoded: AudioBuffer;
  try {
    decoded = await tempCtx.decodeAudioData(arrayBuffer.slice(0));
  } finally {
    void tempCtx.close();
  }

  const sampleRate = decoded.sampleRate || 44100;
  const offline = new OfflineAudioContext(
    Math.min(2, decoded.numberOfChannels || 2),
    decoded.length,
    sampleRate
  );

  const src = offline.createBufferSource();
  src.buffer = decoded;

  const filter = offline.createBiquadFilter();
  filter.type = "lowpass";
  filter.frequency.value = tapeWarmthToCutoffHz(textures.tapeWarmth);
  filter.Q.value = 0.72;

  const musicGain = offline.createGain();
  musicGain.gain.value = Math.max(0.05, Math.min(1, textures.masterVolume / 100));

  src.connect(filter);
  filter.connect(musicGain);
  musicGain.connect(offline.destination);
  src.start(0);

  attachAmbientBeds(
    offline,
    offline.destination,
    textures.rainLevel,
    textures.vinylLevel,
    decoded.duration
  );

  const rendered = await offline.startRendering();
  return encodeAudioBufferToWav(rendered);
}
