import { Mp3Encoder } from '@breezystack/lamejs';

export type VocalPresetId = 'lead_vocal' | 'strict_acapella' | 'speech_podcast';

export interface VocalIsolationOptions {
  preset: VocalPresetId;
  /** How aggressively stereo-panned instruments (Side) are rejected. 0 = off, 1.8 = balanced, 3.0 = strict */
  sideRejection: number;
  /** Exponent on the center-vs-side mask (higher = sharper separation, slightly more watery artifacts) */
  maskSharpness: number;
  /** High-pass cutoff in Hz to remove bass/kick/cello fundamentals */
  lowCutHz: number;
  /** Low-pass cutoff in Hz to remove cymbals/air/string shimmer */
  highCutHz: number;
  /** Soft spectral gate threshold (0..0.15) to suppress quiet bleed between vocal phrases */
  noiseGate: number;
  /** Presence boost around 2.5 kHz in dB (0..6) */
  presenceBoostDb: number;
  signal?: AbortSignal;
  onProgress?: (progress: { phase: string; percent: number }) => void;
}

export interface VocalPresetConfig {
  id: VocalPresetId;
  label: string;
  badge: string;
  description: string;
  sideRejection: number;
  maskSharpness: number;
  lowCutHz: number;
  highCutHz: number;
  noiseGate: number;
  presenceBoostDb: number;
}

export const VOCAL_PRESETS: VocalPresetConfig[] = [
  {
    id: 'lead_vocal',
    label: 'Lead Vocal (Gebalanceerd)',
    badge: 'Aanbevolen',
    description:
      'Isoleert de zang in het middenkanaal met behoud van natuurlijke warmte en verstaanbaarheid.',
    sideRejection: 1.8,
    maskSharpness: 1.6,
    lowCutHz: 95,
    highCutHz: 8500,
    noiseGate: 0.025,
    presenceBoostDb: 2.0,
  },
  {
    id: 'strict_acapella',
    label: 'Streng / Acapella',
    badge: 'Maximale scheiding',
    description:
      'Extra sterke onderdrukking van stereo-instrumenten en ruispoort tussen zangzinnen.',
    sideRejection: 2.8,
    maskSharpness: 2.3,
    lowCutHz: 120,
    highCutHz: 7500,
    noiseGate: 0.055,
    presenceBoostDb: 3.0,
  },
  {
    id: 'speech_podcast',
    label: 'Spraak / Dialoog',
    badge: 'Stem & articulatie',
    description:
      'Gefocust op het spraakbereik (115 Hz – 6500 Hz) voor heldere spraak en minimale achtergrond.',
    sideRejection: 1.5,
    maskSharpness: 1.4,
    lowCutHz: 115,
    highCutHz: 6500,
    noiseGate: 0.03,
    presenceBoostDb: 3.5,
  },
];

export interface VocalIsolationResult {
  mp3Blob: Blob;
  wavBlob: Blob;
  mp3Filename: string;
  wavFilename: string;
  sampleRate: number;
  durationSec: number;
  wasStereo: boolean;
  elapsedSec: number;
}

/**
 * In-place Radix-2 Cooley-Tukey FFT.
 * `inverse = true` computes unscaled inverse DFT; caller divides by N.
 */
export function fftInPlace(re: Float32Array, im: Float32Array, inverse: boolean): void {
  const n = re.length;
  // Bit-reversal permutation
  let j = 0;
  for (let i = 1; i < n; i++) {
    let bit = n >> 1;
    while (j & bit) {
      j ^= bit;
      bit >>= 1;
    }
    j ^= bit;
    if (i < j) {
      const tr = re[i];
      re[i] = re[j];
      re[j] = tr;
      const ti = im[i];
      im[i] = im[j];
      im[j] = ti;
    }
  }

  const sign = inverse ? 1 : -1;
  for (let len = 2; len <= n; len <<= 1) {
    const half = len >> 1;
    const angle = (sign * 2 * Math.PI) / len;
    const wStepRe = Math.cos(angle);
    const wStepIm = Math.sin(angle);

    for (let i = 0; i < n; i += len) {
      let wRe = 1;
      let wIm = 0;
      for (let k = 0; k < half; k++) {
        const idx1 = i + k;
        const idx2 = idx1 + half;
        const tRe = re[idx2] * wRe - im[idx2] * wIm;
        const tIm = re[idx2] * wIm + im[idx2] * wRe;
        re[idx2] = re[idx1] - tRe;
        im[idx2] = im[idx1] - tIm;
        re[idx1] += tRe;
        im[idx1] += tIm;

        const nextWRe = wRe * wStepRe - wIm * wStepIm;
        wIm = wRe * wStepIm + wIm * wStepRe;
        wRe = nextWRe;
      }
    }
  }

  if (inverse) {
    const invN = 1 / n;
    for (let i = 0; i < n; i++) {
      re[i] *= invN;
      im[i] *= invN;
    }
  }
}

function buildHannWindow(size: number): Float32Array {
  const win = new Float32Array(size);
  for (let i = 0; i < size; i++) {
    win[i] = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (size - 1)));
  }
  return win;
}

function buildVocalBandCurve(
  fftSize: number,
  sampleRate: number,
  lowCutHz: number,
  highCutHz: number,
  presenceBoostDb: number
): Float32Array {
  const bins = fftSize / 2 + 1;
  const curve = new Float32Array(bins);
  const hzPerBin = sampleRate / fftSize;
  const presenceGain = Math.pow(10, presenceBoostDb / 20) - 1;

  for (let b = 0; b < bins; b++) {
    const freq = b * hzPerBin;
    if (freq < 20) {
      curve[b] = 0;
      continue;
    }

    // Smooth 4th-order-like high-pass transition around lowCutHz
    const hpRatio = freq / Math.max(40, lowCutHz);
    const hp = (hpRatio * hpRatio * hpRatio * hpRatio) / (1 + hpRatio * hpRatio * hpRatio * hpRatio);

    // Smooth low-pass transition around highCutHz
    const lpRatio = freq / Math.max(2000, highCutHz);
    const lp = 1 / (1 + lpRatio * lpRatio * lpRatio * lpRatio);

    // Gentle vocal presence bell centered around 2600 Hz
    const logDist = Math.log2(freq / 2600);
    const presence = 1 + presenceGain * Math.exp(-(logDist * logDist) / 0.85);

    curve[b] = hp * lp * presence;
  }

  return curve;
}

function encodeMonoFloatToMp3(samples: Float32Array, sampleRate: number, kbps = 192): Blob {
  const pcm = new Int16Array(samples.length);
  for (let i = 0; i < samples.length; i++) {
    const clamped = Math.max(-1, Math.min(1, samples[i]));
    pcm[i] = clamped < 0 ? Math.round(clamped * 32768) : Math.round(clamped * 32767);
  }

  const encoder = new Mp3Encoder(1, sampleRate, kbps);
  const chunks: Uint8Array[] = [];
  const blockSize = 1152;

  for (let i = 0; i < pcm.length; i += blockSize) {
    const chunk = pcm.subarray(i, i + blockSize);
    const encoded = encoder.encodeBuffer(chunk);
    if (encoded.length > 0) {
      chunks.push(new Uint8Array(encoded));
    }
  }

  const flushed = encoder.flush();
  if (flushed.length > 0) {
    chunks.push(new Uint8Array(flushed));
  }

  return new Blob(chunks as BlobPart[], { type: 'audio/mpeg' });
}

function encodeMonoFloatToWav(samples: Float32Array, sampleRate: number): Blob {
  const numChannels = 1;
  const bytesPerSample = 2;
  const dataSize = samples.length * bytesPerSample;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);

  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * numChannels * bytesPerSample, true);
  view.setUint16(32, numChannels * bytesPerSample, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, dataSize, true);

  let offset = 44;
  for (let i = 0; i < samples.length; i++) {
    const clamped = Math.max(-1, Math.min(1, samples[i]));
    const int16 = clamped < 0 ? Math.round(clamped * 32768) : Math.round(clamped * 32767);
    view.setInt16(offset, int16, true);
    offset += 2;
  }

  return new Blob([buffer], { type: 'audio/wav' });
}

/**
 * Core STFT vocal isolation operating on raw PCM channels.
 * Can be called from browser (after AudioContext.decodeAudioData) or Node/CLI tests.
 */
export async function processPcmVocalIsolation(
  left: Float32Array,
  right: Float32Array | null,
  sampleRate: number,
  options: VocalIsolationOptions
): Promise<{ samples: Float32Array; wasStereo: boolean }> {
  const length = left.length;
  const wasStereo = right !== null && right.length === length;

  const fftSize = 2048;
  const hopSize = 512; // 75% overlap
  const window = buildHannWindow(fftSize);
  const bandCurve = buildVocalBandCurve(
    fftSize,
    sampleRate,
    options.lowCutHz,
    options.highCutHz,
    options.presenceBoostDb
  );

  // Pad signal so overlap-add covers start and end cleanly
  const pad = fftSize;
  const paddedLen = length + pad * 2;
  const midPadded = new Float32Array(paddedLen);
  const sidePadded = wasStereo ? new Float32Array(paddedLen) : null;

  for (let i = 0; i < length; i++) {
    if (wasStereo && right && sidePadded) {
      midPadded[i + pad] = 0.5 * (left[i] + right[i]);
      sidePadded[i + pad] = 0.5 * (left[i] - right[i]);
    } else {
      midPadded[i + pad] = left[i];
    }
  }

  const outAccum = new Float32Array(paddedLen);
  const winAccum = new Float32Array(paddedLen);

  const midRe = new Float32Array(fftSize);
  const midIm = new Float32Array(fftSize);
  const sideRe = new Float32Array(fftSize);
  const sideIm = new Float32Array(fftSize);

  const totalFrames = Math.max(1, Math.floor((paddedLen - fftSize) / hopSize) + 1);
  const halfBins = fftSize / 2;

  // Temporal smoothing of bin gains reduces musical-noise / watery artifacts
  const prevMask = new Float32Array(halfBins + 1);
  prevMask.fill(1);

  for (let frame = 0; frame < totalFrames; frame++) {
    if (options.signal?.aborted) {
      throw new DOMException('Geannuleerd door gebruiker', 'AbortError');
    }

    const start = frame * hopSize;
    for (let i = 0; i < fftSize; i++) {
      const w = window[i];
      midRe[i] = midPadded[start + i] * w;
      midIm[i] = 0;
      if (sidePadded) {
        sideRe[i] = sidePadded[start + i] * w;
        sideIm[i] = 0;
      }
    }

    fftInPlace(midRe, midIm, false);
    if (sidePadded) {
      fftInPlace(sideRe, sideIm, false);
    }

    // Find frame peak in vocal band for relative noise gate
    let frameVocalPeak = 1e-6;
    if (options.noiseGate > 0) {
      for (let b = 2; b <= halfBins; b++) {
        const mag = Math.hypot(midRe[b], midIm[b]) * bandCurve[b];
        if (mag > frameVocalPeak) frameVocalPeak = mag;
      }
    }
    const gateFloor = frameVocalPeak * options.noiseGate;

    for (let b = 0; b <= halfBins; b++) {
      const mRe = midRe[b];
      const mIm = midIm[b];
      const m2 = mRe * mRe + mIm * mIm;

      let centerMask = 1;
      if (sidePadded) {
        const sRe = sideRe[b];
        const sIm = sideIm[b];
        const s2 = sRe * sRe + sIm * sIm;
        const ratio = m2 / (m2 + options.sideRejection * s2 + 1e-12);
        centerMask = Math.pow(ratio, options.maskSharpness);
      }

      let gain = centerMask * bandCurve[b];

      if (options.noiseGate > 0 && gateFloor > 0) {
        const mag = Math.sqrt(m2) * gain;
        if (mag < gateFloor) {
          const soft = mag / gateFloor;
          gain *= soft * soft;
        }
      }

      // Smooth mask across consecutive frames (65% current, 35% previous)
      const smoothed = 0.65 * gain + 0.35 * prevMask[b];
      prevMask[b] = smoothed;

      midRe[b] = mRe * smoothed;
      midIm[b] = mIm * smoothed;
      if (b > 0 && b < halfBins) {
        const mirror = fftSize - b;
        midRe[mirror] = midRe[mirror] * smoothed;
        midIm[mirror] = midIm[mirror] * smoothed;
      }
    }

    fftInPlace(midRe, midIm, true);

    for (let i = 0; i < fftSize; i++) {
      const w = window[i];
      outAccum[start + i] += midRe[i] * w;
      winAccum[start + i] += w * w;
    }

    if (frame % 48 === 0) {
      const pct = Math.min(88, Math.round((frame / totalFrames) * 84) + 4);
      options.onProgress?.({ phase: 'Stem spectrale isolatie…', percent: pct });
      await new Promise((r) => setTimeout(r, 0));
    }
  }

  // Extract unpadded region & normalize
  const output = new Float32Array(length);
  let peak = 0;
  for (let i = 0; i < length; i++) {
    const denom = winAccum[i + pad];
    const sample = denom > 1e-6 ? outAccum[i + pad] / denom : 0;
    output[i] = sample;
    const abs = Math.abs(sample);
    if (abs > peak) peak = abs;
  }

  if (peak > 1e-4) {
    const targetPeak = 0.89; // ~ -1 dBFS
    const norm = targetPeak / peak;
    for (let i = 0; i < length; i++) {
      const v = output[i] * norm;
      output[i] = Math.abs(v) > 0.98 ? Math.tanh(v) : v;
    }
  }

  return { samples: output, wasStereo };
}

function buildOutputFilename(originalName: string, ext: 'mp3' | 'wav'): string {
  const base = originalName.replace(/\.[^/.]+$/, '').trim() || 'audio';
  return `${base} (Stem geisoleerd).${ext}`;
}

export async function isolateVocalFromFile(
  file: File,
  options: VocalIsolationOptions
): Promise<VocalIsolationResult> {
  const startedAt = performance.now();
  options.onProgress?.({ phase: 'Audiobestand decoderen…', percent: 2 });

  const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const audioCtx = new AudioCtx();

  try {
    const arrayBuffer = await file.arrayBuffer();
    if (options.signal?.aborted) {
      throw new DOMException('Geannuleerd door gebruiker', 'AbortError');
    }

    const decoded = await audioCtx.decodeAudioData(arrayBuffer);
    const left = decoded.getChannelData(0);
    const right = decoded.numberOfChannels > 1 ? decoded.getChannelData(1) : null;

    const { samples, wasStereo } = await processPcmVocalIsolation(
      left,
      right,
      decoded.sampleRate,
      options
    );

    if (options.signal?.aborted) {
      throw new DOMException('Geannuleerd door gebruiker', 'AbortError');
    }

    options.onProgress?.({ phase: 'MP3 & WAV exporteren…', percent: 92 });
    await new Promise((r) => setTimeout(r, 0));

    const mp3Blob = encodeMonoFloatToMp3(samples, decoded.sampleRate, 192);
    const wavBlob = encodeMonoFloatToWav(samples, decoded.sampleRate);

    options.onProgress?.({ phase: 'Voltooid!', percent: 100 });

    return {
      mp3Blob,
      wavBlob,
      mp3Filename: buildOutputFilename(file.name, 'mp3'),
      wavFilename: buildOutputFilename(file.name, 'wav'),
      sampleRate: decoded.sampleRate,
      durationSec: decoded.duration,
      wasStereo,
      elapsedSec: (performance.now() - startedAt) / 1000,
    };
  } finally {
    await audioCtx.close().catch(() => {});
  }
}
