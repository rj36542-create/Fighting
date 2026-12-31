/**
 * Deterministic Mulberry32 PRNG.
 * Every simulation stream (physics, buffs, audio pitch, camera shake) gets its
 * own seeded instance so visuals and audio can never perturb the simulation.
 */
export class Rng {
  private state: number;

  constructor(seed: number) {
    this.state = seed >>> 0;
  }

  /** Uniform float in [0, 1). */
  next(): number {
    this.state = (this.state + 0x6d2b79f5) >>> 0;
    let t = this.state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  /** Uniform float in [min, max). */
  range(min: number, max: number): number {
    return min + (max - min) * this.next();
  }

  /** Uniform integer in [min, max] inclusive. */
  int(min: number, max: number): number {
    return Math.floor(this.range(min, max + 1));
  }

  /** True with probability p. */
  chance(p: number): boolean {
    return this.next() < p;
  }

  /** Random sign: -1 or +1. */
  sign(): number {
    return this.next() < 0.5 ? -1 : 1;
  }

  /** Pick one element from a non-empty array. */
  pick<T>(items: readonly T[]): T {
    return items[Math.min(items.length - 1, Math.floor(this.next() * items.length))];
  }

  /** Snapshot for debugging / determinism checks. */
  cloneState(): number {
    return this.state;
  }
}

/**
 * Shuffle-bag deck: draws every item once in random order before reshuffling.
 * Guarantees variety without ever repeating an item until the deck is empty.
 */
export class ShuffleBag<T> {
  private deck: T[] = [];

  constructor(private readonly items: readonly T[], private readonly rng: Rng) {}

  draw(): T {
    if (this.deck.length === 0) {
      this.deck = this.items.slice();
      for (let i = this.deck.length - 1; i > 0; i--) {
        const j = Math.floor(this.rng.next() * (i + 1));
        [this.deck[i], this.deck[j]] = [this.deck[j], this.deck[i]];
      }
    }
    return this.deck.pop() as T;
  }

  get remaining(): number { return this.deck.length; }
}

/** Hash up to four integers into a 32-bit seed (xmur3-style mixing). */
export function hashSeed(...parts: number[]): number {
  let h = 1779033703 ^ parts.length;
  for (const part of parts) {
    h = Math.imul(h ^ (part | 0), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  h = Math.imul(h ^ (h >>> 16), 2246822507);
  h = Math.imul(h ^ (h >>> 13), 3266489909);
  return (h ^ (h >>> 16)) >>> 0;
}

/** Deterministic 32-bit seed from a string (FNV-1a). */
export function hashString(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/** Linear interpolation that is independent of frame rate. */
export function damp(a: number, b: number, lambda: number, dt: number): number {
  return lerp(a, b, 1 - Math.exp(-lambda * dt));
}

/** Smooth ease for UI transitions. */
export function easeOutCubic(t: number): number {
  const u = 1 - clamp(t, 0, 1);
  return 1 - u * u * u;
}

export function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

export function easeInCubic(t: number): number {
  const u = clamp(t, 0, 1);
  return u * u * u;
}

export function easeOutBack(t: number, overshoot = 1.70158): number {
  const u = clamp(t, 0, 1) - 1;
  return 1 + (overshoot + 1) * u * u * u + overshoot * u * u;
}
