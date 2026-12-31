import {paperGrainPattern} from './paper';
import { ARENA, VIEW } from '../config/layout';
import { PALETTE } from '../config/palette';
import type { ArenaTheme } from '../fighters/types';

import { roundRectPath } from './text';

/** Background margin drawn around the logical canvas so camera moves never show blank space. */
export const BG_MARGIN = { x: 16, y: 16 } as const;
const BG_OFFSET_X = -BG_MARGIN.x;
const BG_OFFSET_Y = -BG_MARGIN.y;
const BG_W = VIEW.W + BG_MARGIN.x * 2;
const BG_H = VIEW.H + BG_MARGIN.y * 2;

export class ArenaArt {
  readonly theme: ArenaTheme;
  private bg: HTMLCanvasElement | null = null;
  constructor(theme:ArenaTheme,_seed=1){this.theme=theme;}
  private ensureBackground(): HTMLCanvasElement | null {
    if (this.bg) return this.bg;
    if (typeof document === 'undefined') return null;
    const c = document.createElement('canvas');
    c.width = BG_W;
    c.height = BG_H;
    const ctx = c.getContext('2d');
    if (!ctx) return null;
    ctx.translate(-BG_OFFSET_X, -BG_OFFSET_Y);

    drawTabletop(ctx);
    this.bg=c;
    return c;
  }
  drawBackground(ctx: CanvasRenderingContext2D): void {
    const bg = this.ensureBackground();
    if (!bg) return;
    ctx.drawImage(bg, BG_OFFSET_X, BG_OFFSET_Y);

  }

  /** Lava hazard zones occupying the outer band of the arena (V2 bubbling magma). */
  drawHazards(ctx: CanvasRenderingContext2D, bounds: { left: number; right: number; top: number; bottom: number }, hazardInset: number, time: number): void {
    if (hazardInset <= 0) return;
    const { left, right, top, bottom } = bounds;
    ctx.save();
    ctx.beginPath();
    roundRectPath(ctx, left, top, right - left, bottom - top, 22);
    const innerX = left + hazardInset;
    const innerY = top + hazardInset;
    const innerW = right - left - hazardInset * 2;
    const innerH = bottom - top - hazardInset * 2;
    if (innerW > 30 && innerH > 30) {
      // Reverse inner rounded rect for an even-odd ring.
      const r = 22;
      ctx.moveTo(innerX + r, innerY);
      ctx.lineTo(innerX + r, innerY);
      ctx.arcTo(innerX + innerW, innerY, innerX + innerW, innerY + innerH, r);
      ctx.arcTo(innerX + innerW, innerY + innerH, innerX, innerY + innerH, r);
      ctx.arcTo(innerX, innerY + innerH, innerX, innerY, r);
      ctx.arcTo(innerX, innerY, innerX + innerW, innerY, r);
      ctx.closePath();
    }
    ctx.clip('evenodd');

    // V2: bubbling, glowing magma cells instead of a flat gradient.
    const pulse = 0.5 + 0.5 * Math.sin(time * 5.2);
    drawMagmaField(ctx, left - 24, top - 24, right - left + 48, bottom - top + 48, time);
    ctx.restore();

    // Glowing safe-zone edge.
    ctx.save();
    ctx.lineWidth = 7;
    ctx.strokeStyle = `rgba(255, 180, 70, ${0.65 + pulse * 0.25})`;
    ctx.shadowColor = 'rgba(255, 110, 30, 0.9)';

    roundRectPath(ctx, innerX, innerY, innerW, innerH, 22);
    ctx.stroke();
    ctx.restore();
  }

  /** Shrinking Sudden Death walls: steel bands closing inward. */
  drawClosingWalls(ctx: CanvasRenderingContext2D, outer: { x: number; y: number; w: number; h: number }, bounds: { left: number; right: number; top: number; bottom: number }, time: number): void {
    const inset = bounds.left - outer.x;
    if (inset <= 0.5) return;
    ctx.save();
    // Darken the closed-off outer band.
    ctx.beginPath();
    roundRectPath(ctx, outer.x, outer.y, outer.w, outer.h, 24);
    const r = 20;
    ctx.moveTo(bounds.left + r, bounds.top);
    ctx.arcTo(bounds.right, bounds.top, bounds.right, bounds.bottom, r);
    ctx.arcTo(bounds.right, bounds.bottom, bounds.left, bounds.bottom, r);
    ctx.arcTo(bounds.left, bounds.bottom, bounds.left, bounds.top, r);
    ctx.arcTo(bounds.left, bounds.top, bounds.right, bounds.top, r);
    ctx.closePath();
    ctx.clip('evenodd');
    ctx.fillStyle = 'rgba(12, 10, 16, 0.86)';
    ctx.fillRect(outer.x, outer.y, outer.w, outer.h);
    // Hazard stripes.
    ctx.strokeStyle = 'rgba(255, 205, 63, 0.28)';
    ctx.lineWidth = 18;
    for (let i = -outer.h; i < outer.w + outer.h; i += 64) {
      ctx.beginPath();
      ctx.moveTo(outer.x + i, outer.y);
      ctx.lineTo(outer.x + i - outer.h, outer.y + outer.h);
      ctx.stroke();
    }
    ctx.restore();

    ctx.save();
    const pulse = 0.6 + 0.4 * Math.sin(time * 7);
    ctx.lineWidth = 12;
    ctx.strokeStyle = `rgba(255, 70, 60, ${0.7 + pulse * 0.3})`;
    ctx.shadowColor = 'rgba(255, 60, 50, 0.9)';

    roundRectPath(ctx, bounds.left, bounds.top, bounds.right - bounds.left, bounds.bottom - bounds.top, 20);
    ctx.stroke();
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#ffe28a';

    ctx.stroke();
    ctx.restore();
  }
}

/* ------------------------------------------------------------------ */
/* Warm dark-wood tabletop + cutting-mat frame (Version 1 tabletop)    */
/* ------------------------------------------------------------------ */

function woodRandom(seed: number): () => number {
  let s = seed | 0;
  return () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/** Baked once onto the background cache: warm walnut planks, grain streaks, vignette and a
 *  stitched cutting-mat border that seats the board inside tight mobile margins. */
function drawTabletop(ctx: CanvasRenderingContext2D): void {
  const x0 = BG_OFFSET_X, y0 = BG_OFFSET_Y;
  ctx.fillStyle = '#2b1a12'; ctx.fillRect(x0, y0, BG_W, BG_H);
  const rnd = woodRandom(0x71ab1e);
  const planks = 6, ph = BG_H / planks;
  const tones = ['#3a2418', '#33200f', '#402a1b', '#2e1c12', '#3c2517', '#342013'];
  for (let p = 0; p < planks; p++) {
    const py = y0 + p * ph;
    ctx.fillStyle = tones[p % tones.length];
    ctx.fillRect(x0, py, BG_W, ph + 1);
    // Long wavy grain streaks.
    ctx.save();
    ctx.beginPath(); ctx.rect(x0, py, BG_W, ph); ctx.clip();
    for (let g = 0; g < 9; g++) {
      const gy = py + rnd() * ph;
      ctx.strokeStyle = g % 2 ? 'rgba(20,10,6,0.32)' : 'rgba(255,205,150,0.06)';
      ctx.lineWidth = 1 + rnd() * 2.2;
      ctx.beginPath();
      for (let x = x0 - 20; x <= x0 + BG_W + 20; x += 46) {
        const yy = gy + Math.sin(x * 0.011 + g * 1.7 + p) * 5 + (rnd() - 0.5) * 3;
        if (x === x0 - 20) ctx.moveTo(x, yy); else ctx.lineTo(x, yy);
      }
      ctx.stroke();
    }
    // Plank seam.
    ctx.strokeStyle = 'rgba(12,6,4,0.75)'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(x0, py + 1); ctx.lineTo(x0 + BG_W, py + 1); ctx.stroke();
    ctx.restore();
  }
  // Matte paper grain over the wood.
  const grain = paperGrainPattern(ctx);
  if (grain) { ctx.save(); ctx.fillStyle = grain; ctx.globalAlpha = .05; ctx.fillRect(x0, y0, BG_W, BG_H); ctx.restore(); }
  // Soft vignette toward the table edges.
  const vg = ctx.createRadialGradient(VIEW.W / 2, VIEW.H / 2, 430, VIEW.W / 2, VIEW.H / 2, 1120);
  vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(8,4,3,0.62)');
  ctx.fillStyle = vg; ctx.fillRect(x0, y0, BG_W, BG_H);

  // Cutting-mat inset ring around the board (deep green mat, cream ruler ticks).
  const pad = 14;
  const mx = ARENA.x - pad, my = ARENA.y - pad, mw = ARENA.w + pad * 2, mh = ARENA.h + pad * 2;
  ctx.save();
  ctx.fillStyle = '#22382d';
  ctx.beginPath(); ctx.roundRect(mx - 4, my - 4, mw + 8, mh + 8, 12); ctx.fill();
  ctx.strokeStyle = '#16241d'; ctx.lineWidth = 3; ctx.stroke();
  // Hard offset shadow under the mat (papercraft tabletop depth).
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.beginPath(); ctx.roundRect(mx + 3, my + 5, mw + 4, mh + 4, 12); ctx.fill();
  ctx.fillStyle = '#22382d';
  ctx.beginPath(); ctx.roundRect(mx - 4, my - 4, mw + 8, mh + 8, 12); ctx.fill();
  ctx.strokeStyle = '#16241d'; ctx.lineWidth = 3; ctx.stroke();
  // Ruler ticks along the mat border.
  ctx.strokeStyle = 'rgba(246,241,231,0.45)'; ctx.lineWidth = 1.5;
  for (let i = 0; i <= 30; i++) {
    const ty = my + (mh * i) / 30;
    const len = i % 5 === 0 ? 9 : 5;
    ctx.beginPath(); ctx.moveTo(mx - 3, ty); ctx.lineTo(mx - 3 + len, ty); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(mx + mw + 3, ty); ctx.lineTo(mx + mw + 3 - len, ty); ctx.stroke();
  }
  for (let i = 0; i <= 20; i++) {
    const tx = mx + (mw * i) / 20;
    const len = i % 5 === 0 ? 9 : 5;
    ctx.beginPath(); ctx.moveTo(tx, my - 3); ctx.lineTo(tx, my - 3 + len); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(tx, my + mh + 3); ctx.lineTo(tx, my + mh + 3 - len); ctx.stroke();
  }
  // Cream stitched inner seam framing the tiles.
  ctx.strokeStyle = 'rgba(246,241,231,0.35)'; ctx.lineWidth = 2;
  ctx.setLineDash([10, 7]);
  ctx.strokeRect(ARENA.x - 5, ARENA.y - 5, ARENA.w + 10, ARENA.h + 10);
  ctx.restore();
}

/* ------------------------------------------------------------------ */
/* V2 bubbling magma surface (shared by arena hazards + asset sheet)   */
/* ------------------------------------------------------------------ */

function magmaHash(n: number): number {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
}

/**
 * Draws an animated molten-magma field: dark basalt crust plates, glowing molten
 * cells that breathe, viscous bubbles that swell and pop with bright rings, and
 * rising embers. Deterministic for a given time so exports stay reproducible.
 */
export function drawMagmaField(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, time: number): void {
  if (w <= 2 || h <= 2) return;
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();

  // 1. Deep molten base with a slow heat shimmer.
  const base = ctx.createLinearGradient(x, y, x + w * 0.3, y + h);
  base.addColorStop(0, '#3a0c06');
  base.addColorStop(0.5, '#5c1407');
  base.addColorStop(1, '#2a0805');
  ctx.fillStyle = base;
  ctx.fillRect(x, y, w, h);

  const cell = 86;
  const cols = Math.ceil(w / cell) + 1;
  const rows = Math.ceil(h / cell) + 1;

  // 2. Glowing molten cells (radial hot spots) - the main lava body.
  for (let gy = 0; gy < rows; gy++) {
    for (let gx = 0; gx < cols; gx++) {
      const id = gx * 73.13 + gy * 191.7;
      const cx = x + gx * cell + (magmaHash(id) - 0.5) * cell * 0.55;
      const cy = y + gy * cell + (magmaHash(id + 5.1) - 0.5) * cell * 0.55;
      const breathe = 0.5 + 0.5 * Math.sin(time * (1.6 + magmaHash(id + 2.3) * 1.4) + magmaHash(id + 9.7) * 6.28);
      const r = cell * (0.48 + magmaHash(id + 3.7) * 0.22) + breathe * cell * 0.08;
      const heat = 0.72 + breathe * 0.28;
      const g = ctx.createRadialGradient(cx - r * 0.18, cy - r * 0.22, r * 0.08, cx, cy, r);
      g.addColorStop(0, `rgba(255, 236, 150, ${0.95 * heat})`);
      g.addColorStop(0.28, `rgba(255, 168, 44, ${0.92 * heat})`);
      g.addColorStop(0.62, `rgba(232, 78, 18, ${0.9 * heat})`);
      g.addColorStop(1, 'rgba(110, 22, 8, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.ellipse(cx, cy, r * 1.12, r * 0.92, magmaHash(id + 1.9) * 3.14, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // 3. Dark basalt crust plates floating on the melt with glowing cracked rims.
  for (let gy = 0; gy < rows; gy++) {
    for (let gx = 0; gx < cols; gx++) {
      const id = gx * 41.3 + gy * 113.9 + 17.4;
      if (magmaHash(id + 4.4) < 0.42) continue;
      const cx = x + (gx + 0.5) * cell + (magmaHash(id) - 0.5) * cell * 0.7;
      const cy = y + (gy + 0.5) * cell + (magmaHash(id + 1.3) - 0.5) * cell * 0.7;
      const pr = cell * (0.17 + magmaHash(id + 2.6) * 0.13);
      const drift = Math.sin(time * 0.7 + id) * 2.2;
      ctx.save();
      ctx.translate(cx + drift, cy);
      ctx.rotate(magmaHash(id + 6.1) * 6.28 + Math.sin(time * 0.35 + id) * 0.1);
      ctx.beginPath();
      const sides = 6;
      for (let s = 0; s < sides; s++) {
        const a = (s / sides) * Math.PI * 2;
        const rr = pr * (0.78 + magmaHash(id + s * 3.1) * 0.38);
        const px = Math.cos(a) * rr * 1.25;
        const py = Math.sin(a) * rr * 0.85;
        if (s === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      const cg = ctx.createLinearGradient(-pr, -pr, pr, pr);
      cg.addColorStop(0, '#3b1a12');
      cg.addColorStop(0.55, '#200d09');
      cg.addColorStop(1, '#120705');
      ctx.fillStyle = cg;
      ctx.fill();
      ctx.lineWidth = 2.6;
      ctx.strokeStyle = `rgba(255, 128, 38, ${0.5 + 0.3 * Math.sin(time * 2.6 + id)})`;
      ctx.shadowColor = 'rgba(255, 110, 30, 0.9)';

      ctx.stroke();

      // Hot crack across the plate.
      ctx.beginPath();
      ctx.moveTo(-pr * 0.55, -pr * 0.1);
      ctx.lineTo(-pr * 0.05, pr * 0.18);
      ctx.lineTo(pr * 0.52, -pr * 0.22);
      ctx.strokeStyle = `rgba(255, 190, 70, ${0.35 + 0.3 * Math.sin(time * 3.4 + id * 2)})`;
      ctx.lineWidth = 2;
      ctx.stroke();
      // Top-left rim highlight for a chunky 2.5D thickness.
      ctx.beginPath();
      ctx.arc(0, 0, pr * 0.88, Math.PI * 1.05, Math.PI * 1.62);
      ctx.strokeStyle = 'rgba(255, 205, 160, 0.22)';
      ctx.lineWidth = 2.4;
      ctx.stroke();
      ctx.restore();
    }
  }

  // 4. Bubbles that swell, dome-highlight, then pop with an expanding ring.
  const bubbleStep = 74;
  const bCols = Math.ceil(w / bubbleStep) + 1;
  const bRows = Math.ceil(h / bubbleStep) + 1;
  for (let gy = 0; gy < bRows; gy++) {
    for (let gx = 0; gx < bCols; gx++) {
      const id = gx * 57.7 + gy * 149.3 + 3.3;
      const seed = magmaHash(id);
      const speed = 0.55 + magmaHash(id + 1.1) * 0.75;
      const phase = (time * speed + seed) % 1;
      const bx = x + gx * bubbleStep + magmaHash(id + 2.2) * bubbleStep;
      const by = y + gy * bubbleStep + magmaHash(id + 3.4) * bubbleStep;
      const maxR = 9 + magmaHash(id + 4.8) * 13;
      if (phase < 0.72) {
        const k = phase / 0.72;
        const r = maxR * (0.25 + 0.75 * k);
        const wob = 1 + Math.sin(time * 9 + id) * 0.08 * k;
        // Shadow under the dome.
        ctx.beginPath();
        ctx.ellipse(bx + r * 0.18, by + r * 0.26, r * wob, r * 0.72 * wob, 0, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(60, 12, 4, 0.6)';
        ctx.fill();
        // Molten dome.
        const bg = ctx.createRadialGradient(bx - r * 0.32, by - r * 0.38, r * 0.08, bx, by, r);
        bg.addColorStop(0, '#fff4bd');
        bg.addColorStop(0.3, '#ffc04a');
        bg.addColorStop(0.72, '#f0601a');
        bg.addColorStop(1, '#8f2008');
        ctx.fillStyle = bg;
        ctx.beginPath();
        ctx.ellipse(bx, by, r * wob, r * 0.86 * wob, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.lineWidth = 2.2;
        ctx.strokeStyle = 'rgba(52, 12, 6, 0.85)';
        ctx.stroke();
        // Specular highlight arc.
        ctx.beginPath();
        ctx.ellipse(bx - r * 0.28, by - r * 0.32, r * 0.34, r * 0.22, -0.6, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(255, 255, 235, 0.85)';
        ctx.fill();
      } else {
        // Pop: expanding ring + ejected droplets.
        const k = (phase - 0.72) / 0.28;
        const r = maxR * (0.9 + k * 1.5);
        ctx.beginPath();
        ctx.arc(bx, by, r, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(255, 224, 140, ${(1 - k) * 0.9})`;
        ctx.lineWidth = 3.2 * (1 - k) + 0.6;
        ctx.stroke();
        for (let d = 0; d < 5; d++) {
          const a = magmaHash(id + d * 7.3) * 6.28;
          const dr = r * (0.9 + k * 0.5);
          ctx.beginPath();
          ctx.arc(bx + Math.cos(a) * dr, by + Math.sin(a) * dr * 0.8 - k * 12, 2.6 * (1 - k) + 0.8, 0, Math.PI * 2);
          ctx.fillStyle = `rgba(255, 196, 80, ${(1 - k) * 0.95})`;
          ctx.fill();
        }
      }
    }
  }

  // 5. Heat glow overlay + rising embers.
  const heat = ctx.createLinearGradient(x, y, x, y + h);
  heat.addColorStop(0, 'rgba(255, 150, 50, 0.16)');
  heat.addColorStop(0.5, 'rgba(255, 90, 20, 0.05)');
  heat.addColorStop(1, 'rgba(255, 170, 60, 0.18)');
  ctx.fillStyle = heat;
  ctx.fillRect(x, y, w, h);
  const embers = Math.max(10, Math.round((w * h) / 14000));
  for (let i = 0; i < embers; i++) {
    const phase = (time * (0.35 + (i % 5) * 0.08) + magmaHash(i * 3.71)) % 1;
    const ex = x + magmaHash(i * 9.13 + 1.7) * w;
    const ey = y + h - phase * 46 - magmaHash(i * 5.57) * h * 0.15;
    const ra = 1.6 + (i % 4) * 0.9;
    ctx.globalAlpha = 0.75 * (1 - phase);
    ctx.fillStyle = i % 3 === 0 ? '#ffe9a0' : '#ffab3a';
    ctx.beginPath();
    ctx.arc(ex, ey, ra, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

export { PALETTE };
