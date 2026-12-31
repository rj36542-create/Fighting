// Upgrade A — boot-time offscreen restyle of all 14 weapon / summon PNGs into matching
// 2D matte papercraft tabletop cutouts. Runs once before first paint; the 60 FPS loop
// only draws the pre-baked canvases (no per-frame filters, no shadowBlur, no shadowColor).
import { setCachedSprite, spriteUrl } from './spriteCache';

export const WEAPON_CUTOUT_IDS = [
  'sword', 'hammer', 'vampire', 'laser', 'clone', 'shield', 'poison', 'bow',
  'boomerang', 'dagger', 'magnet', 'wildcard', 'vampire_bat', 'bow_arrow',
] as const;
export type WeaponCutoutId = (typeof WEAPON_CUTOUT_IDS)[number];

/** True handle / grip anchoring: normalised (pivotX, pivotY) in sprite space (0..1). */
export const WEAPON_PIVOTS: Record<WeaponCutoutId, { x: number; y: number }> = {
  sword: { x: 0.50, y: 0.84 },        // hilt below the blade
  hammer: { x: 0.50, y: 0.88 },       // shaft end
  vampire: { x: 0.50, y: 0.86 },      // scythe handle
  laser: { x: 0.26, y: 0.66 },        // rear grip
  clone: { x: 0.50, y: 0.72 },        // core grip
  shield: { x: 0.50, y: 0.60 },       // bottom grip strap
  poison: { x: 0.50, y: 0.74 },       // flask base
  bow: { x: 0.50, y: 0.50 },          // grip centre
  boomerang: { x: 0.50, y: 0.50 },    // spin centre
  dagger: { x: 0.50, y: 0.80 },       // handle
  magnet: { x: 0.50, y: 0.78 },       // handle end
  wildcard: { x: 0.50, y: 0.60 },     // die centre
  vampire_bat: { x: 0.50, y: 0.50 },  // body centre
  bow_arrow: { x: 0.18, y: 0.50 },    // arrow tail
};

export interface WeaponCutout {
  canvas: HTMLCanvasElement;
  shadow: HTMLCanvasElement;
  pivotX: number;
  pivotY: number;
  width: number;
  height: number;
}

const INK = { r: 0x21, g: 0x18, b: 0x20 };
const CREAM = { r: 0xf6, g: 0xf1, b: 0xe7 };
const INK_RADIUS = 3;   // ~2.5px dark-ink outer outline
const BORDER_RADIUS = 2; // +2px #F6F1E7 cream die-cut sticker border
const SIZE = 256;

const cutouts = new Map<string, WeaponCutout>();
let started: Promise<void> | null = null;

/** 3x3 max dilation of a binary mask. */
function dilate(mask: Uint8Array, w: number, h: number): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(mask.length);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let on = 0;
      for (let dy = -1; dy <= 1 && !on; dy++) {
        const yy = y + dy;
        if (yy < 0 || yy >= h) continue;
        for (let dx = -1; dx <= 1; dx++) {
          const xx = x + dx;
          if (xx < 0 || xx >= w) continue;
          if (mask[yy * w + xx]) { on = 1; break; }
        }
      }
      out[y * w + x] = on;
    }
  }
  return out;
}

/** Matte flatten: kill glossy RPG gradients with quantised, slightly desaturated contrast. */
function matte(r: number, g: number, b: number): [number, number, number] {
  const lum = 0.299 * r + 0.587 * g + 0.114 * b;
  const sat = 0.86;
  const cr = lum + (r - lum) * sat, cg = lum + (g - lum) * sat, cb = lum + (b - lum) * sat;
  const level = (v: number) => {
    const c = 128 + (v - 128) * 1.12;            // crisp contrast
    const q = Math.round(c / 51) * 51;           // 6-step posterise
    return Math.max(0, Math.min(255, Math.round(c * 0.55 + q * 0.45)));
  };
  return [level(cr), level(cg), level(cb)];
}

function restyle(img: HTMLImageElement, id: WeaponCutoutId): WeaponCutout | null {
  const w = SIZE, h = SIZE;
  const src = document.createElement('canvas');
  src.width = w; src.height = h;
  const sctx = src.getContext('2d', { willReadFrequently: true });
  if (!sctx) return null;
  sctx.drawImage(img, 0, 0, w, h);
  const data = sctx.getImageData(0, 0, w, h);
  const px = data.data;

  // 1. Silhouette mask.
  let mask = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) mask[i] = px[i * 4 + 3] > 90 ? 1 : 0;
  // 2. Ink ring + cream sticker border.
  let ink: Uint8Array = mask;
  for (let k = 0; k < INK_RADIUS; k++) ink = dilate(ink, w, h);
  let border: Uint8Array = ink;
  for (let k = 0; k < BORDER_RADIUS; k++) border = dilate(border, w, h);

  // 3. Composite: cream border -> ink outline -> matte art.
  const out = document.createElement('canvas'); out.width = w; out.height = h;
  const octx = out.getContext('2d');
  const shd = document.createElement('canvas'); shd.width = w; shd.height = h;
  const shdctx = shd.getContext('2d');
  if (!octx || !shdctx) return null;
  const outData = octx.createImageData(w, h);
  const dst = outData.data;
  const shdData = shdctx.createImageData(w, h);
  const sd = shdData.data;
  for (let i = 0; i < w * h; i++) {
    const o = i * 4;
    if (mask[i]) {
      const [r, g, b] = matte(px[o], px[o + 1], px[o + 2]);
      dst[o] = r; dst[o + 1] = g; dst[o + 2] = b; dst[o + 3] = px[o + 3];
      // Unified directional ground shadow silhouette (pre-baked, never blurred at runtime).
      sd[o] = 0x13; sd[o + 1] = 0x0e; sd[o + 2] = 0x13; sd[o + 3] = 0x8c;
    } else if (ink[i]) {
      dst[o] = INK.r; dst[o + 1] = INK.g; dst[o + 2] = INK.b; dst[o + 3] = 255;
      sd[o] = 0x13; sd[o + 1] = 0x0e; sd[o + 2] = 0x13; sd[o + 3] = 0x8c;
    } else if (border[i]) {
      dst[o] = CREAM.r; dst[o + 1] = CREAM.g; dst[o + 2] = CREAM.b; dst[o + 3] = 255;
      sd[o] = 0x13; sd[o + 1] = 0x0e; sd[o + 2] = 0x13; sd[o + 3] = 0x44;
    }
  }
  octx.putImageData(outData, 0, 0);
  shdctx.putImageData(shdData, 0, 0);
  const p = WEAPON_PIVOTS[id];
  return { canvas: out, shadow: shd, pivotX: p.x, pivotY: p.y, width: w, height: h };
}

function loadOne(id: WeaponCutoutId): Promise<void> {
  return new Promise((resolve) => {
    if (typeof Image === 'undefined') { resolve(); return; }
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      try {
        const cut = restyle(img, id);
        if (cut) {
          cutouts.set(id, cut);
          // Every consumer of spriteUrl('weapons', id) now draws the restyled cutout.
          setCachedSprite(spriteUrl('weapons', id), cut.canvas);
        }
      } catch {
        // Canvas taint or memory limits: keep the boot sprite as-is.
      }
      resolve();
    };
    img.onerror = () => resolve();
    img.src = spriteUrl('weapons', id);
  });
}

/** Idempotent boot pre-cache for all 14 weapon PNGs. Never throws. */
export function precacheWeaponCutouts(): Promise<void> {
  if (started) return started;
  if (typeof window === 'undefined' || typeof document === 'undefined') return Promise.resolve();
  started = Promise.all(WEAPON_CUTOUT_IDS.map(loadOne)).then(() => undefined);
  return started;
}

export function weaponCutout(id: string): WeaponCutout | null {
  return cutouts.get(id) ?? cutouts.get('clone') ?? null;
}

export function weaponCutoutCount(): number {
  return cutouts.size;
}
