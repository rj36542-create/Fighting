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

  /** Lava hazard zones occupying the outer band of the arena. */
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

    // Burning gradient.
    const pulse = 0.5 + 0.5 * Math.sin(time * 5.2);
    const g = ctx.createLinearGradient(left, top, left, bottom);
    g.addColorStop(0, `rgba(255, ${Math.round(90 + pulse * 40)}, 24, 0.78)`);
    g.addColorStop(0.5, 'rgba(214, 52, 16, 0.72)');
    g.addColorStop(1, `rgba(255, ${Math.round(120 + pulse * 30)}, 30, 0.8)`);
    ctx.fillStyle = g;
    ctx.fillRect(left - 20, top - 20, right - left + 40, bottom - top + 40);

    // Dark crust blotches.
    ctx.fillStyle = 'rgba(40, 12, 8, 0.45)';
    for (let i = 0; i < 34; i++) {
      const bx = left + ((i * 137.5) % (right - left));
      const by = top + ((i * 83.3 + 40) % (bottom - top));
      const rr = 10 + ((i * 7) % 16);
      ctx.beginPath();
      ctx.ellipse(bx, by, rr * 1.5, rr, i, 0, Math.PI * 2);
      ctx.fill();
    }
    // Rising embers/bubbles.
    for (let i = 0; i < 26; i++) {
      const phase = (time * (0.5 + (i % 5) * 0.11) + i * 0.37) % 1;
      const bx = left + ((i * 197.3) % (right - left));
      const by = bottom - ((i * 71.9) % (bottom - top)) - phase * 20;
      const ra = 3 + (i % 4) * 1.6;
      ctx.fillStyle = `rgba(255, 224, 130, ${0.7 * (1 - phase)})`;
      ctx.beginPath();
      ctx.arc(bx, by, ra, 0, Math.PI * 2);
      ctx.fill();
    }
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

export { PALETTE };
