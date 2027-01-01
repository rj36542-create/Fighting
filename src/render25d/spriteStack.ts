import type {SpriteSheetVFXPlayer} from './vfxSpritePlayer';
import { P, alpha as paintAlpha } from '../theme/palette';
import { drawAnimatedWeapon } from './weaponAnimator';
import { PALETTE } from '../theme/palette';
import type { Archetype } from '../fighters/types';
import type { Beam, FighterBody, Pillar, Projectile } from '../physics/engine';
import type { CrateState } from '../physics/escalation';
import { fontString, roundRectPath, drawText } from './text';
import { getCachedSprite, spriteUrl } from './spriteCache';

const INK = PALETTE.ink;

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
  ctx.fillStyle = paintAlpha(P.DEEP_INK,0.42 * alpha);
  ctx.beginPath();
  ctx.ellipse(x, y + radius * 0.66, radius * 1.08, radius * 0.52, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = paintAlpha(P.DEEP_INK,0.22 * alpha);
  ctx.beginPath();
  ctx.ellipse(x, y + radius * 0.62, radius * 1.3, radius * 0.64, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

export function drawWeapon(ctx:CanvasRenderingContext2D,body:FighterBody,time:number,introT?:number):void {
  drawAnimatedWeapon(ctx,body,time,introT);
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
  const s = radius * 3.0;
  ctx.save();
  ctx.translate(x, y);
  if (opts.phase) ctx.rotate(Math.sin(opts.phase) * 0.05);
  ctx.shadowOffsetY=3;
  ctx.drawImage(spr, -s / 2, -s / 2, s, s);
  ctx.restore();
  void color;
  void accent;
}

export function drawFighter(ctx:CanvasRenderingContext2D,body:FighterBody,time:number,introT?:number,vfx?:SpriteSheetVFXPlayer):void {
  if(body.alive)drawAnimatedWeapon(ctx,body,time,introT,vfx);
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
    const grd = rgba(p.accent, 0.85);ctx.strokeStyle = grd;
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
  ctx.lineCap = 'round';
  const passes: Array<[number, string]> = [
    [beam.width * 2.1 * t, rgba(beam.color, 0.24 * t)],
    [beam.width * 1.2 * t, rgba(beam.color, 0.6 * t)],
    [beam.width * 0.6 * t, rgba(beam.accent, 0.9 * t)],
    [beam.width * 0.24 * t, paintAlpha(P.WARM_PAPER,0.95 * t)],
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
    ctx.fillStyle = shade(P.LIGHT_AQUA, 0.5 + (1 - i / 6) * 0.35);
    ctx.fill();
    ctx.strokeStyle = paintAlpha(P.DEEP_INK,0.5);
    ctx.lineWidth = 2.5;
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
  const g = P.LIGHT_AQUA;ctx.fillStyle = g;
  ctx.fill();
  ctx.lineWidth = 5;
  ctx.strokeStyle = INK;
  ctx.stroke();
  // Bumper ring + chevrons (ice-blue glow).
  ctx.beginPath();
  ctx.arc(p.x, p.y, p.r * 0.72, 0, Math.PI * 2);
  ctx.strokeStyle = paintAlpha(P.DAGGER,0.55 + pulse * 0.4);
  ctx.lineWidth = 6;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(p.x, p.y, p.r * 0.42, 0, Math.PI * 2);
  ctx.fillStyle = P.WARM_PAPER;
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
  ctx.strokeStyle = paintAlpha(P.GOLD,0.35 + pulse * 0.35);
  ctx.lineWidth = 6;
  ctx.setLineDash([12, 10]);
  ctx.lineDashOffset = -time * 60;
  ctx.stroke();
  ctx.setLineDash([]);
  const glow = paintAlpha(P.GOLD,0);ctx.fillStyle = glow;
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
    ctx.fillStyle = shade(P.BOOMERANG, 0.62 + (1 - i / 3) * 0.3);
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 4;
    ctx.stroke();
  }
  roundRectPath(ctx, -W / 2, -H / 2, W, H, 12);
  const grad = P.GOLD;ctx.fillStyle = grad;
  ctx.fill();
  ctx.lineWidth = 5;
  ctx.strokeStyle = INK;
  ctx.stroke();
  // Plank lines.
  ctx.strokeStyle = paintAlpha(P.NIGHT_TEAL_DEEP,0.55);
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(-W / 2 + 8, -8);
  ctx.lineTo(W / 2 - 8, -8);
  ctx.moveTo(-W / 2 + 8, 12);
  ctx.lineTo(W / 2 - 8, 12);
  ctx.stroke();
  // Corner straps.
  ctx.fillStyle = P.ROOF_RUST;
  for (const [sx, sy] of [
    [-1, -1],
    [1, -1],
    [-1, 1],
    [1, 1],
  ]) {
    roundRectPath(ctx, sx * (W / 2) - (sx > 0 ? 14 : 0), sy * (H / 2) - (sy > 0 ? 14 : 0), 14, 14, 4);
    ctx.fill();
  }
  drawText(ctx, '?', 0, 4, { size: 56, role: 'display', fill: P.WARM_PAPER, stroke: INK, strokeWidth: 9, shadow: { dx: 0, dy: 4, color: INK } });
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
    ctx.fillStyle = i % 2 ? P.MOON_CREAM : P.GOLD;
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
