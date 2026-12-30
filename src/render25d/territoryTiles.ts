import { PALETTE } from '../config/palette';
import { roundRectPath } from './text';

export const GRID_COLS = 24;
export const GRID_ROWS = 28;

export type PowerTileKind = 'surge_bomb' | 'nova_cross' | 'overclock';

export interface PowerTileState {
  id: number;
  col: number;
  row: number;
  kind: PowerTileKind;
  spawnT: number;
}

function hexToRgb(hex: string): [number, number, number] {
  const h = hex.replace('#', '');
  const full = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
  const n = Number.parseInt(full, 16);
  if (!Number.isFinite(n)) return [255, 255, 255];
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function shadeHex(hex: string, factor: number): string {
  const [r, g, b] = hexToRgb(hex);
  const c = (v: number) => Math.max(0, Math.min(255, Math.round(v * factor)));
  return `rgb(${c(r)},${c(g)},${c(b)})`;
}

export function rgbaHex(hex: string, alpha: number): string {
  const [r, g, b] = hexToRgb(hex);
  return `rgba(${r},${g},${b},${alpha})`;
}

/**
 * Pick two high-contrast territory colors from the fighters' colors.
 * If two fighters share a similar hue (e.g. Sword vs Vampire), fall back to
 * crisp Crimson Red (#ff4a44) vs Electric Cyan (#1cd4ff) so territory ownership
 * is always readable in 0.1 seconds.
 */
export function resolveTerritoryColors(colorA: string, colorB: string): [string, string] {
  const [r1, g1, b1] = hexToRgb(colorA);
  const [r2, g2, b2] = hexToRgb(colorB);
  const dist = Math.hypot(r1 - r2, g1 - g2, b1 - b2);
  if (dist < 145) {
    return ['#ff4a44', '#1cd4ff'];
  }
  return [colorA, colorB];
}

/**
 * Draw a single tactile 2.5D beveled territory tile at (x, y) with size (w, h).
 * Used both for offscreen tile caching (60 FPS grid) and for mid-flip / asset sheet renders.
 */
export function drawBeveledTile(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  color: string,
  accent: string,
  opts: { flash?: number; scale?: number; radius?: number } = {},
): void {
  const scale = opts.scale ?? 1;
  const flash = opts.flash ?? 0;
  const rad = opts.radius ?? Math.max(4, Math.min(w, h) * 0.18);
  const depth = Math.max(3, Math.round(h * 0.13));

  ctx.save();
  if (scale !== 1) {
    ctx.translate(x + w / 2, y + h / 2);
    ctx.scale(scale, scale);
    ctx.translate(-(x + w / 2), -(y + h / 2));
  }

  const inset = 1.6;
  const tx = x + inset;
  const ty = y + inset;
  const tw = Math.max(4, w - inset * 2);
  const th = Math.max(4, h - inset * 2 - depth * 0.45);

  // Ground contact shadow under popping/beveled tile.
  roundRectPath(ctx, tx, ty + depth + 1, tw, th, rad);
  ctx.fillStyle = 'rgba(8, 10, 18, 0.45)';
  ctx.fill();

  // 2.5D extruded side/bottom lip.
  roundRectPath(ctx, tx, ty + depth, tw, th, rad);
  ctx.fillStyle = shadeHex(color, 0.48);
  ctx.fill();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = 'rgba(12, 16, 26, 0.78)';
  ctx.stroke();

  // Top beveled face.
  roundRectPath(ctx, tx, ty, tw, th, rad);
  const g = ctx.createLinearGradient(tx, ty, tx + tw, ty + th);
  g.addColorStop(0, shadeHex(accent, 0.96));
  g.addColorStop(0.26, shadeHex(color, 1.08));
  g.addColorStop(0.78, color);
  g.addColorStop(1, shadeHex(color, 0.76));
  ctx.fillStyle = g;
  ctx.fill();

  // Crisp top-left specular bevel & bottom-right inner shade.
  ctx.save();
  roundRectPath(ctx, tx, ty, tw, th, rad);
  ctx.clip();
  ctx.fillStyle = 'rgba(255, 255, 255, 0.24)';
  ctx.fillRect(tx, ty, tw, Math.max(2, th * 0.14));
  ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
  ctx.fillRect(tx, ty, Math.max(2, tw * 0.12), th);
  ctx.fillStyle = 'rgba(10, 14, 24, 0.22)';
  ctx.fillRect(tx, ty + th - Math.max(2, th * 0.12), tw, Math.max(2, th * 0.12));

  // Subtle center diamond/circuit pip for tabletop tactility.
  const cx = tx + tw / 2;
  const cy = ty + th / 2;
  const pr = Math.min(tw, th) * 0.15;
  ctx.beginPath();
  ctx.moveTo(cx, cy - pr);
  ctx.lineTo(cx + pr, cy);
  ctx.lineTo(cx, cy + pr);
  ctx.lineTo(cx - pr, cy);
  ctx.closePath();
  ctx.fillStyle = 'rgba(255, 255, 255, 0.12)';
  ctx.fill();
  ctx.restore();

  // Tile ink rim + optional flip-flash highlight edge.
  roundRectPath(ctx, tx, ty, tw, th, rad);
  if (flash > 0.02) {
    ctx.lineWidth = 2.6 + flash * 2.2;
    ctx.strokeStyle = `rgba(255, 255, 255, ${Math.min(1, 0.45 + flash * 0.55)})`;
    ctx.stroke();
    ctx.fillStyle = `rgba(255, 255, 255, ${flash * 0.42})`;
    ctx.fill();
  } else {
    ctx.lineWidth = 1.6;
    ctx.strokeStyle = 'rgba(16, 20, 32, 0.65)';
    ctx.stroke();
  }

  ctx.restore();
}

/** Draw an in-grid Power-Up Tile marker (SURGE BOMB / NOVA CROSS / OVERCLOCK). */
export function drawPowerTile(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  kind: PowerTileKind,
  time: number,
): void {
  const cx = x + w / 2;
  const cy = y + h / 2;
  const pulse = 0.5 + 0.5 * Math.sin(time * 7.5);
  const color = kind === 'surge_bomb' ? '#ffcf3f' : kind === 'nova_cross' ? '#e879f9' : '#38bdf8';

  ctx.save();
  // Radiant tile aura.
  const rad = Math.max(w, h) * (0.68 + pulse * 0.16);
  const glow = ctx.createRadialGradient(cx, cy, 4, cx, cy, rad);
  glow.addColorStop(0, rgbaHex(color, 0.65));
  glow.addColorStop(0.6, rgbaHex(color, 0.22));
  glow.addColorStop(1, rgbaHex(color, 0));
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(cx, cy, rad, 0, Math.PI * 2);
  ctx.fill();

  // Golden beveled frame.
  const s = Math.min(w, h) * (0.82 + pulse * 0.06);
  const bx = cx - s / 2;
  const by = cy - s / 2;
  roundRectPath(ctx, bx, by, s, s, 7);
  ctx.fillStyle = '#141824';
  ctx.fill();
  ctx.lineWidth = 2.8;
  ctx.strokeStyle = color;
  ctx.stroke();

  // Icon by power-tile type.
  ctx.translate(cx, cy);
  const r = s * 0.34;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  if (kind === 'surge_bomb') {
    // 8-point burst star.
    ctx.beginPath();
    for (let i = 0; i < 16; i++) {
      const a = (i * Math.PI) / 8 + time * 1.4;
      const rr = i % 2 === 0 ? r * 1.08 : r * 0.48;
      if (i === 0) ctx.moveTo(Math.cos(a) * rr, Math.sin(a) * rr);
      else ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
    }
    ctx.closePath();
    ctx.fillStyle = '#ffcf3f';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = PALETTE.ink;
    ctx.stroke();
  } else if (kind === 'nova_cross') {
    // Four-way cross arrows.
    ctx.fillStyle = '#f5d0fe';
    ctx.strokeStyle = PALETTE.ink;
    ctx.lineWidth = 2;
    ctx.beginPath();
    const t = r * 0.34;
    ctx.moveTo(0, -r);
    ctx.lineTo(t, -t);
    ctx.lineTo(r, 0);
    ctx.lineTo(t, t);
    ctx.lineTo(0, r);
    ctx.lineTo(-t, t);
    ctx.lineTo(-r, 0);
    ctx.lineTo(-t, -t);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else {
    // Lightning bolt (overclock).
    ctx.fillStyle = '#bae6fd';
    ctx.strokeStyle = PALETTE.ink;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(r * 0.25, -r * 1.05);
    ctx.lineTo(-r * 0.55, r * 0.08);
    ctx.lineTo(0, r * 0.08);
    ctx.lineTo(-r * 0.22, r * 1.05);
    ctx.lineTo(r * 0.58, -r * 0.08);
    ctx.lineTo(0.05 * r, -r * 0.08);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * High-speed offscreen sprite cache for the 24x28 territory grid.
 * Avoids 672 gradient allocations per frame so the grid renders in <0.25ms at 60 FPS.
 */
export class TileSpriteCache {
  private sprites = new Map<string, HTMLCanvasElement>();
  private keyW = 0;
  private keyH = 0;

  getSprite(w: number, h: number, color: string, accent: string): HTMLCanvasElement | null {
    if (typeof document === 'undefined') return null;
    const cw = Math.ceil(w);
    const ch = Math.ceil(h);
    if (cw !== this.keyW || ch !== this.keyH) {
      this.sprites.clear();
      this.keyW = cw;
      this.keyH = ch;
    }
    const key = `${color}|${accent}`;
    const hit = this.sprites.get(key);
    if (hit) return hit;

    const c = document.createElement('canvas');
    c.width = cw;
    c.height = ch;
    const ctx = c.getContext('2d');
    if (!ctx) return null;
    drawBeveledTile(ctx, 0, 0, cw, ch, color, accent);
    this.sprites.set(key, c);
    return c;
  }
}
