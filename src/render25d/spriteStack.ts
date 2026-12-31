import { PALETTE } from '../config/palette';
import type { Archetype } from '../fighters/types';
import type { Beam, FighterBody, Pillar, Projectile } from '../physics/engine';
import type { CrateState } from '../physics/escalation';
import { fontString, roundRectPath, drawText } from './text';
import { getCachedSprite, spriteUrl } from './spriteCache';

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
  const spr = getCachedSprite(spriteUrl('fighters', archetype));
  if (!spr) return;
  const s = r * 2.35;
  ctx.save();
  ctx.drawImage(spr, cx - s / 2, cy - s / 2, s, s);
  ctx.restore();
  void ink;
  void shine;
}

export function drawWeapon(ctx: CanvasRenderingContext2D, body: FighterBody, time: number): void {
  const arch = body.isMini ? 'clone' : body.emblem;
  const spr = getCachedSprite(spriteUrl('weapons', arch));
  if (!spr) return;
  const r = body.radius;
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
  const size = r * (body.isMini ? 1.9 : 2.5);
  const orbit = r * (body.isMini ? 0.7 : 0.8);
  const idle = Math.sin(time * 2.6 + body.uid * 1.9) * 0.04;
  ctx.save();
  ctx.translate(body.x, body.y - r * 0.35);
  ctx.rotate(body.weaponAngle + rot + idle);
  ctx.translate(orbit + ox * 0.65, oy * 0.65);
  // Weapon SVGs are drawn on a 45-degree up-right diagonal; align that to the weapon angle.
  ctx.rotate(Math.PI / 4);
  ctx.scale(sx, sy);
  ctx.drawImage(spr, -size / 2, -size / 2, size, size);
  ctx.restore();
}

/* Fighters: cached 2.5D SVG token + weapon + shield/status FX         */
/* ------------------------------------------------------------------ */

/** 2.5D fighter token badge for HUD rows, leaderboard and portraits. */
export function drawFighterBadge(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  color: string,
  accent: string,
  opts: { emblem?: Archetype | null; glow?: string | null; phase?: number } = {},
): void {
  const spr = getCachedSprite(spriteUrl('fighters', opts.emblem ?? 'wildcard'));
  if (!spr) return;
  const s = radius * 2.95;
  ctx.save();
  ctx.translate(x, y);
  if (opts.phase) ctx.rotate(Math.sin(opts.phase) * 0.05);
  ctx.drawImage(spr, -s / 2, -s / 2, s, s);
  ctx.restore();
  void color;
  void accent;
}

export function drawFighter(ctx: CanvasRenderingContext2D, body: FighterBody, time: number): void {
  if (!body.alive && body.role === 'clone') return;
  const r = body.radius;
  const arch = body.role === 'clone' && body.isMini ? 'clone' : body.emblem;
  const spr = getCachedSprite(spriteUrl('fighters', arch));
  if (!spr) return;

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

  const size = r * 3.0 * (body.isMini ? 0.86 : 1);

  const escalated = body.speedMult >= 1.5 || body.kit.bonusDamage >= 3 || body.buffs.includes('berserk') || body.buffs.includes('giant');
  if (escalated && body.alive) {
    ctx.save();
    for (let i = 1; i <= 3; i++) {
      ctx.globalAlpha = 0.18 - i * 0.04;
      const gx = body.x - body.vx * 0.018 * i;
      const gy = body.y - r * 0.35 - body.vy * 0.018 * i;
      const gs = size * (1 - i * 0.05);
      ctx.drawImage(spr, gx - gs / 2, gy - gs / 2, gs, gs);
    }
    ctx.restore();
  }

  ctx.save();
  ctx.translate(body.x, body.y - r * 0.35);
  let sc = 1;
  const act = body.actionKind;
  if (act && body.actionDur > 0) {
    const p = Math.min(1, body.actionT / Math.max(0.01, body.actionDur));
    const k = Math.sin(p * Math.PI);
    const dx = Math.cos(body.angle);
    const dy = Math.sin(body.angle);
    if (act === 'lunge') {
      ctx.translate(dx * 24 * k, dy * 24 * k);
      sc *= 1 + 0.12 * k;
    } else if (act === 'slam') {
      ctx.translate(0, -14 * k);
      sc *= 1 + 0.1 * k;
    } else if (act === 'slash' || act === 'flurry' || act === 'stab') {
      ctx.translate(dx * 12 * k, dy * 12 * k);
      sc *= 1 + 0.08 * k;
    } else if (act === 'fling') {
      sc *= 1 + 0.08 * k;
    } else if (act === 'draw' || act === 'recoil') {
      ctx.translate(-dx * 8 * k, -dy * 8 * k);
      sc *= 1 - 0.06 * k;
    } else if (act === 'bash' || act === 'pulse' || act === 'bite') {
      sc *= 1 + 0.1 * k;
    }
  }
  if (body.squashFrames > 0) {
    const k = 0.2 * (body.squashFrames / 6);
    const rotSq = Math.atan2(body.squashNy, body.squashNx);
    ctx.rotate(rotSq);
    ctx.scale(1 + k, 1 - k);
    ctx.rotate(-rotSq);
  }
  const lean = Math.sin(time * 6.5 + body.uid * 1.7) * 0.05 + Math.max(-0.14, Math.min(0.14, body.vx / 900));
  ctx.rotate(lean);
  const bob = Math.sin(time * 5 + body.uid) * 1.4;
  ctx.translate(0, bob);
  ctx.scale(sc, sc);
  ctx.globalAlpha *= body.alive ? 1 : 0.55;
  ctx.drawImage(spr, -size / 2, -size / 2, size, size);
  if (body.flashFrames > 0) {
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = 0.6;
    ctx.drawImage(spr, -size / 2, -size / 2, size, size);
  }
  ctx.restore();

  if (body.buffs.includes('giant') || body.buffs.includes('berserk')) {
    ctx.save();
    ctx.translate(body.x, body.y - r * 0.35);
    ctx.strokeStyle = body.buffs.includes('giant') ? 'rgba(255,207,63,0.65)' : 'rgba(255,138,42,0.65)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, size * 0.52, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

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

  if (body.alive || body.role === 'primary' || body.role === 'boss') {
    drawWeapon(ctx, body, time);
  }
}

/* Projectiles, beams, pillars, crate                                  */
/* ------------------------------------------------------------------ */

export function drawProjectile(ctx: CanvasRenderingContext2D, p: Projectile, time: number): void {
  const isArrow = p.kind === 'arrow';
  const spr = getCachedSprite(spriteUrl('projectiles', isArrow ? 'arrow' : 'glaive'));
  if (!spr) return;
  const sc = Math.max(0.9, p.radius / 8);
  ctx.save();
  ctx.translate(p.x, p.y);
  if (isArrow) {
    ctx.save();
    ctx.rotate(p.angle);
    const grd = ctx.createLinearGradient(-64 * sc, 0, 8 * sc, 0);
    grd.addColorStop(0, rgba(p.color, 0));
    grd.addColorStop(1, rgba(p.accent, 0.85));
    ctx.strokeStyle = grd;
    ctx.lineWidth = 7 * sc;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-64 * sc, 0);
    ctx.lineTo(0, 0);
    ctx.stroke();
    ctx.restore();
    ctx.rotate(p.angle + Math.PI / 2);
    const size = 46 * sc;
    ctx.drawImage(spr, -size / 2, -size / 2, size, size);
  } else {
    ctx.rotate(p.angle + time * p.spin);
    const size = 50 * sc;
    ctx.beginPath();
    ctx.arc(0, 0, size * 0.46, 0, Math.PI * 2);
    ctx.strokeStyle = rgba(p.accent, 0.3);
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.drawImage(spr, -size / 2, -size / 2, size, size);
  }
  ctx.restore();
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
