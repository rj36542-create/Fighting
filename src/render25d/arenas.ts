import { ARENA, VIEW } from '../config/layout';
import { ARENA_PALETTES, PALETTE } from '../config/palette';
import type { ArenaTheme } from '../fighters/types';
import { Rng } from '../physics/rng';
import { roundRectPath } from './text';

/** Background margin drawn around the logical canvas so camera moves never show blank space. */
export const BG_MARGIN = { x: 340, y: 220 } as const;
const BG_OFFSET_X = -BG_MARGIN.x;
const BG_OFFSET_Y = -BG_MARGIN.y;
const BG_W = VIEW.W + BG_MARGIN.x * 2;
const BG_H = VIEW.H + BG_MARGIN.y * 2;

function shade(hex: string, factor: number): string {
  const h = hex.replace('#', '');
  const full = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
  const num = parseInt(full, 16);
  const r = Math.max(0, Math.min(255, Math.round(((num >> 16) & 255) * factor)));
  const g = Math.max(0, Math.min(255, Math.round(((num >> 8) & 255) * factor)));
  const b = Math.max(0, Math.min(255, Math.round((num & 255) * factor)));
  return `rgb(${r},${g},${b})`;
}

/**
 * Procedural tabletop diorama arenas: a dark wooden table with a framed,
 * textured game board inset. Four themes: Wood, Stone, Lava, Ice.
 */
export class ArenaArt {
  readonly theme: ArenaTheme;
  private bg: HTMLCanvasElement | null = null;
  private readonly rng: Rng;

  constructor(theme: ArenaTheme, seed = 1) {
    this.theme = theme;
    this.rng = new Rng((seed ^ 0xa11ce) >>> 0);
  }

  private ensureBackground(): HTMLCanvasElement | null {
    if (this.bg) return this.bg;
    if (typeof document === 'undefined') return null;
    const c = document.createElement('canvas');
    c.width = BG_W;
    c.height = BG_H;
    const ctx = c.getContext('2d');
    if (!ctx) return null;
    ctx.translate(-BG_OFFSET_X, -BG_OFFSET_Y);

    this.paintTable(ctx);
    this.paintBoardFrame(ctx);
    this.paintFloor(ctx);
    this.bg = c;
    return c;
  }

  /* --------------------------- table --------------------------- */

  private paintTable(ctx: CanvasRenderingContext2D): void {
    const x0 = BG_OFFSET_X;
    const y0 = BG_OFFSET_Y;
    // Base walnut surface.
    const g = ctx.createLinearGradient(x0, y0, x0 + BG_W, y0 + BG_H);
    g.addColorStop(0, '#3a2417');
    g.addColorStop(0.45, '#2c1a11');
    g.addColorStop(1, '#1a0f0a');
    ctx.fillStyle = g;
    ctx.fillRect(x0, y0, BG_W, BG_H);

    // Horizontal planks with soft grain.
    const plankH = 150;
    for (let y = y0; y < y0 + BG_H; y += plankH) {
      const row = Math.floor((y - y0) / plankH);
      const tone = 0.9 + ((row * 37) % 17) / 100;
      ctx.fillStyle = `rgba(${Math.round(70 * tone)}, ${Math.round(42 * tone)}, ${Math.round(26 * tone)}, 0.55)`;
      ctx.fillRect(x0, y, BG_W, plankH - 3);
      ctx.fillStyle = 'rgba(8, 5, 3, 0.5)';
      ctx.fillRect(x0, y + plankH - 3, BG_W, 3);
      // Grain streaks
      ctx.strokeStyle = 'rgba(20, 10, 6, 0.22)';
      for (let s = 0; s < 9; s++) {
        const gy = y + 12 + this.rng.next() * (plankH - 30);
        ctx.lineWidth = 1 + this.rng.next() * 1.5;
        ctx.beginPath();
        const gx0 = x0 + this.rng.next() * BG_W * 0.6;
        const len = 200 + this.rng.next() * 700;
        ctx.moveTo(gx0, gy);
        ctx.bezierCurveTo(gx0 + len * 0.3, gy + this.rng.range(-6, 6), gx0 + len * 0.6, gy + this.rng.range(-6, 6), gx0 + len, gy);
        ctx.stroke();
      }
    }

    // Warm spotlight from the top + vignette.
    const spot = ctx.createRadialGradient(VIEW.W / 2, 620, 120, VIEW.W / 2, 900, 1300);
    spot.addColorStop(0, 'rgba(255, 190, 110, 0.17)');
    spot.addColorStop(0.5, 'rgba(255, 160, 80, 0.05)');
    spot.addColorStop(1, 'rgba(0, 0, 0, 0.5)');
    ctx.fillStyle = spot;
    ctx.fillRect(x0, y0, BG_W, BG_H);

    // Table props outside the board: poker chips + dice in the corners.
    this.drawChip(ctx, 70, 1660, 34, '#e0483f', '#fff1d6');
    this.drawChip(ctx, 118, 1700, 30, '#2f8fd6', '#fff1d6');
    this.drawChip(ctx, 62, 1722, 28, '#f0b429', '#3a2417');
    this.drawDie(ctx, 968, 1672, 36, 0.28);
    this.drawDie(ctx, 1002, 118, 30, -0.4);
    this.drawChip(ctx, 994, 160, 28, '#3fae6d', '#fff1d6');
  }

  private drawChip(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string, stripe: string): void {
    ctx.save();
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.beginPath();
    ctx.ellipse(x, y + r * 0.45, r * 1.04, r * 0.6, 0, 0, Math.PI * 2);
    ctx.fill();
    for (let i = 0; i < 3; i++) {
      const cy = y - i * 5;
      ctx.beginPath();
      ctx.ellipse(x, cy, r, r * 0.82, 0, 0, Math.PI * 2);
      ctx.fillStyle = i === 2 ? color : shade(color, 0.72);
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = 'rgba(15,12,10,0.55)';
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.ellipse(x, y - 10, r * 0.72, r * 0.58, 0, 0, Math.PI * 2);
    ctx.lineWidth = 3;
    ctx.setLineDash([r * 0.34, r * 0.3]);
    ctx.strokeStyle = stripe;
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.ellipse(x, y - 10, r * 0.36, r * 0.29, 0, 0, Math.PI * 2);
    ctx.fillStyle = shade(color, 0.8);
    ctx.fill();
    ctx.restore();
  }

  private drawDie(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, rot: number): void {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    ctx.fillStyle = 'rgba(0,0,0,0.4)';
    roundRectPath(ctx, -s / 2 + 4, -s / 2 + 8, s, s, s * 0.22);
    ctx.fill();
    ctx.fillStyle = '#f6ead2';
    roundRectPath(ctx, -s / 2, -s / 2, s, s, s * 0.22);
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#2a1a12';
    ctx.stroke();
    ctx.fillStyle = '#2a1a12';
    const p = s * 0.24;
    for (const [dx, dy] of [
      [-p, -p],
      [p, p],
      [p, -p],
      [-p, p],
      [0, 0],
    ]) {
      ctx.beginPath();
      ctx.arc(dx, dy, s * 0.075, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  /* --------------------------- board frame --------------------------- */

  private paintBoardFrame(ctx: CanvasRenderingContext2D): void {
    const { x, y, w, h } = ARENA;
    ctx.save();
    // Deep drop shadow on the table.
    ctx.fillStyle = 'rgba(0,0,0,0.5)';
    roundRectPath(ctx, x - 6, y + 14, w + 28, h + 26, 46);
    ctx.fill();
    // Outer wooden frame.
    const frame = ctx.createLinearGradient(x, y, x + w, y + h);
    frame.addColorStop(0, '#5a3a24');
    frame.addColorStop(0.5, '#3a2416');
    frame.addColorStop(1, '#24150d');
    ctx.fillStyle = frame;
    roundRectPath(ctx, x - 26, y - 26, w + 52, h + 52, 44);
    ctx.fill();
    ctx.lineWidth = 5;
    ctx.strokeStyle = '#120b07';
    ctx.stroke();
    // Top bevel highlight.
    ctx.lineWidth = 4;
    ctx.strokeStyle = 'rgba(255, 205, 140, 0.35)';
    roundRectPath(ctx, x - 20, y - 20, w + 40, h + 40, 38);
    ctx.stroke();
    // Inner lip.
    ctx.fillStyle = '#0f0a07';
    roundRectPath(ctx, x - 8, y - 8, w + 16, h + 16, 30);
    ctx.fill();
    ctx.restore();
  }

  /* ----------------------------- floors ----------------------------- */

  private paintFloor(ctx: CanvasRenderingContext2D): void {
    const { x, y, w, h } = ARENA;
    ctx.save();
    roundRectPath(ctx, x, y, w, h, 24);
    ctx.clip();
    switch (this.theme) {
      case 'wood':
        this.paintWoodFloor(ctx, x, y, w, h);
        break;
      case 'stone':
        this.paintStoneFloor(ctx, x, y, w, h);
        break;
      case 'lava':
        this.paintLavaFloor(ctx, x, y, w, h);
        break;
      case 'ice':
        this.paintIceFloor(ctx, x, y, w, h);
        break;
    }
    // Inner shadow + vignette for tabletop depth.
    const inner = ctx.createRadialGradient(x + w / 2, y + h / 2, w * 0.25, x + w / 2, y + h / 2, w * 0.72);
    inner.addColorStop(0, 'rgba(0,0,0,0)');
    inner.addColorStop(1, 'rgba(8, 6, 12, 0.42)');
    ctx.fillStyle = inner;
    ctx.fillRect(x, y, w, h);
    // Painted centre ring emblem.
    this.paintCentreEmblem(ctx, x + w / 2, y + h / 2, 118);
    ctx.restore();

    // Floor edge highlight.
    ctx.save();
    roundRectPath(ctx, x, y, w, h, 24);
    ctx.lineWidth = 4;
    ctx.strokeStyle = 'rgba(255,255,255,0.14)';
    ctx.stroke();
    ctx.restore();
  }

  private paintCentreEmblem(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number): void {
    ctx.save();
    ctx.globalAlpha = 0.16;
    ctx.strokeStyle = '#fff3d6';
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.72, 0, Math.PI * 2);
    ctx.stroke();
    // Crossed blades glyph.
    ctx.lineCap = 'round';
    ctx.lineWidth = 12;
    ctx.beginPath();
    ctx.moveTo(cx - r * 0.36, cy + r * 0.36);
    ctx.lineTo(cx + r * 0.36, cy - r * 0.36);
    ctx.moveTo(cx + r * 0.36, cy + r * 0.36);
    ctx.lineTo(cx - r * 0.36, cy - r * 0.36);
    ctx.stroke();
    ctx.restore();
  }

  private paintWoodFloor(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number): void {
    const pal = ARENA_PALETTES.wood;
    const plank = 108;
    for (let i = 0, py = y; py < y + h; py += plank, i++) {
      const t = 0.9 + ((i * 7) % 5) * 0.045;
      ctx.fillStyle = shade(pal.base, t);
      ctx.fillRect(x, py, w, plank);
      // End joints (brick pattern)
      const shift = i % 2 === 0 ? 0 : 160;
      ctx.strokeStyle = 'rgba(45, 24, 10, 0.5)';
      ctx.lineWidth = 4;
      for (let jx = x - shift; jx < x + w + 200; jx += 320) {
        ctx.beginPath();
        ctx.moveTo(jx, py);
        ctx.lineTo(jx, py + plank);
        ctx.stroke();
      }
      ctx.strokeStyle = 'rgba(50, 27, 12, 0.55)';
      ctx.beginPath();
      ctx.moveTo(x, py + plank);
      ctx.lineTo(x + w, py + plank);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255, 220, 170, 0.14)';
      ctx.beginPath();
      ctx.moveTo(x, py + 3);
      ctx.lineTo(x + w, py + 3);
      ctx.stroke();
      // Grain curves
      for (let g = 0; g < 6; g++) {
        ctx.strokeStyle = 'rgba(90, 50, 22, 0.24)';
        ctx.lineWidth = 2;
        const gy = py + 14 + this.rng.next() * (plank - 28);
        const gx = x + this.rng.next() * w;
        const len = 80 + this.rng.next() * 240;
        ctx.beginPath();
        ctx.moveTo(gx, gy);
        ctx.quadraticCurveTo(gx + len * 0.5, gy + this.rng.range(-8, 8), gx + len, gy);
        ctx.stroke();
      }
    }
    // Nail heads at joints.
    for (let i = 0, py = y; py < y + h; py += plank, i++) {
      const shift = i % 2 === 0 ? 0 : 160;
      for (let jx = x - shift; jx < x + w + 200; jx += 320) {
        if (jx < x + 10 || jx > x + w - 10) continue;
        for (const dy of [18, plank - 18]) {
          ctx.fillStyle = 'rgba(40, 26, 18, 0.55)';
          ctx.beginPath();
          ctx.arc(jx + 14, py + dy, 4, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
  }

  private paintStoneFloor(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number): void {
    const pal = ARENA_PALETTES.stone;
    const tile = 162;
    const rows = Math.ceil(h / tile);
    const cols = Math.ceil(w / tile);
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const tx = x + c * tile;
        const ty = y + r * tile;
        const tone = 0.86 + this.rng.next() * 0.24;
        ctx.fillStyle = shade(pal.base, tone);
        ctx.fillRect(tx, ty, tile, tile);
        // Bevel: light top-left, dark bottom-right.
        ctx.fillStyle = 'rgba(255,255,255,0.13)';
        ctx.fillRect(tx, ty, tile, 5);
        ctx.fillRect(tx, ty, 5, tile);
        ctx.fillStyle = 'rgba(10,14,22,0.34)';
        ctx.fillRect(tx, ty + tile - 7, tile, 7);
        ctx.fillRect(tx + tile - 7, ty, 7, tile);
        ctx.strokeStyle = 'rgba(18, 22, 32, 0.6)';
        ctx.lineWidth = 3;
        ctx.strokeRect(tx, ty, tile, tile);
        // Speckles & cracks.
        for (let s = 0; s < 5; s++) {
          ctx.fillStyle = `rgba(20, 26, 38, ${0.06 + this.rng.next() * 0.08})`;
          ctx.beginPath();
          ctx.arc(tx + 16 + this.rng.next() * (tile - 32), ty + 16 + this.rng.next() * (tile - 32), 2 + this.rng.next() * 5, 0, Math.PI * 2);
          ctx.fill();
        }
        if (this.rng.chance(0.22)) {
          ctx.strokeStyle = 'rgba(20, 24, 34, 0.4)';
          ctx.lineWidth = 2.5;
          let px = tx + this.rng.next() * tile;
          let py = ty + this.rng.next() * tile;
          ctx.beginPath();
          ctx.moveTo(px, py);
          for (let k = 0; k < 3; k++) {
            px += this.rng.range(-26, 26);
            py += this.rng.range(-22, 22);
            ctx.lineTo(px, py);
          }
          ctx.stroke();
        }
      }
    }
    // Cool spotlight tint.
    const tint = ctx.createLinearGradient(x, y, x + w, y + h);
    tint.addColorStop(0, 'rgba(190, 215, 255, 0.12)');
    tint.addColorStop(1, 'rgba(20, 30, 60, 0.2)');
    ctx.fillStyle = tint;
    ctx.fillRect(x, y, w, h);
  }

  private paintLavaFloor(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number): void {
    const pal = ARENA_PALETTES.lava;
    const tile = 162;
    const rows = Math.ceil(h / tile);
    const cols = Math.ceil(w / tile);
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const tx = x + c * tile;
        const ty = y + r * tile;
        ctx.fillStyle = shade(pal.base, 0.85 + this.rng.next() * 0.3);
        ctx.fillRect(tx, ty, tile, tile);
        ctx.fillStyle = 'rgba(255, 140, 60, 0.1)';
        ctx.fillRect(tx, ty, tile, 4);
        ctx.fillRect(tx, ty, 4, tile);
        ctx.strokeStyle = 'rgba(12, 8, 10, 0.8)';
        ctx.lineWidth = 4;
        ctx.strokeRect(tx, ty, tile, tile);
        // Glowing crack network inside some tiles.
        if (this.rng.chance(0.55)) {
          let px = tx + this.rng.next() * tile;
          let py = ty + this.rng.next() * tile;
          ctx.lineCap = 'round';
          ctx.strokeStyle = 'rgba(255, 122, 47, 0.55)';
          ctx.lineWidth = 6;
          ctx.beginPath();
          ctx.moveTo(px, py);
          for (let k = 0; k < 4; k++) {
            px += this.rng.range(-40, 40);
            py += this.rng.range(-40, 40);
            ctx.lineTo(px, py);
          }
          ctx.stroke();
          ctx.strokeStyle = 'rgba(255, 230, 140, 0.8)';
          ctx.lineWidth = 2;
          ctx.stroke();
        }
      }
    }
    // Basalt darkening + warm glow from the centre.
    const glow = ctx.createRadialGradient(x + w / 2, y + h / 2, 60, x + w / 2, y + h / 2, w * 0.7);
    glow.addColorStop(0, 'rgba(255, 120, 40, 0.2)');
    glow.addColorStop(0.6, 'rgba(120, 30, 10, 0.06)');
    glow.addColorStop(1, 'rgba(10, 6, 8, 0.5)');
    ctx.fillStyle = glow;
    ctx.fillRect(x, y, w, h);
  }

  private paintIceFloor(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number): void {
    const pal = ARENA_PALETTES.ice;
    const g = ctx.createLinearGradient(x, y, x + w, y + h);
    g.addColorStop(0, '#d9f4fd');
    g.addColorStop(0.5, pal.base);
    g.addColorStop(1, '#8cc9e0');
    ctx.fillStyle = g;
    ctx.fillRect(x, y, w, h);
    // Ice slabs.
    const slabW = 240;
    const slabH = 210;
    for (let r = 0; r * slabH < h; r++) {
      for (let c = 0; c * slabW < w; c++) {
        const sx = x + c * slabW + (r % 2 === 0 ? 0 : -slabW / 2);
        const sy = y + r * slabH;
        ctx.fillStyle = `rgba(255,255,255,${0.06 + this.rng.next() * 0.1})`;
        ctx.fillRect(sx, sy, slabW, slabH);
        ctx.strokeStyle = 'rgba(80, 150, 185, 0.45)';
        ctx.lineWidth = 4;
        ctx.strokeRect(sx, sy, slabW, slabH);
        ctx.strokeStyle = 'rgba(255,255,255,0.55)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(sx + 8, sy + 8);
        ctx.lineTo(sx + slabW - 40, sy + 8);
        ctx.stroke();
      }
    }
    // Frost cracks.
    for (let i = 0; i < 14; i++) {
      let px = x + this.rng.next() * w;
      let py = y + this.rng.next() * h;
      ctx.strokeStyle = 'rgba(255,255,255,0.6)';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(px, py);
      for (let k = 0; k < 5; k++) {
        px += this.rng.range(-48, 48);
        py += this.rng.range(-36, 36);
        ctx.lineTo(px, py);
      }
      ctx.stroke();
    }
    // Snow drifts in corners.
    for (const [sx, sy] of [
      [x + 40, y + 50],
      [x + w - 60, y + 130],
      [x + 80, y + h - 50],
      [x + w - 120, y + h - 90],
    ]) {
      const sg = ctx.createRadialGradient(sx, sy, 4, sx, sy, 120);
      sg.addColorStop(0, 'rgba(255,255,255,0.8)');
      sg.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = sg;
      ctx.beginPath();
      ctx.ellipse(sx, sy, 110, 70, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  /* --------------------------- dynamic --------------------------- */

  drawBackground(ctx: CanvasRenderingContext2D): void {
    const bg = this.ensureBackground();
    if (!bg) return;
    ctx.drawImage(bg, BG_OFFSET_X, BG_OFFSET_Y);
    ctx.save();
    // Subtle animated lamp flicker for warmth.
    ctx.restore();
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
    ctx.shadowBlur = 22;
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
    ctx.shadowBlur = 26;
    roundRectPath(ctx, bounds.left, bounds.top, bounds.right - bounds.left, bounds.bottom - bounds.top, 20);
    ctx.stroke();
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#ffe28a';
    ctx.shadowBlur = 10;
    ctx.stroke();
    ctx.restore();
  }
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
      ctx.shadowBlur = 8;
      ctx.stroke();
      ctx.shadowBlur = 0;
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
