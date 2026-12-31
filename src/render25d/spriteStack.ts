import { PALETTE } from '../config/palette';
import type { Archetype } from '../fighters/types';
import type { Beam, FighterBody, Pillar, Projectile } from '../physics/engine';
import type { CrateState } from '../physics/escalation';
import { fontString, roundRectPath, drawText } from './text';
import { drawWeaponArt } from './weaponArt';

const INK = PALETTE.ink;
const LAYER_STEP = 2.6;
export const PUCK_LAYERS = 8;

function hexToRgb(hex: string): [number, number, number] {
  const h = hex.replace('#', '');
  const full = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
  const n = parseInt(full, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function shade(hex: string, factor: number): string {
  const [r, g, b] = hexToRgb(hex);
  return `rgb(${Math.min(255, Math.round(r * factor))}, ${Math.min(255, Math.round(g * factor))}, ${Math.min(255, Math.round(b * factor))})`;
}

function rgba(hex: string, alpha: number): string {
  const [r, g, b] = hexToRgb(hex);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

/* ------------------------------------------------------------------ */
/* Grounded contact shadow + 8-layer 2.5D puck                         */
/* ------------------------------------------------------------------ */

export function drawContactShadow(ctx: CanvasRenderingContext2D, x: number, y: number, radius: number, alpha = 1): void {
  ctx.save();
  ctx.fillStyle = `rgba(12, 16, 26, ${0.42 * alpha})`;
  ctx.beginPath();
  ctx.ellipse(x, y + radius * 0.66, radius * 1.08, radius * 0.52, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = `rgba(12, 16, 26, ${0.22 * alpha})`;
  ctx.beginPath();
  ctx.ellipse(x, y + radius * 0.62, radius * 1.3, radius * 0.64, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

export interface PuckOptions {
  flash?: boolean;
  layers?: number;
  alpha?: number;
  emblem?: Archetype | null;
  rotation?: number;
  facingAngle?: number | null;
  glow?: string | null;
}

/**
 * Tactile V3 2.5D puck: 8 stacked offset layers (y - layerIndex * 2.6px),
 * dark extruded side walls, metallic bezel rim, glowing core emblem,
 * directional facing visor/arrow and a grounded contact shadow.
 */
export function drawPuck(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  color: string,
  accent: string,
  opts: PuckOptions = {},
): void {
  const layers = opts.layers ?? PUCK_LAYERS;
  const alpha = opts.alpha ?? 1;
  ctx.save();
  ctx.globalAlpha *= alpha;

  // Grounded shadow first (sits on the arena floor under the stack).
  drawContactShadow(ctx, x, y, radius);

  // Optional glow halo (buffs / power moments).
  if (opts.glow) {
    const g = ctx.createRadialGradient(x, y - 4, radius * 0.6, x, y - 4, radius * 1.95);
    g.addColorStop(0, rgba(opts.glow, 0.55));
    g.addColorStop(1, rgba(opts.glow, 0));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y - 4, radius * 1.95, 0, Math.PI * 2);
    ctx.fill();
  }

  // Side walls: bottom (darkest) to just below the top face.
  for (let i = layers - 1; i >= 1; i--) {
    const cy = y + i * LAYER_STEP * 0.45 - (layers - 1) * LAYER_STEP * 0.22;
    const drawY = y - i * LAYER_STEP * 0.85;
    void cy;
    const t = 1 - i / (layers - 1);
    const factor = 0.42 + 0.36 * t;
    ctx.beginPath();
    ctx.arc(x, drawY, radius, 0, Math.PI * 2);
    ctx.fillStyle = opts.flash && i <= 2 ? '#f4f7ff' : shade(color, factor);
    ctx.fill();
    // Thin side sheen on the upper-left.
    ctx.beginPath();
    ctx.arc(x, drawY, radius - 2.5, Math.PI * 1.05, Math.PI * 1.55);
    ctx.strokeStyle = `rgba(255,255,255,${0.08 + t * 0.12})`;
    ctx.lineWidth = 2.2;
    ctx.stroke();
    // Grounding ink rim.
    ctx.beginPath();
    ctx.arc(x, drawY, radius, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(10, 13, 20, 0.48)';
    ctx.lineWidth = 2.4;
    ctx.stroke();
  }

  // Top face.
  const topY = y - (layers - 1) * LAYER_STEP * 0.85;
  ctx.beginPath();
  ctx.arc(x, topY, radius, 0, Math.PI * 2);
  if (opts.flash) {
    ctx.fillStyle = '#ffffff';
    ctx.fill();
  } else {
    const grad = ctx.createRadialGradient(x - radius * 0.34, topY - radius * 0.4, radius * 0.08, x, topY, radius * 1.08);
    grad.addColorStop(0, shade(accent, 1.06));
    grad.addColorStop(0.42, color);
    grad.addColorStop(1, shade(color, 0.72));
    ctx.fillStyle = grad;
    ctx.fill();
  }
  ctx.lineWidth = Math.max(3.5, radius * 0.12);
  ctx.strokeStyle = opts.flash ? '#ffffff' : INK;
  ctx.stroke();

  if (!opts.flash) {
    // Metallic outer bezel rim.
    ctx.beginPath();
    ctx.arc(x, topY, radius * 0.88, 0, Math.PI * 2);
    const rimGrad = ctx.createLinearGradient(x - radius, topY - radius, x + radius, topY + radius);
    rimGrad.addColorStop(0, 'rgba(255, 255, 255, 0.72)');
    rimGrad.addColorStop(0.5, 'rgba(203, 213, 225, 0.38)');
    rimGrad.addColorStop(1, 'rgba(30, 41, 59, 0.55)');
    ctx.strokeStyle = rimGrad;
    ctx.lineWidth = Math.max(2.6, radius * 0.09);
    ctx.stroke();

    // Top-edge specular glint.
    ctx.beginPath();
    ctx.arc(x, topY, radius - radius * 0.14, Math.PI * 1.05, Math.PI * 1.62);
    ctx.strokeStyle = 'rgba(255,255,255,0.65)';
    ctx.lineWidth = Math.max(2.2, radius * 0.075);
    ctx.lineCap = 'round';
    ctx.stroke();

    // Glowing inner core housing.
    ctx.beginPath();
    ctx.arc(x, topY, radius * 0.64, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(15, 20, 34, 0.42)';
    ctx.fill();
    ctx.lineWidth = Math.max(2, radius * 0.06);
    ctx.strokeStyle = rgba(accent, 0.72);
    ctx.stroke();

    // Directional facing visor / arrow on the outer rim.
    if (opts.facingAngle !== null && opts.facingAngle !== undefined) {
      ctx.save();
      ctx.translate(x, topY);
      ctx.rotate(opts.facingAngle);
      const vr = radius * 0.96;
      // Glowing visor wedge + crisp directional chevron.
      ctx.beginPath();
      ctx.moveTo(vr + radius * 0.32, 0);
      ctx.lineTo(vr - radius * 0.16, -radius * 0.28);
      ctx.lineTo(vr - radius * 0.04, 0);
      ctx.lineTo(vr - radius * 0.16, radius * 0.28);
      ctx.closePath();
      ctx.fillStyle = '#ffcf3f';
      ctx.fill();
      ctx.lineWidth = Math.max(2.4, radius * 0.07);
      ctx.strokeStyle = INK;
      ctx.lineJoin = 'round';
      ctx.stroke();
      // Visor core eye gleam.
      ctx.beginPath();
      ctx.arc(vr - radius * 0.02, 0, Math.max(2.2, radius * 0.07), 0, Math.PI * 2);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      ctx.restore();
    }

    if (opts.emblem) {
      ctx.save();
      ctx.translate(x, topY);
      ctx.rotate(opts.rotation ?? 0);
      ctx.shadowBlur = 0;
      drawEmblem(ctx, opts.emblem, 0, 0, radius * 0.44, '#ffffff', accent);
      ctx.restore();
    }
  }
  ctx.restore();
}

/* ------------------------------------------------------------------ */
/* Vector emblems (distinct icon per fighter)                          */
/* ------------------------------------------------------------------ */

export function drawEmblem(
  ctx: CanvasRenderingContext2D,
  archetype: Archetype,
  cx: number,
  cy: number,
  r: number,
  ink: string = INK,
  shine: string = '#ffffff',
): void {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.strokeStyle = ink;
  ctx.fillStyle = ink;
  const lw = r * 0.36;
  ctx.lineWidth = lw;
  switch (archetype) {
    case 'sword': {
      ctx.beginPath();
      ctx.moveTo(-r * 0.78, r * 0.78);
      ctx.lineTo(r * 0.72, -r * 0.78);
      ctx.stroke();
      ctx.lineWidth = lw * 0.8;
      ctx.beginPath();
      ctx.moveTo(-r * 0.28, -r * 0.42);
      ctx.lineTo(r * 0.36, r * 0.22);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(-r * 0.78, r * 0.78, lw * 0.6, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'dagger': {
      for (const s of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(s * r * 0.75, -r * 0.75);
        ctx.lineTo(-s * r * 0.35, r * 0.3);
        ctx.lineTo(-s * r * 0.62, r * 0.62);
        ctx.lineTo(-s * r * 0.3, r * 0.35);
        ctx.lineTo(s * r * 0.75, -r * 0.75);
        ctx.fill();
      }
      break;
    }
    case 'hammer': {
      ctx.save();
      ctx.rotate(-0.5);
      ctx.lineWidth = lw * 0.9;
      ctx.beginPath();
      ctx.moveTo(-r * 0.75, r * 0.82);
      ctx.lineTo(r * 0.28, -r * 0.3);
      ctx.stroke();
      ctx.beginPath();
      roundRectPath(ctx, -r * 0.28, -r * 0.95, r * 1.15, r * 0.62, r * 0.18);
      ctx.fill();
      ctx.restore();
      break;
    }
    case 'bow': {
      ctx.lineWidth = lw * 0.85;
      ctx.beginPath();
      ctx.arc(-r * 0.25, 0, r * 0.95, -1.05, 1.05);
      ctx.stroke();
      ctx.lineWidth = lw * 0.4;
      ctx.beginPath();
      ctx.moveTo(-r * 0.25 + Math.cos(-1.05) * r * 0.95, Math.sin(-1.05) * r * 0.95);
      ctx.lineTo(-r * 0.25 + Math.cos(1.05) * r * 0.95, Math.sin(1.05) * r * 0.95);
      ctx.stroke();
      ctx.lineWidth = lw * 0.5;
      ctx.beginPath();
      ctx.moveTo(-r * 0.7, 0);
      ctx.lineTo(r * 0.82, 0);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(r * 0.85, 0);
      ctx.lineTo(r * 0.42, -r * 0.28);
      ctx.lineTo(r * 0.42, r * 0.28);
      ctx.closePath();
      ctx.fill();
      break;
    }
    case 'clone': {
      ctx.beginPath();
      ctx.arc(-r * 0.42, r * 0.26, r * 0.42, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(r * 0.46, r * 0.32, r * 0.36, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(r * 0.02, -r * 0.46, r * 0.42, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = shine;
      ctx.beginPath();
      ctx.arc(-r * 0.52, r * 0.16, r * 0.1, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'shield': {
      ctx.beginPath();
      ctx.moveTo(0, -r * 0.86);
      ctx.lineTo(r * 0.72, -r * 0.5);
      ctx.lineTo(r * 0.62, r * 0.32);
      ctx.lineTo(0, r * 0.9);
      ctx.lineTo(-r * 0.62, r * 0.32);
      ctx.lineTo(-r * 0.72, -r * 0.5);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = shine;
      ctx.lineWidth = lw * 0.38;
      ctx.beginPath();
      ctx.moveTo(0, -r * 0.56);
      ctx.lineTo(0, r * 0.56);
      ctx.stroke();
      break;
    }
    case 'boomerang': {
      ctx.lineWidth = lw * 1.05;
      ctx.beginPath();
      ctx.moveTo(-r * 0.72, -r * 0.2);
      ctx.quadraticCurveTo(r * 0.05, r * 0.75, r * 0.78, -r * 0.42);
      ctx.stroke();
      break;
    }
    case 'laser': {
      ctx.save();
      ctx.rotate(0.2);
      ctx.beginPath();
      ctx.moveTo(0, -r * 0.92);
      ctx.lineTo(r * 0.6, 0);
      ctx.lineTo(0, r * 0.92);
      ctx.lineTo(-r * 0.6, 0);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = shine;
      ctx.lineWidth = lw * 0.36;
      ctx.beginPath();
      ctx.moveTo(0, -r * 0.55);
      ctx.lineTo(r * 0.32, 0);
      ctx.lineTo(0, r * 0.55);
      ctx.stroke();
      ctx.restore();
      break;
    }
    case 'magnet': {
      ctx.lineWidth = lw * 1.25;
      ctx.beginPath();
      ctx.arc(0, -r * 0.05, r * 0.56, Math.PI, 0, true);
      ctx.moveTo(-r * 0.56, -r * 0.05);
      ctx.lineTo(-r * 0.56, r * 0.72);
      ctx.moveTo(r * 0.56, -r * 0.05);
      ctx.lineTo(r * 0.56, r * 0.72);
      ctx.stroke();
      ctx.fillStyle = shine;
      ctx.fillRect(-r * 0.76, r * 0.46, r * 0.4, r * 0.3);
      ctx.fillRect(r * 0.36, r * 0.46, r * 0.4, r * 0.3);
      break;
    }
    case 'poison': {
      ctx.beginPath();
      ctx.moveTo(0, -r * 0.92);
      ctx.bezierCurveTo(r * 0.72, -r * 0.05, r * 0.62, r * 0.86, 0, r * 0.86);
      ctx.bezierCurveTo(-r * 0.62, r * 0.86, -r * 0.72, -r * 0.05, 0, -r * 0.92);
      ctx.fill();
      ctx.fillStyle = shine;
      ctx.beginPath();
      ctx.arc(-r * 0.2, r * 0.22, r * 0.16, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(r * 0.68, -r * 0.52, r * 0.14, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'vampire': {
      // Crescent moon + fang.
      ctx.beginPath();
      ctx.arc(-r * 0.1, 0, r * 0.82, 0.5, Math.PI * 2 - 0.5, false);
      ctx.arc(r * 0.26, 0, r * 0.66, Math.PI * 2 - 0.72, 0.72, true);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(r * 0.18, r * 0.18);
      ctx.lineTo(r * 0.46, r * 0.18);
      ctx.lineTo(r * 0.32, r * 0.82);
      ctx.closePath();
      ctx.fill();
      break;
    }
    case 'wildcard':
    default: {
      ctx.beginPath();
      for (let i = 0; i < 10; i++) {
        const a = -Math.PI / 2 + (i * Math.PI) / 5;
        const rr = i % 2 === 0 ? r * 0.95 : r * 0.42;
        ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
      }
      ctx.closePath();
      ctx.fill();
      break;
    }
  }
  ctx.restore();
}

/* ------------------------------------------------------------------ */
/* Weapons (stacked 2.5D look with shadow + thick ink + highlight)     */
/* ------------------------------------------------------------------ */

function withMono(ctx: CanvasRenderingContext2D, draw: (mono?: string) => void): void {
  // Soft offset shadow copy.
  ctx.save();
  ctx.translate(0, 5);
  ctx.globalAlpha *= 0.32;
  draw('#0f141e');
  ctx.restore();
  draw(undefined);
}

function bladePath(ctx: CanvasRenderingContext2D, x0: number, x1: number, halfW: number): void {
  ctx.beginPath();
  ctx.moveTo(x0, -halfW);
  ctx.lineTo(x1 - halfW * 1.9, -halfW);
  ctx.lineTo(x1, 0);
  ctx.lineTo(x1 - halfW * 1.9, halfW);
  ctx.lineTo(x0, halfW);
  ctx.closePath();
}

function drawWeaponInLocal(ctx: CanvasRenderingContext2D, body: FighterBody, time: number): void {
  const kit = body.kit;
  const w = kit.weapon;
  const size = body.sizeMult;
  const orbit = w.orbit * size;
  const tipR = (w.orbit + w.reach) * size;
  const arch = kit.archetype;
  const color = body.color;
  const accent = body.accent;

  ctx.save();
  ctx.rotate(body.weaponAngle);
  ctx.lineJoin = 'round';

  const drawBlade = (mono?: string) => {
    const c = mono ?? color;
    const steel = mono ?? '#eef3fb';
    const a = mono ?? accent;
    switch (arch) {
      case 'dagger': {
        // Twin neon daggers: main blade + reverse blade.
        ctx.lineCap = 'round';
        ctx.strokeStyle = c;
        ctx.lineWidth = 9 * size;
        ctx.beginPath();
        ctx.moveTo(orbit - 14 * size, 0);
        ctx.lineTo(orbit + 4 * size, 0);
        ctx.stroke();
        bladePath(ctx, orbit, tipR, 9 * size);
        ctx.fillStyle = steel;
        ctx.fill();
        ctx.lineWidth = 3 * size;
        ctx.strokeStyle = mono ?? INK;
        ctx.stroke();
        ctx.fillStyle = a;
        ctx.beginPath();
        ctx.moveTo(orbit + 4 * size, -3 * size);
        ctx.lineTo(tipR - 4 * size, 0);
        ctx.lineTo(orbit + 4 * size, 3 * size);
        ctx.closePath();
        ctx.fill();
        // Second short blade pointing inward.
        ctx.save();
        ctx.rotate(Math.PI);
        bladePath(ctx, orbit - 26 * size, orbit - 8 * size, 6.5 * size);
        ctx.fillStyle = mono ?? '#c9f27a';
        ctx.fill();
        ctx.lineWidth = 2.5 * size;
        ctx.strokeStyle = mono ?? INK;
        ctx.stroke();
        ctx.restore();
        break;
      }
      case 'hammer': {
        ctx.strokeStyle = mono ?? '#6b4a2e';
        ctx.lineWidth = 13 * size;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(orbit - 16 * size, 0);
        ctx.lineTo(tipR - 26 * size, 0);
        ctx.stroke();
        ctx.strokeStyle = mono ?? INK;
        ctx.lineWidth = 3 * size;
        ctx.beginPath();
        ctx.moveTo(orbit - 16 * size, 0);
        ctx.lineTo(tipR - 26 * size, 0);
        ctx.stroke();
        const hx = tipR - 42 * size;
        roundRectPath(ctx, hx, -27 * size, 44 * size, 54 * size, 10 * size);
        ctx.fillStyle = c;
        ctx.fill();
        ctx.lineWidth = 4.5 * size;
        ctx.strokeStyle = mono ?? INK;
        ctx.stroke();
        ctx.fillStyle = mono ?? a;
        roundRectPath(ctx, hx + 6 * size, -21 * size, 32 * size, 12 * size, 5 * size);
        ctx.fill();
        ctx.fillStyle = mono ?? 'rgba(15,20,30,0.35)';
        ctx.fillRect(hx + 18 * size, -20 * size, 5 * size, 40 * size);
        ctx.fillRect(hx + 28 * size, -20 * size, 4 * size, 40 * size);
        break;
      }
      case 'clone': {
        ctx.strokeStyle = mono ?? c;
        ctx.lineWidth = 10 * size;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(orbit - 10 * size, 0);
        ctx.lineTo(orbit + w.reach * 0.45 * size, 0);
        ctx.stroke();
        for (const s of [-1, 1]) {
          ctx.beginPath();
          ctx.arc(orbit + w.reach * 0.72 * size, s * 13 * size, 14 * size, 0, Math.PI * 2);
          ctx.fillStyle = c;
          ctx.fill();
          ctx.lineWidth = 4 * size;
          ctx.strokeStyle = mono ?? INK;
          ctx.stroke();
          ctx.beginPath();
          ctx.arc(orbit + w.reach * 0.72 * size - 4 * size, s * 13 * size - 4 * size, 4.5 * size, 0, Math.PI * 2);
          ctx.fillStyle = mono ?? a;
          ctx.fill();
        }
        break;
      }
      case 'poison': {
        ctx.strokeStyle = mono ?? c;
        ctx.lineWidth = 12 * size;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(orbit - 8 * size, 0);
        ctx.quadraticCurveTo(orbit + w.reach * 0.5 * size, -30 * size, tipR, -4 * size);
        ctx.stroke();
        ctx.strokeStyle = mono ?? INK;
        ctx.lineWidth = 3 * size;
        ctx.stroke();
        const fx = tipR - 2 * size;
        ctx.beginPath();
        ctx.moveTo(fx - 6 * size, -14 * size);
        ctx.lineTo(fx + 20 * size, -2 * size);
        ctx.lineTo(fx - 4 * size, 8 * size);
        ctx.closePath();
        ctx.fillStyle = mono ?? a;
        ctx.fill();
        ctx.lineWidth = 3 * size;
        ctx.strokeStyle = mono ?? INK;
        ctx.stroke();
        for (const [dx, dy] of [
          [orbit + w.reach * 0.35 * size, 24 * size],
          [orbit + w.reach * 0.65 * size, 34 * size],
        ]) {
          ctx.beginPath();
          ctx.arc(dx, dy, 5.5 * size, 0, Math.PI * 2);
          ctx.fillStyle = mono ?? c;
          ctx.fill();
        }
        break;
      }
      case 'sword':
      case 'wildcard':
      default: {
        // Hilt + guard + broad blade (wildcard gets a rune notch and glow).
        ctx.fillStyle = mono ?? '#6b4a2e';
        roundRectPath(ctx, orbit - 18 * size, -7 * size, 26 * size, 14 * size, 5 * size);
        ctx.fill();
        ctx.lineWidth = 3 * size;
        ctx.strokeStyle = mono ?? INK;
        ctx.stroke();
        ctx.fillStyle = mono ?? (arch === 'wildcard' ? '#ffd24a' : '#ffcf3f');
        roundRectPath(ctx, orbit + 5 * size, -19 * size, 11 * size, 38 * size, 5 * size);
        ctx.fill();
        ctx.strokeStyle = mono ?? INK;
        ctx.lineWidth = 3.5 * size;
        ctx.stroke();
        bladePath(ctx, orbit + 15 * size, tipR, 13 * size);
        if (mono) {
          ctx.fillStyle = mono;
        } else {
          const grad = ctx.createLinearGradient(orbit, -14 * size, tipR, 14 * size);
          grad.addColorStop(0, '#f8fbff');
          grad.addColorStop(0.55, '#dfe8f5');
          grad.addColorStop(1, arch === 'wildcard' ? '#ffe98a' : a);
          ctx.fillStyle = grad;
        }
        ctx.fill();
        ctx.lineWidth = 4 * size;
        ctx.strokeStyle = mono ?? INK;
        ctx.stroke();
        if (!mono) {
          // Spine highlight + colour inset.
          ctx.strokeStyle = rgba(arch === 'wildcard' ? '#ffcf3f' : color, 0.95);
          ctx.lineWidth = 4.5 * size;
          ctx.beginPath();
          ctx.moveTo(orbit + 26 * size, 0);
          ctx.lineTo(tipR - 18 * size, 0);
          ctx.stroke();
          if (arch === 'wildcard') {
            ctx.fillStyle = '#ffcf3f';
            ctx.beginPath();
            ctx.arc(tipR - 22 * size, 0, 5 * size, 0, Math.PI * 2);
            ctx.fill();
          }
        }
        break;
      }
    }
  };

  if (arch === 'vampire') {
    // Sweeping blood scythe: shaft + crescent blade.
    const drawScythe = (mono?: string) => {
      ctx.strokeStyle = mono ?? '#4a2c22';
      ctx.lineWidth = 11 * size;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(orbit - 20 * size, 0);
      ctx.lineTo(tipR - 12 * size, 0);
      ctx.stroke();
      ctx.lineWidth = 3.5 * size;
      ctx.strokeStyle = mono ?? INK;
      ctx.stroke();
      // Crescent blade sweeping forward from the shaft tip.
      ctx.beginPath();
      const cx = tipR - w.reach * 0.95 * size;
      const R = w.reach * 0.95 * size;
      ctx.arc(cx, 0, R, -1.08, 0.42, false);
      ctx.arc(cx + R * 0.28, 0, R * 0.72, 0.48, -1.0, true);
      ctx.closePath();
      if (mono) ctx.fillStyle = mono;
      else {
        const grad = ctx.createLinearGradient(cx, -R, cx + R, R);
        grad.addColorStop(0, '#fef2f2');
        grad.addColorStop(0.5, accent);
        grad.addColorStop(1, color);
        ctx.fillStyle = grad;
      }
      ctx.fill();
      ctx.lineWidth = 4 * size;
      ctx.strokeStyle = mono ?? INK;
      ctx.stroke();
    };
    withMono(ctx, drawScythe);
  } else {
    withMono(ctx, drawBlade);
  }
  ctx.restore();
  void time;
}

/** Draw a fighter's single 2.5D weapon with action-driven motion (no spinning flower blobs). */
export function drawWeapon(ctx: CanvasRenderingContext2D, body: FighterBody, time: number): void {
  const layers = body.isMini ? 5 : PUCK_LAYERS;
  const liftY = (layers - 1) * LAYER_STEP * 0.55;
  let ox = 0;
  let oy = 0;
  let rot = 0;
  let sx = 1;
  let sy = 1;
  const act = body.actionKind;
  if (act && body.actionDur > 0) {
    const p = Math.min(1, body.actionT / body.actionDur);
    const k = Math.sin(p * Math.PI);
    const dx = Math.cos(body.angle);
    const dy = Math.sin(body.angle);
    const wx = Math.cos(body.weaponAngle);
    const wy = Math.sin(body.weaponAngle);
    if (act === 'lunge') {
      ox = dx * 30 * k;
      oy = dy * 30 * k;
      sx = 1 + 0.14 * k;
      sy = 1 - 0.08 * k;
      rot = -dx * 0.35 * k;
    } else if (act === 'bash') {
      ox = wx * 14 * k;
      oy = wy * 14 * k;
      sx = 1 + 0.22 * k;
      sy = 1 - 0.12 * k;
    } else if (act === 'slam') {
      oy = -12 * k;
      rot = (wx >= 0 ? -1 : 1) * 0.5 * k;
      sx = 1 + 0.1 * k;
    } else if (act === 'slash') {
      ox = dx * 16 * k;
      oy = dy * 16 * k;
      rot = 0.45 * Math.sin(p * Math.PI * 2);
      sx = 1 + 0.12 * k;
    } else if (act === 'flurry' || act === 'stab') {
      ox = wx * 16 * k;
      oy = wy * 16 * k;
      rot = 0.3 * Math.sin(p * Math.PI * 4);
    } else if (act === 'draw') {
      ox = -wx * 10 * k;
      oy = -wy * 10 * k;
      sx = 1 - 0.08 * k;
    } else if (act === 'fling') {
      rot = 0.85 * Math.sin(p * Math.PI);
      ox = wx * 10 * k;
      oy = wy * 10 * k;
    } else if (act === 'recoil') {
      ox = -wx * 16 * k;
      oy = -wy * 16 * k;
      sy = 1 - 0.08 * k;
    } else if (act === 'bite' || act === 'pulse') {
      const sc = 1 + 0.14 * k;
      sx = sc;
      sy = sc;
    }
  }
  ctx.save();
  ctx.translate(body.x + ox, body.y - liftY + oy);
  ctx.rotate(rot);
  ctx.scale(sx, sy);
  if (!drawWeaponArt(ctx, body, time)) drawWeaponInLocal(ctx, body, time);
  ctx.restore();
}

/* LEGACY_V1_WEAPON_SWITCH_START
  switch (kit.behavior) {
    case 'bow': {
      ctx.save();
      ctx.rotate(body.weaponAngle);
      ctx.translate(orbit, 0);
      const drawBow = (mono?: string) => {
        const h = w.reach * size * 1.45;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(-h * 0.35, -h);
        ctx.quadraticCurveTo(h * 0.95, 0, -h * 0.35, h);
        ctx.lineWidth = 11 * size;
        ctx.strokeStyle = mono ?? body.color;
        ctx.stroke();
        ctx.lineWidth = 3.5 * size;
        ctx.strokeStyle = mono ?? INK;
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(-h * 0.35, -h);
        ctx.lineTo(-h * 0.35, h);
        ctx.lineWidth = 2.5 * size;
        ctx.strokeStyle = mono ?? '#f3e9d2';
        ctx.stroke();
        // Nocked arrow.
        ctx.beginPath();
        ctx.moveTo(-h * 0.35, 0);
        ctx.lineTo(h * 0.85, 0);
        ctx.lineWidth = 5 * size;
        ctx.strokeStyle = mono ?? body.accent;
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(h * 0.98, 0);
        ctx.lineTo(h * 0.7, -7 * size);
        ctx.lineTo(h * 0.7, 7 * size);
        ctx.closePath();
        ctx.fillStyle = mono ?? '#ffffff';
        ctx.fill();
      };
      withMono(ctx, drawBow);
      ctx.restore();
      break;
    }
    case 'boomerang': {
      ctx.save();
      ctx.rotate(body.weaponAngle);
      ctx.translate(orbit, 0);
      const drawBoom = (mono?: string) => {
        const arm = w.reach * size * 0.95;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(-arm * 0.25, -arm);
        ctx.quadraticCurveTo(arm * 0.8, 0, -arm * 0.25, arm);
        ctx.lineWidth = 15 * size;
        ctx.strokeStyle = mono ?? body.color;
        ctx.stroke();
        ctx.lineWidth = 4 * size;
        ctx.strokeStyle = mono ?? INK;
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(-arm * 0.25, -arm * 0.72);
        ctx.quadraticCurveTo(arm * 0.45, 0, -arm * 0.25, arm * 0.72);
        ctx.lineWidth = 4.5 * size;
        ctx.strokeStyle = mono ?? body.accent;
        ctx.stroke();
      };
      withMono(ctx, drawBoom);
      ctx.restore();
      break;
    }
    case 'laser': {
      ctx.save();
      ctx.translate(Math.cos(body.weaponAngle) * orbit, Math.sin(body.weaponAngle) * orbit - 6);
      const drawPrism = (mono?: string) => {
        ctx.beginPath();
        ctx.moveTo(0, -22 * size);
        ctx.lineTo(17 * size, 0);
        ctx.lineTo(0, 22 * size);
        ctx.lineTo(-17 * size, 0);
        ctx.closePath();
        ctx.fillStyle = mono ?? body.accent;
        ctx.fill();
        ctx.lineWidth = 4.5 * size;
        ctx.strokeStyle = mono ?? INK;
        ctx.stroke();
        ctx.fillStyle = mono ?? body.color;
        ctx.beginPath();
        ctx.moveTo(0, -10 * size);
        ctx.lineTo(8 * size, 0);
        ctx.lineTo(0, 10 * size);
        ctx.lineTo(-8 * size, 0);
        ctx.closePath();
        ctx.fill();
      };
      withMono(ctx, drawPrism);
      ctx.restore();
      // Charge ring around the body.
      const prog = Math.max(0, Math.min(1, kit.chargeTimer / Math.max(0.1, kit.laserChargeTime)));
      const rr = body.radius + 13;
      ctx.beginPath();
      ctx.arc(0, 0, rr, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(15, 20, 30, 0.35)';
      ctx.lineWidth = 7;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, 0, rr, -Math.PI / 2, -Math.PI / 2 + prog * Math.PI * 2);
      ctx.strokeStyle = prog > 0.85 ? '#ffffff' : body.accent;
      ctx.lineWidth = 6;
      ctx.lineCap = 'round';
      ctx.stroke();
      if (prog > 0.85) {
        ctx.beginPath();
        ctx.arc(0, 0, rr + 6 + Math.sin(time * 30) * 2, 0, Math.PI * 2);
        ctx.strokeStyle = rgba(body.color, 0.5);
        ctx.lineWidth = 4;
        ctx.stroke();
      }
      break;
    }
    case 'magnet': {
      // Aura field.
      const auraR = (kit.tuning.auraRadius ?? 175) * (1 + 0.5 * (size - 1));
      ctx.save();
      const g = ctx.createRadialGradient(0, 0, body.radius, 0, 0, auraR);
      g.addColorStop(0, rgba(body.color, 0.16));
      g.addColorStop(0.7, rgba(body.color, 0.07));
      g.addColorStop(1, rgba(body.color, 0));
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, 0, auraR, 0, Math.PI * 2);
      ctx.fill();
      ctx.setLineDash([14, 16]);
      ctx.lineDashOffset = kit.magnetMode === 'pull' ? time * 90 : -time * 90;
      ctx.strokeStyle = rgba(body.accent, 0.55);
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.arc(0, 0, auraR - 4, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      if (kit.magnetMode === 'pull') {
        for (let i = 0; i < 3; i++) {
          const rr = ((time * 90 + i * 60) % auraR) + body.radius;
          ctx.beginPath();
          ctx.arc(0, 0, Math.min(rr, auraR), 0, Math.PI * 2);
          ctx.strokeStyle = rgba(body.color, 0.24 * (1 - rr / auraR));
          ctx.lineWidth = 5;
          ctx.stroke();
        }
      } else {
        for (let i = 0; i < 3; i++) {
          const rr = auraR * (0.35 + ((time * 2.4 + i * 0.33) % 1) * 0.65);
          ctx.beginPath();
          ctx.arc(0, 0, rr, 0, Math.PI * 2);
          ctx.strokeStyle = rgba('#ffffff', 0.35 * (1 - ((time * 2.4 + i * 0.33) % 1)));
          ctx.lineWidth = 6;
          ctx.stroke();
        }
      }
      ctx.restore();

      ctx.save();
      ctx.rotate(body.weaponAngle);
      ctx.translate(orbit, 0);
      const drawMag = (mono?: string) => {
        ctx.lineWidth = 16 * size;
        ctx.lineCap = 'butt';
        ctx.strokeStyle = mono ?? body.color;
        ctx.beginPath();
        ctx.arc(0, 0, 14 * size, Math.PI, 0, true);
        ctx.moveTo(-14 * size, 0);
        ctx.lineTo(-14 * size, 18 * size);
        ctx.moveTo(14 * size, 0);
        ctx.lineTo(14 * size, 18 * size);
        ctx.stroke();
        ctx.lineWidth = 4 * size;
        ctx.strokeStyle = mono ?? INK;
        ctx.stroke();
        ctx.fillStyle = mono ?? body.accent;
        ctx.fillRect(-22 * size, 14 * size, 16 * size, 9 * size);
        ctx.fillRect(6 * size, 14 * size, 16 * size, 9 * size);
      };
      withMono(ctx, drawMag);
      ctx.restore();
      break;
    }
    default: {
      drawWeaponInLocal(ctx, body, time);
      break;
    }
  }
  ctx.restore();
  void tipR;
}
LEGACY_V1_WEAPON_SWITCH_END */

/* ------------------------------------------------------------------ */
/* Fighters: layered 2.5D humanoid + shield ring + weapon + status     */
/* ------------------------------------------------------------------ */

/** Body outline (head, torso, legs) in body-local units scaled by `s`. */
function humanoidSilhouette(ctx: CanvasRenderingContext2D, s: number, stride: number, bob: number): void {
  ctx.beginPath();
  ctx.roundRect(-10 * s, -46 * s + bob, 20 * s, 18 * s, 6 * s);
  ctx.roundRect(-13 * s, -28 * s + bob, 26 * s, 24 * s, 5 * s);
  ctx.roundRect(-11 * s, -6 * s, 9 * s, 16 * s + stride, 3 * s);
  ctx.roundRect(2 * s, -6 * s, 9 * s, 16 * s - stride, 3 * s);
}

interface HumanoidLook {
  color: string;
  accent: string;
  emblem: Archetype | null;
  angle?: number;
  flash?: boolean;
  alive?: boolean;
  mini?: boolean;
  phase?: number;
  glow?: string | null;
}

/** Layered 2.5D fighter: grounded shadow, stacked depth, legs, torso, visor, emblem. */
function drawHumanoid(ctx: CanvasRenderingContext2D, r: number, time: number, look: HumanoidLook): void {
  const flash = look.flash ?? false;
  const mini = look.mini ?? false;
  const s = r / 36;
  const ph = time * 9 + (look.phase ?? 0);
  const stride = (look.alive ?? true) ? Math.sin(ph) * 4 * s : 0;
  const bob = (look.alive ?? true) ? Math.abs(Math.sin(ph)) * -3 * s : 0;
  const base = shade(look.color, 0.5);
  const mid = look.color;
  const hi = shade(look.accent, 1.05);
  const layers = mini ? 3 : 5;

  drawContactShadow(ctx, 0, 0, r * 0.9);

  if (look.glow) {
    const g = ctx.createRadialGradient(0, -r * 0.5, r * 0.3, 0, -r * 0.5, r * 1.8);
    g.addColorStop(0, rgba(look.glow, 0.45));
    g.addColorStop(1, rgba(look.glow, 0));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, -r * 0.5, r * 1.8, 0, Math.PI * 2);
    ctx.fill();
  }

  // Stacked depth slices: the same silhouette repeated lower, darkest first.
  for (let L = layers - 1; L >= 1; L--) {
    const t = 1 - L / layers;
    ctx.save();
    ctx.translate(0, L * 2.2 * s);
    ctx.fillStyle = flash && L <= 2 ? '#f4f7ff' : shade(mid, 0.42 + 0.3 * t);
    humanoidSilhouette(ctx, s, stride, bob);
    ctx.fill();
    ctx.restore();
  }

  // Top face.
  ctx.save();
  ctx.fillStyle = flash ? '#ffffff' : mid;
  humanoidSilhouette(ctx, s, stride, bob);
  ctx.fill();
  ctx.lineWidth = Math.max(2, 2.4 * s);
  ctx.strokeStyle = 'rgba(10, 13, 20, 0.7)';
  ctx.lineJoin = 'round';
  humanoidSilhouette(ctx, s, stride, bob);
  ctx.stroke();

  if (!flash) {
    // Torso plate with the accent color and an emblem.
    ctx.beginPath();
    ctx.roundRect(-11 * s, -22 * s + bob, 22 * s, 18 * s, 4 * s);
    ctx.fillStyle = base;
    ctx.fill();
    ctx.fillStyle = hi;
    ctx.beginPath();
    ctx.roundRect(-8 * s, -20 * s + bob, 16 * s, 8 * s, 3 * s);
    ctx.fill();
    if (look.emblem) {
      ctx.save();
      ctx.translate(0, -12 * s + bob);
      ctx.rotate((look.angle ?? 0) * 0.2);
      drawEmblem(ctx, mini ? 'clone' : look.emblem, 0, 0, 5.5 * s, 'rgba(15, 20, 30, 0.9)', '#ffffff');
      ctx.restore();
    }
    // Visor.
    ctx.fillStyle = 'rgba(12, 16, 26, 0.92)';
    ctx.beginPath();
    ctx.roundRect(-9 * s, -40 * s + bob, 18 * s, 7 * s, 3 * s);
    ctx.fill();
    ctx.fillStyle = rgba(look.accent, 0.95);
    ctx.beginPath();
    ctx.roundRect(-6 * s, -38.4 * s + bob, 12 * s, 3 * s, 1.5 * s);
    ctx.fill();
  }
  ctx.restore();
}

/** Small humanoid badge for HUD rows, leaderboard and portraits (replaces the old puck). */
export function drawFighterBadge(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  color: string,
  accent: string,
  opts: { emblem?: Archetype | null; glow?: string | null; phase?: number } = {},
): void {
  ctx.save();
  ctx.translate(x, y + radius * 0.95);
  drawHumanoid(ctx, radius, 0, {
    color,
    accent,
    emblem: opts.emblem ?? null,
    mini: radius < 26,
    alive: false,
    glow: opts.glow ?? null,
    phase: opts.phase ?? 0,
  });
  ctx.restore();
}

export function drawFighter(ctx: CanvasRenderingContext2D, body: FighterBody, time: number): void {
  if (!body.alive && body.role === 'clone') return;
  const r = body.radius;

  // Recharge shield ring behind the puck.
  if (body.shield > 0) {
    ctx.save();
    ctx.translate(body.x, body.y - 4);
    const frac = Math.max(0, Math.min(1, body.shield / 35));
    ctx.beginPath();
    ctx.arc(0, 0, r + 12, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(129, 140, 248, 0.28)';
    ctx.lineWidth = 8;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 0, r + 12, -Math.PI / 2, -Math.PI / 2 + frac * Math.PI * 2);
    ctx.strokeStyle = '#a5b4fc';
    ctx.lineWidth = 7;
    ctx.lineCap = 'round';
    ctx.stroke();
    ctx.restore();
  }

  // Venom bubbles.
  if (body.venomStacks > 0) {
    ctx.save();
    for (let i = 0; i < Math.min(8, body.venomStacks); i++) {
      const a = (i / 8) * Math.PI * 2 + time * 1.8;
      const rr = r + 9 + (i % 2) * 5;
      const bx = body.x + Math.cos(a) * rr;
      const by = body.y - 6 + Math.sin(a) * rr * 0.7 - ((time * 22 + i * 7) % 10);
      ctx.beginPath();
      ctx.arc(bx, by, 4 + (i % 3), 0, Math.PI * 2);
      ctx.fillStyle = i % 2 === 0 ? 'rgba(132, 204, 22, 0.9)' : 'rgba(190, 242, 100, 0.85)';
      ctx.fill();
    }
    ctx.restore();
  }

  // Berserk / giant / vampire buff halos.
  if (body.buffs.length > 0) {
    ctx.save();
    const pulse = 0.5 + 0.5 * Math.sin(time * 9 + body.uid);
    if (body.buffs.includes('berserk')) {
      ctx.strokeStyle = `rgba(255, 138, 42, ${0.55 + pulse * 0.3})`;
      ctx.lineWidth = 4;
      for (let i = 0; i < 3; i++) {
        const a0 = time * 3 + (i * Math.PI * 2) / 3;
        ctx.beginPath();
        ctx.arc(body.x, body.y - 4, r + 8 + pulse * 3, a0, a0 + 0.9);
        ctx.stroke();
      }
    }
    if (body.buffs.includes('giant')) {
      ctx.beginPath();
      ctx.arc(body.x, body.y - 4, r + 10 + pulse * 2, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(255, 207, 63, ${0.45 + pulse * 0.3})`;
      ctx.lineWidth = 5;
      ctx.setLineDash([12, 10]);
      ctx.lineDashOffset = -time * 40;
      ctx.stroke();
      ctx.setLineDash([]);
    }
    if (body.buffs.includes('vampire')) {
      for (let i = 0; i < 2; i++) {
        const a = time * 2.2 + i * Math.PI;
        ctx.beginPath();
        ctx.arc(body.x + Math.cos(a) * (r + 10), body.y - 6 + Math.sin(a) * (r + 4), 5, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(255, 90, 78, 0.85)';
        ctx.fill();
      }
    }
    if (body.buffs.includes('triple')) {
      for (let i = 0; i < 3; i++) {
        const a = time * 4 + (i * Math.PI * 2) / 3;
        ctx.beginPath();
        ctx.arc(body.x + Math.cos(a) * (r + 9), body.y - 4 + Math.sin(a) * (r + 9) * 0.8, 4.5, 0, Math.PI * 2);
        ctx.fillStyle = '#32d6ff';
        ctx.fill();
      }
    }
    ctx.restore();
  }

  // Trails for escalated speed / damage (humanoid afterimage ghosts).
  const escalated = body.speedMult >= 1.5 || body.kit.bonusDamage >= 3 || body.buffs.includes('berserk') || body.buffs.includes('giant');
  if (escalated && body.alive) {
    ctx.save();
    for (let i = 1; i <= 3; i++) {
      const back = 1 - i * 0.055;
      const gs = r / 36;
      ctx.save();
      ctx.translate(body.x - body.vx * 0.018 * i * back, body.y - body.vy * 0.018 * i);
      ctx.globalAlpha = 0.16 - i * 0.035;
      ctx.fillStyle = body.color;
      humanoidSilhouette(ctx, gs * (1 - i * 0.07), 0, 0);
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  }

  // Squash & stretch along the collision normal.
  ctx.save();
  ctx.translate(body.x, body.y);
  if (body.squashFrames > 0) {
    const k = 0.2 * (body.squashFrames / 6);
    const rot = Math.atan2(body.squashNy, body.squashNx);
    ctx.rotate(rot);
    ctx.scale(1 + k, 1 - k);
    ctx.rotate(-rot);
  }
  const glow = body.buffs.includes('giant') ? '#ffcf3f' : body.buffs.includes('berserk') ? '#ff8a2a' : null;
  drawHumanoid(ctx, r, time, {
    color: body.color,
    accent: body.accent,
    emblem: body.role === 'clone' && body.isMini ? 'clone' : body.emblem,
    angle: body.angle,
    flash: body.flashFrames > 0,
    alive: body.alive,
    mini: body.isMini,
    phase: body.uid,
    glow,
  });
  ctx.restore();

  // Stun stars.
  if (body.stunTimer > 0) {
    ctx.save();
    for (let i = 0; i < 3; i++) {
      const a = time * 9 + (i * Math.PI * 2) / 3;
      const sx = body.x + Math.cos(a) * (r + 8);
      const sy = body.y - r - 14 + Math.sin(a) * 6;
      drawText(ctx, '*', sx, sy, { size: 30, role: 'display', fill: '#ffe066', strokeWidth: 5, shadow: null });
    }
    ctx.restore();
  }

  // Weapon (hidden when the body is mid-shatter dead primary).
  if (body.alive || body.role === 'primary' || body.role === 'boss') {
    drawWeapon(ctx, body, time);
  }
}

/* ------------------------------------------------------------------ */
/* Projectiles, beams, pillars, crate                                  */
/* ------------------------------------------------------------------ */

export function drawProjectile(ctx: CanvasRenderingContext2D, p: Projectile, time: number): void {
  ctx.save();
  if (p.kind === 'arrow') {
    ctx.translate(p.x, p.y);
    ctx.rotate(p.angle);
    const sc = Math.max(0.85, p.radius / 9);
    ctx.save();
    ctx.translate(0, 5);
    ctx.globalAlpha = 0.28;
    ctx.strokeStyle = '#0f141e';
    ctx.lineWidth = 7 * sc;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-28 * sc, 0);
    ctx.lineTo(18 * sc, 0);
    ctx.stroke();
    ctx.restore();
    // Glowing trail.
    const grd = ctx.createLinearGradient(-56 * sc, 0, 12 * sc, 0);
    grd.addColorStop(0, rgba(p.color, 0));
    grd.addColorStop(1, rgba(p.accent, 0.85));
    ctx.strokeStyle = grd;
    ctx.lineWidth = 6 * sc;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-56 * sc, 0);
    ctx.lineTo(0, 0);
    ctx.stroke();
    // Shaft + broadhead + feathered fletching.
    ctx.strokeStyle = '#fffbeb';
    ctx.lineWidth = 4.5 * sc;
    ctx.beginPath();
    ctx.moveTo(-26 * sc, 0);
    ctx.lineTo(14 * sc, 0);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(30 * sc, 0);
    ctx.lineTo(8 * sc, -9 * sc);
    ctx.lineTo(12 * sc, 0);
    ctx.lineTo(8 * sc, 9 * sc);
    ctx.closePath();
    ctx.fillStyle = p.accent;
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = INK;
    ctx.lineJoin = 'round';
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-24 * sc, 0);
    ctx.lineTo(-36 * sc, -8 * sc);
    ctx.lineTo(-29 * sc, 0);
    ctx.lineTo(-36 * sc, 8 * sc);
    ctx.closePath();
    ctx.fillStyle = p.color;
    ctx.fill();
  } else {
    // V3 twin-blade metallic crescent glaive projectile.
    ctx.translate(p.x, p.y);
    ctx.rotate(p.angle);
    const R = Math.max(18, p.radius * 1.35);
    // Spinning blur ring.
    ctx.beginPath();
    ctx.arc(0, 0, R * 1.05, 0, Math.PI * 2);
    ctx.strokeStyle = rgba(p.accent, 0.35);
    ctx.lineWidth = 4;
    ctx.stroke();

    for (const dir of [-1, 1]) {
      ctx.save();
      ctx.scale(1, dir);
      ctx.beginPath();
      ctx.moveTo(-R * 0.15, -R * 0.15);
      ctx.bezierCurveTo(R * 0.55, -R * 0.3, R * 0.95, -R * 0.7, R * 0.5, -R * 1.08);
      ctx.bezierCurveTo(R * 0.45, -R * 0.65, R * 0.12, -R * 0.35, -R * 0.25, -R * 0.3);
      ctx.closePath();
      ctx.fillStyle = p.accent;
      ctx.fill();
      ctx.lineWidth = 3.2;
      ctx.strokeStyle = INK;
      ctx.stroke();
      ctx.restore();
    }
    ctx.beginPath();
    ctx.arc(0, 0, R * 0.26, 0, Math.PI * 2);
    ctx.fillStyle = '#ffcf3f';
    ctx.fill();
    ctx.lineWidth = 2.8;
    ctx.strokeStyle = INK;
    ctx.stroke();
  }
  ctx.restore();
  void time;
}

export function drawBeam(ctx: CanvasRenderingContext2D, beam: Beam): void {
  const t = Math.max(0, beam.life / beam.maxLife);
  const ex = beam.x + Math.cos(beam.angle) * beam.range;
  const ey = beam.y + Math.sin(beam.angle) * beam.range;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.lineCap = 'round';
  const passes: Array<[number, string]> = [
    [beam.width * 2.1 * t, rgba(beam.color, 0.24 * t)],
    [beam.width * 1.2 * t, rgba(beam.color, 0.6 * t)],
    [beam.width * 0.6 * t, rgba(beam.accent, 0.9 * t)],
    [beam.width * 0.24 * t, `rgba(255,255,255,${0.95 * t})`],
  ];
  for (const [width, color] of passes) {
    ctx.strokeStyle = color;
    ctx.lineWidth = Math.max(1, width);
    ctx.beginPath();
    ctx.moveTo(beam.x, beam.y);
    ctx.lineTo(ex, ey);
    ctx.stroke();
  }
  // Impact flare at the muzzle.
  ctx.fillStyle = rgba(beam.accent, 0.8 * t);
  ctx.beginPath();
  ctx.arc(beam.x, beam.y, beam.width * 0.9 * t, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

export function drawPillar(ctx: CanvasRenderingContext2D, p: Pillar, time: number): void {
  const pulse = 0.5 + 0.5 * Math.sin(time * 3 + p.x);
  ctx.save();
  drawContactShadow(ctx, p.x, p.y, p.r, 1);
  for (let i = 6; i >= 1; i--) {
    ctx.beginPath();
    ctx.arc(p.x, p.y - i * 3, p.r, 0, Math.PI * 2);
    ctx.fillStyle = shade('#8b95a6', 0.5 + (1 - i / 6) * 0.35);
    ctx.fill();
    ctx.strokeStyle = 'rgba(10,14,22,0.5)';
    ctx.lineWidth = 2.5;
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
  const g = ctx.createRadialGradient(p.x - p.r * 0.35, p.y - p.r * 0.4, 2, p.x, p.y, p.r);
  g.addColorStop(0, '#e6f4ff');
  g.addColorStop(0.6, '#9fc3e6');
  g.addColorStop(1, '#5b7fa6');
  ctx.fillStyle = g;
  ctx.fill();
  ctx.lineWidth = 5;
  ctx.strokeStyle = INK;
  ctx.stroke();
  // Bumper ring + chevrons (ice-blue glow).
  ctx.beginPath();
  ctx.arc(p.x, p.y, p.r * 0.72, 0, Math.PI * 2);
  ctx.strokeStyle = `rgba(50, 214, 255, ${0.55 + pulse * 0.4})`;
  ctx.lineWidth = 6;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(p.x, p.y, p.r * 0.42, 0, Math.PI * 2);
  ctx.fillStyle = '#e8fbff';
  ctx.fill();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.restore();
}

export function drawCrate(ctx: CanvasRenderingContext2D, crate: CrateState, time: number): void {
  const age = time - crate.spawnT;
  if (!crate.active) return;
  const W = 62;
  const H = 62;
  // Fall-in with bounce over the first 0.55s.
  let lift = 0;
  if (age < 0.55) {
    const u = Math.max(0, age / 0.55);
    const bounce = 1 - Math.abs(Math.cos(u * Math.PI * 1.5)) * (1 - u);
    lift = (1 - bounce) * 420;
  }
  const bob = Math.sin(time * 4.2) * 4;
  const pulse = 0.5 + 0.5 * Math.sin(time * 6);

  // Ground indicator ring.
  ctx.save();
  ctx.beginPath();
  ctx.arc(crate.x, crate.y, 46 + pulse * 6, 0, Math.PI * 2);
  ctx.strokeStyle = `rgba(255, 207, 63, ${0.35 + pulse * 0.35})`;
  ctx.lineWidth = 6;
  ctx.setLineDash([12, 10]);
  ctx.lineDashOffset = -time * 60;
  ctx.stroke();
  ctx.setLineDash([]);
  const glow = ctx.createRadialGradient(crate.x, crate.y, 8, crate.x, crate.y, 100);
  glow.addColorStop(0, `rgba(255, 220, 100, ${0.32 + pulse * 0.14})`);
  glow.addColorStop(1, 'rgba(255, 207, 63, 0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(crate.x, crate.y, 100, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  const cy = crate.y - lift - bob;
  // Shadow shrinks with height.
  ctx.save();
  ctx.globalAlpha = Math.max(0.1, 1 - lift / 520);
  drawContactShadow(ctx, crate.x, crate.y + 4, 36, 1);
  ctx.restore();

  ctx.save();
  ctx.translate(crate.x, cy);
  // Stacked crate body (4 layers).
  for (let i = 3; i >= 1; i--) {
    roundRectPath(ctx, -W / 2, -H / 2 - i * 4, W, H, 12);
    ctx.fillStyle = shade('#c98a1b', 0.62 + (1 - i / 3) * 0.3);
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 4;
    ctx.stroke();
  }
  roundRectPath(ctx, -W / 2, -H / 2, W, H, 12);
  const grad = ctx.createLinearGradient(-W / 2, -H / 2, W / 2, H / 2);
  grad.addColorStop(0, '#ffe17a');
  grad.addColorStop(0.55, '#ffbf2f');
  grad.addColorStop(1, '#e08a12');
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.lineWidth = 5;
  ctx.strokeStyle = INK;
  ctx.stroke();
  // Plank lines.
  ctx.strokeStyle = 'rgba(80, 44, 6, 0.55)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(-W / 2 + 8, -8);
  ctx.lineTo(W / 2 - 8, -8);
  ctx.moveTo(-W / 2 + 8, 12);
  ctx.lineTo(W / 2 - 8, 12);
  ctx.stroke();
  // Corner straps.
  ctx.fillStyle = '#7a4a12';
  for (const [sx, sy] of [
    [-1, -1],
    [1, -1],
    [-1, 1],
    [1, 1],
  ]) {
    roundRectPath(ctx, sx * (W / 2) - (sx > 0 ? 14 : 0), sy * (H / 2) - (sy > 0 ? 14 : 0), 14, 14, 4);
    ctx.fill();
  }
  drawText(ctx, '?', 0, 4, { size: 56, role: 'display', fill: '#fff7e6', stroke: INK, strokeWidth: 9, shadow: { dx: 0, dy: 4, color: INK } });
  ctx.restore();

  // Vector sparkles (no fallback glyphs needed).
  ctx.save();
  for (let i = 0; i < 5; i++) {
    const a = time * 1.7 + i * 1.26;
    const rr = 56 + Math.sin(time * 3 + i) * 14;
    const sx = crate.x + Math.cos(a) * rr;
    const sy = cy + Math.sin(a) * rr * 0.8;
    const rad = 9 + (i % 2) * 5;
    ctx.save();
    ctx.translate(sx, sy);
    ctx.rotate(time * 1.4 + i);
    ctx.beginPath();
    for (let k = 0; k < 8; k++) {
      const ang = (k * Math.PI) / 4;
      const q = k % 2 === 0 ? rad : rad * 0.34;
      ctx.lineTo(Math.cos(ang) * q, Math.sin(ang) * q);
    }
    ctx.closePath();
    ctx.fillStyle = i % 2 ? '#fff7c2' : '#ffcf3f';
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.lineJoin = 'round';
    ctx.strokeStyle = INK;
    ctx.stroke();
    ctx.restore();
  }
  ctx.restore();
}

/** Small helper for the HUD: mirrored fire icon and gold stars. */
export function drawStar(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, fill: string): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const rr = i % 2 === 0 ? r : r * 0.45;
    ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
  }
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.lineWidth = Math.max(2, r * 0.2);
  ctx.strokeStyle = INK;
  ctx.lineJoin = 'round';
  ctx.stroke();
  ctx.restore();
}

export { fontString };
