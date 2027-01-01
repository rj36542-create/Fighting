import { P } from '../theme/palette';
// Boot-time offscreen sprite pre-cache for the 2.5D fighter tokens, weapon sprites and projectile sprites.
// Every PNG in public/assets/weapons is decoded once into an offscreen canvas so the 60 FPS
// render loop and the 1080x1920 Shorts export never wait on IO.

export const FIGHTER_IDS = [
  'sword',
  'dagger',
  'hammer',
  'bow',
  'clone',
  'shield',
  'boomerang',
  'laser',
  'magnet',
  'poison',
  'vampire',
  'wildcard',
] as const;

export const PROJECTILE_KINDS = ['bat', 'arrow', 'glaive', 'orb'] as const;

const sprites = new Map<string, HTMLCanvasElement>();
let started: Promise<void> | null = null;

export function spriteUrl(kind: 'fighters' | 'weapons' | 'projectiles', name: string): string {
  if (kind === 'weapons' || kind === 'fighters') return `assets/weapons/${name}.png`;
  if (name === 'bat') return 'assets/weapons/vampire_bat.png';
  if (name === 'arrow') return 'assets/weapons/bow_arrow.png';
  if (name === 'glaive') return 'assets/weapons/boomerang.png';
  return `assets/${kind}/${name}.svg`;
}

/** Pre-cache one sprite into an offscreen canvas at its native size. */
function cacheSprite(url: string, size = 256): Promise<void> {
  return new Promise((resolve) => {
    if (sprites.has(url) || typeof Image === 'undefined') {
      resolve();
      return;
    }
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      try {
        const cv = document.createElement('canvas');
        cv.width = size;
        cv.height = size;
        const ctx = cv.getContext('2d');
        if (ctx) {
          // Bake a fine cut-paper rim into the cached silhouette once.
          for (const [x, y] of [[-2, 0], [2, 0], [0, -2], [0, 2]]) ctx.drawImage(img, x, y, size, size);
          ctx.globalCompositeOperation = 'source-in';
          ctx.fillStyle = P.WARM_PAPER; ctx.fillRect(0, 0, size, size);
          ctx.globalCompositeOperation = 'source-over'; ctx.drawImage(img, 0, 0, size, size);
        }
        sprites.set(url, cv);
      } catch {
        // Canvas taint or memory limits: the URL still renders directly.
      }
      resolve();
    };
    img.onerror = () => resolve();
    img.src = url;
  });
}

/** Start the boot pre-cache (idempotent, never throws). Call once at startup. */
export function precacheArtSprites(): Promise<void> {
  if (started) return started;
  if (typeof window === 'undefined') return Promise.resolve();
  const jobs: Array<Promise<void>> = [];
  for (const id of FIGHTER_IDS) {
    jobs.push(cacheSprite(spriteUrl('weapons', id), 256));
  }
  for (const kind of PROJECTILE_KINDS) jobs.push(cacheSprite(spriteUrl('projectiles', kind), 256));
  started = Promise.all(jobs).then(() => undefined);
  return started;
}

/** Replace a cached sprite (e.g. with its restyled papercraft cutout). */
export function setCachedSprite(url: string, canvas: HTMLCanvasElement): void {
  sprites.set(url, canvas);
}

/** Returns the pre-cached offscreen canvas for a sprite URL, or null if not ready yet. */
export function getCachedSprite(url: string): HTMLCanvasElement | null {
  return sprites.get(url) ?? null;
}

export function cachedSpriteCount(): number {
  return sprites.size;
}
