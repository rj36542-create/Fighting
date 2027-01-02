/**
 * Deterministic offline SFX synthesizer (pure TypeScript, no DOM).
 * Renders the same event list the live WebAudio engine plays into a 48 kHz
 * stereo 16-bit WAV, which the exporter muxes into the final MP4.
 */

import { SAMPLE_BANK_B64 } from './sampleBank';

export type SfxType =
  | 'ambient_pulse'
  | 'border_pop'
  | 'surge_warning_stinger' | 'surge_stinger' | 'evolution_stinger'
  | 'tile_tick'
  | 'lock_start_chime'
  | 'lock_click'
  | 'countdown_tick'
  | 'victory_chord'
  | 'card_drop_thud'
  | 'bell_start'
  | 'weapon_clash'
  | 'flesh_hit_pop'
  | 'scale_up_chime'
  | 'mystery_crate_spawn'
  | 'sudden_death_alarm'
  | 'ko_shatter'
  | 'blade_slice'
  | 'rank_up_fanfare'
  | 'crowd_roar'
  | 'arrow_shot'
  | 'laser_zap'
  | 'lava_sizzle'
  | 'parry_clang'
  | 'buff_power'
  | 'whoosh'
  | 'switch_whoosh'
  | 'hammer_slam'
  | 'vampire_orb'
  | 'combo_hit'
  | 'last_stand'
  | 'tension_pulse'
  | 'heartbeat'
  | 'sword_slash'
  | 'dagger_flurry'
  | 'shield_clang'
  | 'poison_tick'
  | 'bat_screech'
  | 'clone_split'
  | 'glaive_throw'
  | 'magnet_pull'
  | 'morph_roll'
  | 'boomerang_catch'
  | 'wall_bounce'
  | 'border_hit'
  | 'clash_hit'
  | 'tile_pop' | 'tile_crack' | 'tile_burst'
  | 'surge_stamp';

export interface SfxEvent {
  chainStep?:number;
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
  surge_warning_stinger:.85,surge_stinger:.95,evolution_stinger:.9,
  ambient_pulse:.12,border_pop: 0.42, tile_tick: 0.23, lock_start_chime: 0.68, lock_click: 0.43, countdown_tick: 0.62, victory_chord: 0.7,
  card_drop_thud: 0.85,
  bell_start: 0.7,
  weapon_clash: 0.5,
  flesh_hit_pop: 0.62,
  scale_up_chime: 0.46,
  mystery_crate_spawn: 0.72,
  sudden_death_alarm: 0.65,
  ko_shatter: 0.9,
  blade_slice: 0.95,
  rank_up_fanfare: 0.68,
  crowd_roar: 0.42,
  arrow_shot: 0.32,
  laser_zap: 0.5,
  lava_sizzle: 0.36,
  parry_clang: 0.58,
  buff_power: 0.68,
  whoosh: 0.34,
  switch_whoosh: 0.45,
  hammer_slam: 0.82,
  vampire_orb: 0.34,
  combo_hit: 0.34,
  last_stand: 0.92,
  tension_pulse: 0.36,
  heartbeat: 0.6,
  sword_slash: 0.56,
  dagger_flurry: 0.42,
  shield_clang: 0.62,
  poison_tick: 0.34,
  bat_screech: 0.32,
  clone_split: 0.4,
  glaive_throw: 0.42,
  magnet_pull: 0.46,
  morph_roll: 0.44,
  boomerang_catch: 0.38,
  wall_bounce: 0.62,
  border_hit: 0.82,
  clash_hit: 0.72,
  tile_pop: .42, tile_crack: .61, tile_burst: .8,
  surge_stamp: 0.95,
};

/* ---------------- CC0 sample bank (Kenney Impact Sounds) ---------------- */

interface DecodedSample {
  data: Float32Array;
  rate: number;
}

const sampleCache = new Map<string, DecodedSample | null>();

function b64ToBytes(b64: string): Uint8Array {
  if (typeof atob === 'function') {
    const bin = atob(b64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
  return new Uint8Array(Buffer.from(b64, 'base64'));
}

/** Decode a 16-bit PCM mono WAV sample from the embedded Kenney CC0 bank. */
export function decodeSample(name: string): DecodedSample | null {
  if (sampleCache.has(name)) return sampleCache.get(name) ?? null;
  const b64 = SAMPLE_BANK_B64[name];
  if (!b64) {
    sampleCache.set(name, null);
    return null;
  }
  try {
    const bytes = b64ToBytes(b64);
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const rate = view.getUint32(24, true);
    const channels = view.getUint16(22, true);
    let off = 12;
    let dataOff = -1;
    let dataLen = 0;
    while (off + 8 <= bytes.length) {
      const id = String.fromCharCode(bytes[off], bytes[off + 1], bytes[off + 2], bytes[off + 3]);
      const size = view.getUint32(off + 4, true);
      if (id === 'data') {
        dataOff = off + 8;
        // Streamed WAVs use 0xffffffff when the encoder cannot seek back.
        dataLen = Math.min(size, bytes.length - dataOff);
        break;
      }
      off += 8 + size + (size % 2);
    }
    if (dataOff < 0) {
      sampleCache.set(name, null);
      return null;
    }
    const frames = Math.floor(dataLen / (2 * channels));
    const data = new Float32Array(frames);
    for (let i = 0; i < frames; i++) data[i] = view.getInt16(dataOff + i * 2 * channels, true) / 32768;
    const dec = { data, rate };
    sampleCache.set(name, dec);
    return dec;
  } catch {
    sampleCache.set(name, null);
    return null;
  }
}

/** Mix an embedded CC0 sample with pitch/pan/gain (linear resample). */
export function addSample(
  L: Float32Array,
  R: Float32Array,
  sr: number,
  startSec: number,
  name: string,
  gain: number,
  pan: number,
  pitch = 1,
): void {
  const s = decodeSample(name);
  if (!s) return;
  const start = Math.floor(startSec * sr);
  const step = (s.rate / sr) * pitch;
  const total = Math.min(Math.floor(s.data.length / Math.max(0.2, step)), Math.max(0, L.length - start));
  for (let i = 0; i < total; i++) {
    const pos = i * step;
    const i0 = Math.floor(pos);
    const frac = pos - i0;
    const a = s.data[i0] ?? 0;
    const b = s.data[i0 + 1] ?? a;
    const fadeOut = total - i < 240 ? (total - i) / 240 : 1;
    mixSample(L, R, start + i, (a + (b - a) * frac) * gain * fadeOut, pan);
  }
}

/** Pre-downloaded CC0 1.0 sample layers (public/assets/sfx) mapped per cue.
 * Border strikes and clashes are 2-layer punches (low thump + sharp strike). */
export const SAMPLE_LAYERS: Partial<Record<SfxType, Array<[string, number]>>> = {
  wall_bounce: [['wood_heavy_0', .8], ['punch_heavy_0', .14]],
  border_hit: [['punch_heavy_0', 0.9], ['punch_heavy_1', 0.78]],
  clash_hit: [['punch_heavy_0', 0.7], ['punch_heavy_1', 0.6], ['metal_heavy_1', 0.95]],
  tile_pop: [['tick', 1]],
  tile_crack: [['crack', 1]],
  tile_burst: [['burst', 1]],
  arrow_shot: [['metal_light_1', .48]],
  clone_split: [['tick', .54]],
  surge_stamp: [['stamp', .95], ['punch_heavy_0', .55]],
  tile_tick: [['tick', 0.8]],
  card_drop_thud: [['slap', .95]],
  bell_start: [['bell_heavy_0', 0.55]],
  weapon_clash: [['metal_heavy_1', 0.9], ['metal_heavy_0', 0.3]],
  parry_clang: [['metal_heavy_1', 0.72], ['metal_light_0', 0.4]],
  ko_shatter: [['blast', 0.95], ['glass_heavy_0', 0.35]],
  blade_slice: [['metal_light_0', 0.62], ['metal_heavy_1', 0.34]],
  hammer_slam: [['punch_heavy_0', 0.7], ['plate_heavy_0', 0.22]],
  combo_hit: [['metal_light_1', 0.42]],
  last_stand: [['plate_heavy_1', 0.45]],
  sword_slash: [['metal_medium_0', .38], ['metal_heavy_1', .18]],
  dagger_flurry: [['metal_light_1', .35], ['punch_heavy_1', .21]],
  shield_clang: [['metal_heavy_1', 0.55], ['metal_heavy_0', 0.4]],
  boomerang_catch: [['metal_light_0', 0.35]],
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
  const layers = SAMPLE_LAYERS[ev.type];
  if (layers) {
    for (const [name, lvl] of layers) addSample(L, R, sr, t, name, lvl * g, pan, p);
  }
  switch (ev.type) {
    case 'ambient_pulse':
      addTone(L,R,sr,t,.42,{f0:55*p,f1:55*p,wave:'sine',gain:g,pan,decay:9});break;
    case 'border_pop':
      addTone(L,R,sr,t,.045,{f0:180,f1:65,wave:'sine',gain:g,pan,decay:42});
      addNoise(L,R,sr,t,.018,rand,{gain:.62*g,pan,hp:2400,lp:9000,decay:64});break;
    case 'tile_tick':
      addTone(L,R,sr,t,.06,{f0:261.625565*p,f1:261.625565*p,wave:'tri',gain:.85*g,pan,decay:48});
      addTone(L,R,sr,t,.06,{f0:523.25113*p,f1:523.25113*p,wave:'sine',gain:.55*g,pan,decay:48});break;
    case 'surge_warning_stinger':
      addTone(L,R,sr,t,.36,{f0:240*p,f1:980*p,wave:'tri',gain:.58*g,pan,decay:5});
      addTone(L,R,sr,t+.16,.24,{f0:480*p,f1:1260*p,wave:'sine',gain:.27*g,pan,decay:7});break;
    case 'surge_stinger':
      addTone(L,R,sr,t,.36,{f0:110*p,f1:42*p,wave:'sine',gain:.95*g,pan,decay:9});
      addNoise(L,R,sr,t,.19,rand,{gain:.46*g,pan,hp:380,lp:4800,decay:14});
      [440,660,880,1320].forEach((f,i)=>addTone(L,R,sr,t+.04+i*.04,.27,{f0:f*p,f1:f*p,wave:'tri',gain:.34*g,pan,decay:9}));break;
    case 'evolution_stinger':
      addTone(L,R,sr,t,.3,{f0:160*p,f1:55*p,wave:'sine',gain:.65*g,pan,decay:11});
      [392,523.25,659.25,1046.5].forEach((f,i)=>addTone(L,R,sr,t+i*.07,.32,{f0:f*p,f1:f*p,wave:'tri',gain:.37*g,pan,decay:8}));break;
    case 'lock_start_chime':
      [440,660,880,1320].forEach((f,i)=>addTone(L,R,sr,t+i*.065,.26,{f0:f*p,f1:f*p,wave:'tri',gain:.35*g,pan,decay:14}));
      break;
    case 'lock_click':
      addTone(L,R,sr,t,.075,{f0:830*p,f1:310*p,wave:'tri',gain:.63*g,pan,decay:38});
      addNoise(L,R,sr,t,.04,rand,{gain:.24*g,pan,hp:900,lp:3900,decay:55});
      break;
    case 'countdown_tick':
      addTone(L,R,sr,t,.16,{f0:150*p,f1:55*p,wave:'sine',gain:.8*g,pan,decay:20});
      addTone(L,R,sr,t,.07,{f0:1300*p,f1:600*p,wave:'tri',gain:.3*g,pan,decay:40});
      break;
    case 'victory_chord':
      [523.25,659.25,783.99,1046.5].forEach((f,i)=>addTone(L,R,sr,t+i*.025,.46,{f0:f*p,f1:f*p,wave:'tri',gain:.25*g,pan,decay:8}));
      break;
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
    case 'blade_slice': {
      // Razor metallic/paper slice: bright noise strip + fast descending ring.
      addNoise(L, R, sr, t, 0.09, rand, { gain: 0.46 * g, pan, hp: 2600, lp: 7800, decay: 26 });
      addTone(L, R, sr, t, 0.24, { f0: 2900 * p, f1: 760 * p, wave: 'tri', gain: 0.34 * g, pan, decay: 10, glide: 0.7 });
      addTone(L, R, sr, t + 0.015, 0.3, { f0: 4200 * p, f1: 2800 * p, wave: 'sine', gain: 0.2 * g, pan, decay: 14 });
      addTone(L, R, sr, t + 0.03, 0.2, { f0: 170 * p, f1: 70 * p, wave: 'sine', gain: 0.34 * g, pan, decay: 16 });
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
    case 'hammer_slam': {
      // Deep bass thud + debris rattle (plate_heavy sample layer already added).
      addTone(L, R, sr, t, 0.55, { f0: 98 * p, f1: 34 * p, wave: 'sine', gain: 0.85 * g, pan, decay: 7, glide: 0.7 });
      addTone(L, R, sr, t, 0.3, { f0: 190 * p, f1: 80 * p, wave: 'tri', gain: 0.28 * g, pan, decay: 12, glide: 0.8 });
      addNoise(L, R, sr, t, 0.5, rand, { gain: 0.36 * g, pan, lp: 520, decay: 8 });
      addNoise(L, R, sr, t + 0.04, 0.32, rand, { gain: 0.16 * g, pan, hp: 1500, decay: 12 });
      break;
    }
    case 'vampire_orb': {
      // Glassy drain chime.
      [880 * p, 1174.66 * p, 1567.98 * p].forEach((f, i) => {
        addTone(L, R, sr, t + i * 0.035, 0.34, { f0: f, wave: 'sine', gain: (0.26 - i * 0.05) * g, pan, decay: 8, attack: 0.002 });
        addTone(L, R, sr, t + i * 0.035, 0.2, { f0: f * 2.01, wave: 'sine', gain: 0.07 * g, pan, decay: 12, attack: 0.002 });
      });
      addNoise(L, R, sr, t, 0.24, rand, { gain: 0.16 * g, pan, hp: 2200, swell: true });
      break;
    }
    case 'combo_hit': {
      // Crisp ascending combo tick (pitch is stepped up by the director ladder).
      addTone(L, R, sr, t, 0.09, { f0: 780 * p, f1: 1240 * p, wave: 'tri', gain: 0.3 * g, pan, decay: 30, glide: 0.6 });
      addTone(L, R, sr, t, 0.08, { f0: 1560 * p, wave: 'sine', gain: 0.14 * g, pan, decay: 34 });
      addTone(L, R, sr, t, 0.1, { f0: 220 * p, f1: 90 * p, wave: 'sine', gain: 0.34 * g, pan, decay: 24 });
      break;
    }
    case 'last_stand': {
      // Cinematic bass drop + reversed-style riser + shimmering rescue chord.
      addNoise(L, R, sr, t, 0.42, rand, { gain: 0.26 * g, pan, hp: 700, swell: true });
      addTone(L, R, sr, t, 1.05, { f0: 150 * p, f1: 30 * p, wave: 'sine', gain: 0.9 * g, pan, decay: 2.6, glide: 0.75 });
      addTone(L, R, sr, t, 0.6, { f0: 300 * p, f1: 60 * p, wave: 'saw', gain: 0.16 * g, pan, decay: 5, lp: 600, glide: 0.9 });
      [523.25, 783.99, 1046.5, 1568].forEach((f, i) => addTone(L, R, sr, t + 0.14 + i * 0.045, 0.7, { f0: f * p, wave: 'tri', gain: 0.14 * g, pan, decay: 5, attack: 0.004 }));
      addNoise(L, R, sr, t + 0.06, 0.5, rand, { gain: 0.2 * g, pan, hp: 3200, decay: 6 });
      break;
    }
    case 'tension_pulse': {
      addTone(L, R, sr, t, 0.16, { f0: 84 * p, f1: 58 * p, wave: 'sine', gain: 0.5 * g, pan, decay: 16 });
      addTone(L, R, sr, t, 0.06, { f0: 168 * p, wave: 'tri', gain: 0.1 * g, pan, decay: 32 });
      break;
    }
    case 'heartbeat': {
      addTone(L, R, sr, t, 0.14, { f0: 68 * p, f1: 44 * p, wave: 'sine', gain: 0.62 * g, pan, decay: 18 });
      addTone(L, R, sr, t + 0.17, 0.16, { f0: 58 * p, f1: 38 * p, wave: 'sine', gain: 0.48 * g, pan, decay: 18 });
      break;
    }
    case 'sword_slash': {
      // Crisp blade whip: bright high-passed sweep + thin steel ring.
      addNoise(L, R, sr, t, 0.16, rand, { gain: 0.5 * g, pan, hp: 1400, lp: 7800, decay: 26 });
      addTone(L, R, sr, t, 0.18, { f0: 2300 * p, f1: 1500 * p, wave: 'saw', gain: 0.16 * g, pan, decay: 24, lp: 5200, glide: 0.8 });
      addTone(L, R, sr, t + 0.02, 0.12, { f0: 3200 * p, wave: 'sine', gain: 0.1 * g, pan, decay: 30 });
      break;
    }
    case 'dagger_flurry': {
      // Rapid twin-blade ticks.
      for (let i = 0; i < 3; i++) {
        const dt = i * 0.05;
        addNoise(L, R, sr, t + dt, 0.06, rand, { gain: 0.36 * g, pan, hp: 2000, lp: 9000, decay: 44 });
        addTone(L, R, sr, t + dt, 0.07, { f0: (2600 + i * 260) * p, wave: 'tri', gain: 0.14 * g, pan, decay: 40 });
      }
      break;
    }
    case 'shield_clang': {
      // Metallic gong: inharmonic partials.
      [420, 735, 1120, 1680, 2310].forEach((f, i) => {
        addTone(L, R, sr, t, 0.5 - i * 0.06, { f0: f * p, wave: 'tri', gain: (0.26 - i * 0.04) * g, pan, decay: 11 + i * 3, attack: 0.002 });
      });
      addNoise(L, R, sr, t, 0.16, rand, { gain: 0.26 * g, pan, lp: 2600, hp: 600, decay: 28 });
      break;
    }
    case 'poison_tick': {
      // Bubbling acid blips.
      for (let i = 0; i < 3; i++) {
        const f = (260 + i * 90) * p;
        addTone(L, R, sr, t + i * 0.07, 0.11, { f0: f, f1: f * 1.7, wave: 'sine', gain: 0.34 * g, pan, decay: 22, glide: 0.5 });
      }
      addNoise(L, R, sr, t, 0.26, rand, { gain: 0.14 * g, pan, lp: 700, decay: 12 });
      break;
    }
    case 'bat_screech': {
      // Chirping swoop.
      addTone(L, R, sr, t, 0.14, { f0: 1900 * p, f1: 2800 * p, wave: 'saw', gain: 0.15 * g, pan, decay: 16, lp: 6000, glide: 0.4 });
      addTone(L, R, sr, t + 0.06, 0.12, { f0: 2400 * p, f1: 1500 * p, wave: 'tri', gain: 0.12 * g, pan, decay: 20 });
      addNoise(L, R, sr, t, 0.2, rand, { gain: 0.18 * g, pan, hp: 900, swell: true });
      break;
    }
    case 'clone_split': {
      // Jelly pop + rising split chirp.
      addTone(L, R, sr, t, 0.14, { f0: 340 * p, f1: 880 * p, wave: 'sine', gain: 0.4 * g, pan, decay: 18, glide: 0.5 });
      addTone(L, R, sr, t + 0.05, 0.12, { f0: 520 * p, f1: 1180 * p, wave: 'sine', gain: 0.26 * g, pan, decay: 20, glide: 0.5 });
      addNoise(L, R, sr, t, 0.07, rand, { gain: 0.2 * g, pan, hp: 2200, decay: 36 });
      break;
    }
    case 'glaive_throw': {
      // Whirling whoosh with metal shimmer.
      addNoise(L, R, sr, t, 0.26, rand, { gain: 0.34 * g, pan, lp: 2400, hp: 300, swell: true });
      addTone(L, R, sr, t + 0.03, 0.22, { f0: 1650 * p, f1: 1150 * p, wave: 'tri', gain: 0.14 * g, pan, decay: 14, glide: 0.4 });
      break;
    }
    case 'magnet_pull': {
      // Electric hum with crackle.
      addTone(L, R, sr, t, 0.3, { f0: 92 * p, f1: 148 * p, wave: 'saw', gain: 0.34 * g, pan, decay: 9, lp: 900, glide: 0.4 });
      addTone(L, R, sr, t, 0.22, { f0: 184 * p, wave: 'square', gain: 0.1 * g, pan, decay: 14, lp: 1400 });
      for (let i = 0; i < 4; i++) addNoise(L, R, sr, t + i * 0.045, 0.04, rand, { gain: 0.26 * g, pan, hp: 2600, decay: 48 });
      break;
    }
    case 'morph_roll': {
      // Shimmering prism arpeggio.
      [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
        addTone(L, R, sr, t + i * 0.04, 0.26, { f0: f * p, wave: 'tri', gain: 0.18 * g, pan, decay: 12, attack: 0.003 });
      });
      addNoise(L, R, sr, t, 0.24, rand, { gain: 0.12 * g, pan, hp: 3000, swell: true });
      break;
    }
    case 'boomerang_catch': {
      // Snappy catch snap.
      addTone(L, R, sr, t, 0.08, { f0: 1250 * p, f1: 1900 * p, wave: 'tri', gain: 0.3 * g, pan, decay: 30 });
      addNoise(L, R, sr, t, 0.05, rand, { gain: 0.24 * g, pan, hp: 2600, decay: 46 });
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

  // Master loudness target: normalise program RMS toward ~-18 dBFS (≈ -16 LUFS stereo).
  let sumSq = 0;
  for (let i = 0; i < totalSamples; i++) sumSq += L[i] * L[i] + R[i] * R[i];
  const rms = Math.sqrt(sumSq / Math.max(1, totalSamples * 2));
  const targetRms = 0.125;
  const norm = rms > 1e-5 ? Math.max(0.55, Math.min(2.4, targetRms / rms)) : 1;

  const out = new Int16Array(buffer, 44, totalSamples * 2);
  for (let i = 0; i < totalSamples; i++) {
    let edge = 1;
    if (i < fade) edge = i / fade;
    else if (i > totalSamples - fade) edge = (totalSamples - i) / fade;
    const l = Math.tanh(L[i] * norm * 0.82) * edge;
    const r = Math.tanh(R[i] * norm * 0.82) * edge;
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
