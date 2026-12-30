/**
 * Deterministic offline SFX synthesizer (pure TypeScript, no DOM).
 * Renders the same event list the live WebAudio engine plays into a 48 kHz
 * stereo 16-bit WAV, which the exporter muxes into the final MP4.
 */

export type SfxType =
  | 'card_drop_thud'
  | 'bell_start'
  | 'weapon_clash'
  | 'flesh_hit_pop'
  | 'scale_up_chime'
  | 'mystery_crate_spawn'
  | 'sudden_death_alarm'
  | 'ko_shatter'
  | 'rank_up_fanfare'
  | 'crowd_roar'
  | 'arrow_shot'
  | 'laser_zap'
  | 'lava_sizzle'
  | 'parry_clang'
  | 'buff_power'
  | 'whoosh'
  | 'switch_whoosh';

export interface SfxEvent {
  /** Timeline time in seconds (director clock, including intro offset). */
  t: number;
  type: SfxType;
  /** Pitch multiplier (1 = base, ±12% for varied hits). */
  pitch: number;
  /** Stereo pan in [-1, 1]. */
  pan: number;
  /** Linear gain. */
  gain: number;
}

export const DEFAULT_GAINS: Record<SfxType, number> = {
  card_drop_thud: 0.85,
  bell_start: 0.7,
  weapon_clash: 0.5,
  flesh_hit_pop: 0.62,
  scale_up_chime: 0.46,
  mystery_crate_spawn: 0.72,
  sudden_death_alarm: 0.65,
  ko_shatter: 0.9,
  rank_up_fanfare: 0.68,
  crowd_roar: 0.42,
  arrow_shot: 0.32,
  laser_zap: 0.5,
  lava_sizzle: 0.36,
  parry_clang: 0.58,
  buff_power: 0.68,
  whoosh: 0.34,
  switch_whoosh: 0.45,
};

const TAU = Math.PI * 2;

type Wave = 'sine' | 'tri' | 'saw' | 'square';

function osc(wave: Wave, phase: number): number {
  const p = phase - Math.floor(phase);
  switch (wave) {
    case 'sine':
      return Math.sin(p * TAU);
    case 'tri':
      return 4 * Math.abs(p - 0.5) - 1;
    case 'saw':
      return 2 * p - 1;
    case 'square':
      return p < 0.5 ? 1 : -1;
  }
}

function rng32(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface ToneOpts {
  f0: number;
  f1?: number;
  gain?: number;
  pan?: number;
  wave?: Wave;
  attack?: number;
  decay?: number;
  lp?: number;
  hp?: number;
  vibrato?: number;
  glide?: number; // fraction of duration used to sweep f0->f1
}

function mixSample(L: Float32Array, R: Float32Array, idx: number, value: number, pan: number): void {
  if (idx < 0 || idx >= L.length) return;
  const p = Math.max(-1, Math.min(1, pan));
  L[idx] += value * (1 - Math.max(0, p));
  R[idx] += value * (1 + Math.min(0, p));
}

function addTone(L: Float32Array, R: Float32Array, sr: number, startSec: number, dur: number, o: ToneOpts): void {
  const start = Math.floor(startSec * sr);
  const n = Math.floor(dur * sr);
  const gain = o.gain ?? 0.3;
  const pan = o.pan ?? 0;
  const wave = o.wave ?? 'sine';
  const attack = o.attack ?? 0.004;
  const decay = o.decay ?? 5;
  const f0 = o.f0;
  const f1 = o.f1 ?? o.f0;
  const glide = o.glide ?? 1;
  let phase = 0;
  let lpState = 0;
  let hpPrevIn = 0;
  let hpOut = 0;
  const lpCoef = o.lp ? 1 - Math.exp((-TAU * o.lp) / sr) : 1;
  const hpCoef = o.hp ? Math.exp((-TAU * o.hp) / sr) : 0;
  for (let i = 0; i < n; i++) {
    const tt = i / sr;
    const u = tt / dur;
    const sweepU = Math.min(1, u / glide);
    const f = f0 * Math.pow(f1 / f0, sweepU) * (1 + (o.vibrato ? Math.sin(tt * TAU * 6) * o.vibrato : 0));
    phase += f / sr;
    let s = osc(wave, phase);
    if (o.lp) {
      lpState += lpCoef * (s - lpState);
      s = lpState;
    }
    if (o.hp) {
      hpOut = hpCoef * (hpOut + s - hpPrevIn);
      hpPrevIn = s;
      s = hpOut;
    }
    const env = (tt < attack ? tt / attack : Math.exp(-decay * (tt - attack))) * (1 - u * u * u);
    mixSample(L, R, start + i, s * env * gain, pan);
  }
}

interface NoiseOpts {
  gain?: number;
  pan?: number;
  attack?: number;
  decay?: number;
  lp?: number;
  hp?: number;
  swell?: boolean;
}

function addNoise(L: Float32Array, R: Float32Array, sr: number, startSec: number, dur: number, rand: () => number, o: NoiseOpts): void {
  const start = Math.floor(startSec * sr);
  const n = Math.floor(dur * sr);
  const gain = o.gain ?? 0.3;
  const pan = o.pan ?? 0;
  const attack = o.attack ?? 0.004;
  const decay = o.decay ?? 6;
  const lpCoef = o.lp ? 1 - Math.exp((-TAU * o.lp) / sr) : 1;
  const hpCoef = o.hp ? Math.exp((-TAU * o.hp) / sr) : 0;
  let lpState = 0;
  let lp2 = 0;
  let hpPrevIn = 0;
  let hpOut = 0;
  for (let i = 0; i < n; i++) {
    const tt = i / sr;
    const u = tt / dur;
    let s = rand() * 2 - 1;
    if (o.lp) {
      lpState += lpCoef * (s - lpState);
      lp2 += lpCoef * (lpState - lp2);
      s = lp2;
    }
    if (o.hp) {
      hpOut = hpCoef * (hpOut + s - hpPrevIn);
      hpPrevIn = s;
      s = hpOut;
    }
    let env: number;
    if (o.swell) {
      env = Math.sin(Math.min(1, u) * Math.PI) ** 1.4;
    } else {
      env = (tt < attack ? tt / attack : Math.exp(-decay * (tt - attack))) * (1 - u * u * u);
    }
    mixSample(L, R, start + i, s * env * gain, pan);
  }
}

/* ------------------------- recipes ------------------------- */

function playEvent(L: Float32Array, R: Float32Array, sr: number, ev: SfxEvent, rand: () => number, seed: number): void {
  const t = ev.t;
  const p = ev.pitch;
  const g = ev.gain;
  const pan = ev.pan;
  switch (ev.type) {
    case 'card_drop_thud': {
      addTone(L, R, sr, t, 0.24, { f0: 150 * p, f1: 52 * p, wave: 'sine', gain: 0.75 * g, pan, decay: 12, glide: 0.8 });
      addNoise(L, R, sr, t, 0.12, rand, { gain: 0.3 * g, pan, lp: 420, decay: 22 });
      addTone(L, R, sr, t + 0.01, 0.08, { f0: 420 * p, f1: 180 * p, wave: 'tri', gain: 0.16 * g, pan, decay: 26 });
      break;
    }
    case 'bell_start': {
      const base = 700 * p;
      addTone(L, R, sr, t, 1.0, { f0: base, gain: 0.34 * g, pan, decay: 5.2, attack: 0.002 });
      addTone(L, R, sr, t, 0.85, { f0: base * 2.01, gain: 0.18 * g, pan, decay: 7, attack: 0.002 });
      addTone(L, R, sr, t, 0.6, { f0: base * 2.98, gain: 0.1 * g, pan, decay: 10, attack: 0.002 });
      addNoise(L, R, sr, t, 0.05, rand, { gain: 0.22 * g, pan, hp: 900, decay: 40 });
      break;
    }
    case 'weapon_clash': {
      addNoise(L, R, sr, t, 0.13, rand, { gain: 0.42 * g, pan, lp: 2400, hp: 500, decay: 34 });
      addTone(L, R, sr, t, 0.16, { f0: 1480 * p, gain: 0.2 * g, pan, wave: 'tri', decay: 30, lp: 3600 });
      addTone(L, R, sr, t, 0.14, { f0: 2210 * p, gain: 0.13 * g, pan, wave: 'sine', decay: 36 });
      addTone(L, R, sr, t, 0.1, { f0: 320 * p, wave: 'sine', gain: 0.3 * g, pan, decay: 26 });
      break;
    }
    case 'parry_clang': {
      addTone(L, R, sr, t, 0.3, { f0: 1180 * p, gain: 0.24 * g, pan, wave: 'tri', decay: 16 });
      addTone(L, R, sr, t, 0.26, { f0: 1760 * p, gain: 0.2 * g, pan, wave: 'sine', decay: 18 });
      addTone(L, R, sr, t, 0.2, { f0: 2640 * p, gain: 0.12 * g, pan, wave: 'sine', decay: 24 });
      addNoise(L, R, sr, t, 0.09, rand, { gain: 0.3 * g, pan, lp: 3200, hp: 1200, decay: 40 });
      break;
    }
    case 'flesh_hit_pop': {
      addTone(L, R, sr, t, 0.14, { f0: 240 * p, f1: 84 * p, wave: 'sine', gain: 0.6 * g, pan, decay: 20, glide: 0.9 });
      addNoise(L, R, sr, t, 0.07, rand, { gain: 0.32 * g, pan, lp: 1300, decay: 38 });
      addTone(L, R, sr, t, 0.06, { f0: 900 * p, f1: 380 * p, wave: 'tri', gain: 0.12 * g, pan, decay: 44 });
      break;
    }
    case 'scale_up_chime': {
      const notes = [659.25, 830.61, 987.77];
      notes.forEach((f, i) => {
        addTone(L, R, sr, t + i * 0.055, 0.32, { f0: f * p, gain: 0.26 * g, pan, wave: 'tri', decay: 9, attack: 0.003 });
        addTone(L, R, sr, t + i * 0.055, 0.22, { f0: f * 2 * p, gain: 0.07 * g, pan, wave: 'sine', decay: 14, attack: 0.003 });
      });
      break;
    }
    case 'mystery_crate_spawn': {
      addTone(L, R, sr, t, 0.45, { f0: 940 * p, f1: 280 * p, wave: 'sine', gain: 0.3 * g, pan, decay: 4.5, glide: 0.9, vibrato: 0.02 });
      addNoise(L, R, sr, t + 0.2, 0.4, rand, { gain: 0.24 * g, pan, hp: 1800, decay: 8 });
      [1046.5, 1318.5, 1568].forEach((f, i) => addTone(L, R, sr, t + 0.34 + i * 0.06, 0.42, { f0: f * p, gain: 0.18 * g, pan, wave: 'tri', decay: 8 }));
      addTone(L, R, sr, t, 0.3, { f0: 120 * p, f1: 60 * p, wave: 'sine', gain: 0.32 * g, pan, decay: 14 });
      break;
    }
    case 'sudden_death_alarm': {
      for (let cycle = 0; cycle < 2; cycle++) {
        const base = (cycle % 2 === 0 ? 466 : 349) * p;
        addTone(L, R, sr, t + cycle * 0.42, 0.4, { f0: base, wave: 'saw', gain: 0.2 * g, pan, attack: 0.02, decay: 1.2, lp: 1400, glide: 0.15, vibrato: 0.01 });
        addTone(L, R, sr, t + cycle * 0.42, 0.4, { f0: base * 0.5, wave: 'square', gain: 0.14 * g, pan, attack: 0.02, decay: 1.2, lp: 700 });
      }
      break;
    }
    case 'ko_shatter': {
      addNoise(L, R, sr, t, 0.5, rand, { gain: 0.42 * g, pan, lp: 2800, hp: 600, decay: 9 });
      addTone(L, R, sr, t, 0.5, { f0: 110 * p, f1: 42 * p, wave: 'sine', gain: 0.55 * g, pan, decay: 8 });
      const cracks = 7;
      for (let i = 0; i < cracks; i++) {
        const ct = t + 0.02 + rand() * 0.42;
        const f = (700 + rand() * 1500) * p;
        addTone(L, R, sr, ct, 0.08, { f0: f, f1: f * 0.6, wave: 'tri', gain: (0.18 + rand() * 0.12) * g, pan: pan + (rand() - 0.5) * 0.4, decay: 38 });
        addNoise(L, R, sr, ct, 0.05, rand, { gain: 0.22 * g, pan: pan + (rand() - 0.5) * 0.5, lp: 4200, hp: 900, decay: 48 });
      }
      break;
    }
    case 'rank_up_fanfare': {
      const seq = [523.25, 659.25, 783.99, 1046.5];
      seq.forEach((f, i) => {
        addTone(L, R, sr, t + i * 0.11, 0.24, { f0: f * p, wave: 'tri', gain: 0.3 * g, pan, attack: 0.004, decay: 7 });
        addTone(L, R, sr, t + i * 0.11, 0.2, { f0: f * 0.5 * p, wave: 'sine', gain: 0.16 * g, pan, attack: 0.004, decay: 7 });
      });
      [523.25, 659.25, 783.99, 1046.5].forEach((f) =>
        addTone(L, R, sr, t + 0.44, 0.6, { f0: f * p, wave: 'tri', gain: 0.13 * g, pan, attack: 0.01, decay: 4.2 }),
      );
      addNoise(L, R, sr, t + 0.42, 0.5, rand, { gain: 0.12 * g, pan, hp: 3000, decay: 7 });
      break;
    }
    case 'crowd_roar': {
      addNoise(L, R, sr, t, 1.9, rand, { gain: 0.5 * g, pan, lp: 800, hp: 140, swell: true });
      addNoise(L, R, sr, t, 1.6, rand, { gain: 0.18 * g, pan, lp: 1800, hp: 500, swell: true });
      break;
    }
    case 'arrow_shot': {
      addNoise(L, R, sr, t, 0.12, rand, { gain: 0.3 * g, pan, lp: 2600, hp: 1200, decay: 32 });
      addTone(L, R, sr, t, 0.1, { f0: 620 * p, f1: 1320 * p, wave: 'tri', gain: 0.16 * g, pan, decay: 26 });
      break;
    }
    case 'laser_zap': {
      addTone(L, R, sr, t, 0.34, { f0: 1500 * p, f1: 280 * p, wave: 'saw', gain: 0.26 * g, pan, decay: 7, lp: 2200, glide: 0.8 });
      addTone(L, R, sr, t, 0.28, { f0: 760 * p, f1: 160 * p, wave: 'square', gain: 0.14 * g, pan, decay: 8, lp: 1200 });
      addNoise(L, R, sr, t, 0.2, rand, { gain: 0.2 * g, pan, hp: 1500, decay: 10 });
      break;
    }
    case 'lava_sizzle': {
      addNoise(L, R, sr, t, 0.45, rand, { gain: 0.32 * g, pan, lp: 2200, hp: 600, decay: 8 });
      addTone(L, R, sr, t, 0.3, { f0: 90 * p, f1: 60 * p, wave: 'sine', gain: 0.22 * g, pan, decay: 8 });
      break;
    }
    case 'buff_power': {
      addTone(L, R, sr, t, 0.5, { f0: 240 * p, f1: 980 * p, wave: 'saw', gain: 0.22 * g, pan, decay: 3, lp: 2400, glide: 0.85 });
      addTone(L, R, sr, t + 0.42, 0.4, { f0: 1318.5 * p, gain: 0.2 * g, pan, wave: 'tri', decay: 9 });
      addTone(L, R, sr, t + 0.5, 0.4, { f0: 1568 * p, gain: 0.16 * g, pan, wave: 'tri', decay: 9 });
      break;
    }
    case 'whoosh': {
      addNoise(L, R, sr, t, 0.24, rand, { gain: 0.5 * g, pan, lp: 1200, hp: 180, swell: true });
      break;
    }
    case 'switch_whoosh': {
      addNoise(L, R, sr, t, 0.22, rand, { gain: 0.4 * g, pan, lp: 1800, hp: 260, swell: true });
      addTone(L, R, sr, t + 0.08, 0.14, { f0: 420 * p, f1: 840 * p, wave: 'tri', gain: 0.24 * g, pan, decay: 18 });
      break;
    }
  }
  void seed;
}

/** Render all events to a stereo 48 kHz 16-bit WAV file. */
export function renderSfxToWav(events: SfxEvent[], durationSec: number, sampleRate = 48000): Uint8Array {
  const totalSamples = Math.max(1, Math.ceil(durationSec * sampleRate));
  const L = new Float32Array(totalSamples);
  const R = new Float32Array(totalSamples);
  const sorted = [...events].sort((a, b) => a.t - b.t);
  sorted.forEach((ev, idx) => {
    if (ev.t < 0 || ev.t > durationSec) return;
    const rand = rng32(0x9e3779b9 ^ (idx * 7919 + 13));
    playEvent(L, R, sampleRate, ev, rand, idx);
  });

  // Soft clip + normalise, then fade the edges.
  const fade = Math.min(Math.floor(sampleRate * 0.02), Math.floor(totalSamples / 2));
  const dataBytes = totalSamples * 2 * 2;
  const buffer = new ArrayBuffer(44 + dataBytes);
  const view = new DataView(buffer);
  const writeStr = (off: number, s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(off + i, s.charCodeAt(i));
  };
  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataBytes, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 2, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 4, true);
  view.setUint16(32, 4, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, dataBytes, true);

  const out = new Int16Array(buffer, 44, totalSamples * 2);
  for (let i = 0; i < totalSamples; i++) {
    let edge = 1;
    if (i < fade) edge = i / fade;
    else if (i > totalSamples - fade) edge = (totalSamples - i) / fade;
    const l = Math.tanh(L[i] * 0.85) * edge;
    const r = Math.tanh(R[i] * 0.85) * edge;
    out[i * 2] = Math.round(Math.max(-1, Math.min(1, l)) * 32767);
    out[i * 2 + 1] = Math.round(Math.max(-1, Math.min(1, r)) * 32767);
  }
  return new Uint8Array(buffer);
}

/** Encode bytes to base64 in chunks (browser + Node compatible). */
export function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    const sub = bytes.subarray(i, Math.min(bytes.length, i + chunk));
    let s = '';
    for (let j = 0; j < sub.length; j++) s += String.fromCharCode(sub[j]);
    binary += s;
  }
  if (typeof btoa === 'function') return btoa(binary);
  return Buffer.from(bytes).toString('base64');
}
