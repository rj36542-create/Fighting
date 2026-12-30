import { listStarterFighters } from '../fighters/registry';
import type { FighterDef } from '../fighters/types';
import { MatchEngine, type FighterBody } from '../physics/engine';
import { drawMagmaField, PALETTE } from '../render25d/arenas';
import { drawContactShadow, drawPuck, drawFighter } from '../render25d/spriteStack';

/**
 * V2 asset quality-gate sheet (1920 x 1080):
 * all 12 fighters + their layered 2.5D weapons + active Overdrive glow + a live
 * bubbling magma hazard field, rendered with the REAL in-game renderer.
 * Route: ?mode=assetsheet
 */

const DISPLAY = "'Lilita One', 'Titan One', Impact, sans-serif";
const MONO = "'JetBrains Mono', ui-monospace, 'Courier New', monospace";

function rr(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function label(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  font: string,
  fill: string,
  align: CanvasTextAlign = 'left',
  stroke?: string,
  strokeW = 0,
): void {
  ctx.save();
  ctx.font = font;
  ctx.textAlign = align;
  ctx.textBaseline = 'alphabetic';
  if (stroke && strokeW > 0) {
    ctx.lineJoin = 'round';
    ctx.lineWidth = strokeW;
    ctx.strokeStyle = stroke;
    ctx.strokeText(text, x, y);
  }
  ctx.fillStyle = fill;
  ctx.fillText(text, x, y);
  ctx.restore();
}

const WEAPON_ANGLE: Record<string, number> = {
  sword: -0.62,
  hammer: -0.55,
  dagger: -0.5,
  vampire: -0.72,
  clone: -0.5,
  poison: -0.62,
  bow: -0.55,
  boomerang: -0.42,
  laser: -0.42,
  magnet: -0.5,
  shield: -0.5,
  wildcard: -0.62,
};

function makeShowcaseBody(def: FighterDef): FighterBody {
  const engine = new MatchEngine(def, def, 'standard', 7, { collectEvents: false });
  const body = engine.bodies[0];
  body.alive = true;
  body.radius = 36;
  body.sizeMult = 1.28;
  body.buffs = [];
  body.shield = 0;
  body.venomStacks = 0;
  body.flashFrames = 0;
  body.squashFrames = 0;
  body.stunTimer = 0;
  body.lastStandTimer = 0;
  body.vx = 0;
  body.vy = 0;
  body.kit.hitCount = 0;
  body.kit.archetype = def.archetype;
  body.kit.chargeTimer = 0.25;
  body.weaponAngle = WEAPON_ANGLE[def.id] ?? -0.55;
  body.angle = 0;
  return body;
}

/** Overdrive aura: hot pulsing halo, rotating gold flame arcs and rising embers. */
function drawOverdriveAura(ctx: CanvasRenderingContext2D, x: number, y: number, time: number, seed: number, color: string): void {
  ctx.save();
  const pulse = 0.5 + 0.5 * Math.sin(time * 5.4 + seed * 1.7);
  const R = 116 + pulse * 7;
  const g = ctx.createRadialGradient(x, y + 6, 30, x, y + 6, R);
  g.addColorStop(0, 'rgba(255, 224, 130, 0.5)');
  g.addColorStop(0.42, 'rgba(255, 120, 50, 0.3)');
  g.addColorStop(0.75, 'rgba(255, 70, 70, 0.14)');
  g.addColorStop(1, 'rgba(255, 70, 70, 0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(x, y + 6, R, 0, Math.PI * 2);
  ctx.fill();

  // Rotating flame arcs.
  ctx.lineCap = 'round';
  for (let k = 0; k < 3; k++) {
    const a0 = time * 2.4 + k * 2.094 + seed;
    ctx.beginPath();
    ctx.arc(x, y + 4, R - 12 - k * 6, a0, a0 + 0.95);
    ctx.strokeStyle = k === 0 ? 'rgba(255, 232, 140, 0.95)' : k === 1 ? 'rgba(255, 150, 50, 0.8)' : 'rgba(255, 84, 78, 0.75)';
    ctx.lineWidth = 5 - k * 0.8;
    ctx.shadowColor = 'rgba(255, 150, 40, 0.9)';
    ctx.shadowBlur = 14;
    ctx.stroke();
  }
  ctx.shadowBlur = 0;

  // Rising embers tinted by the fighter colour.
  for (let e = 0; e < 9; e++) {
    const p = (time * (0.5 + (e % 4) * 0.13) + e * 0.29 + seed) % 1;
    const ang = e * 2.399 + seed * 0.7;
    const rad = 62 + (e % 3) * 22;
    const ex = x + Math.cos(ang) * rad;
    const ey = y + 12 - p * 76 + Math.sin(ang) * rad * 0.35;
    ctx.globalAlpha = (1 - p) * 0.9;
    ctx.fillStyle = e % 2 === 0 ? '#ffe27a' : color;
    ctx.beginPath();
    ctx.arc(ex, ey, 3.2 - p * 1.6, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

export function renderAssetSheet(canvas: HTMLCanvasElement, timeMs: number): void {
  const W = 1920;
  const H = 1080;
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const time = timeMs / 1000;

  // ---------- Background: warm tabletop with a faint top-down tile grid ----------
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#1a1410');
  bg.addColorStop(0.55, '#120d0a');
  bg.addColorStop(1, '#0a0706');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  ctx.save();
  ctx.globalAlpha = 0.06;
  ctx.strokeStyle = '#ffd9a0';
  ctx.lineWidth = 2;
  for (let gx = -H; gx < W + H; gx += 96) {
    ctx.beginPath();
    ctx.moveTo(gx, 0);
    ctx.lineTo(gx + H, H);
    ctx.stroke();
  }
  ctx.restore();
  const vig = ctx.createRadialGradient(W / 2, H * 0.42, 200, W / 2, H * 0.5, 1250);
  vig.addColorStop(0, 'rgba(255, 190, 110, 0.08)');
  vig.addColorStop(0.6, 'rgba(0,0,0,0)');
  vig.addColorStop(1, 'rgba(0,0,0,0.62)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, W, H);

  // ---------- Header ----------
  label(ctx, 'ARENA CHAOS', 44, 62, `400 54px ${DISPLAY}`, PALETTE.paper, 'left', PALETTE.ink, 10);
  label(ctx, 'V2 - 2.5D ASSET SHEET', 388, 60, `800 30px ${MONO}`, PALETTE.gold, 'left', PALETTE.ink, 6);
  label(ctx, '12 FIGHTERS  /  12 LAYERED WEAPONS  /  OVERDRIVE GLOW  /  BUBBLING MAGMA', 1876, 58, `700 20px ${MONO}`, '#cfe0ff', 'right');
  ctx.fillStyle = PALETTE.gold;
  ctx.fillRect(44, 78, 1832, 4);
  ctx.fillStyle = 'rgba(255,255,255,0.18)';
  ctx.fillRect(44, 82, 1832, 1);

  // ---------- 6 x 2 fighter cells ----------
  const defs = listStarterFighters().slice(0, 12);
  const marginX = 40;
  const gapX = 14;
  const gapY = 10;
  const cellW = (W - marginX * 2 - gapX * 5) / 6;
  const cellH = 348;
  const gridY = 98;

  for (let i = 0; i < defs.length; i++) {
    const def = defs[i];
    const col = i % 6;
    const row = Math.floor(i / 6);
    const x = marginX + col * (cellW + gapX);
    const y = gridY + row * (cellH + gapY);
    const cx = x + cellW / 2;

    // Cell panel.
    const panel = ctx.createLinearGradient(0, y, 0, y + cellH);
    panel.addColorStop(0, 'rgba(38, 47, 70, 0.94)');
    panel.addColorStop(0.55, 'rgba(20, 26, 42, 0.96)');
    panel.addColorStop(1, 'rgba(11, 15, 25, 0.97)');
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.55)';
    ctx.shadowBlur = 18;
    ctx.shadowOffsetY = 8;
    rr(ctx, x, y, cellW, cellH, 20);
    ctx.fillStyle = panel;
    ctx.fill();
    ctx.restore();
    rr(ctx, x, y, cellW, cellH, 20);
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.1)';
    ctx.stroke();
    rr(ctx, x + 5, y + 5, cellW - 10, cellH - 10, 16);
    ctx.lineWidth = 2;
    ctx.strokeStyle = `${def.color}88`;
    ctx.stroke();
    // Color wash at the top of the cell.
    const wash = ctx.createRadialGradient(cx, y + 150, 10, cx, y + 150, 190);
    wash.addColorStop(0, `${def.color}40`);
    wash.addColorStop(1, `${def.color}00`);
    ctx.save();
    rr(ctx, x, y, cellW, cellH, 20);
    ctx.clip();
    ctx.fillStyle = wash;
    ctx.fillRect(x, y, cellW, cellH);
    ctx.restore();

    // Top tags: index + OVERDRIVE chip.
    label(ctx, `#${String(i + 1).padStart(2, '0')}`, x + 14, y + 26, `800 14px ${MONO}`, 'rgba(255,255,255,0.5)');
    ctx.save();
    rr(ctx, x + cellW - 98, y + 11, 86, 21, 10);
    ctx.fillStyle = 'rgba(255, 196, 60, 0.2)';
    ctx.fill();
    ctx.lineWidth = 1.6;
    ctx.strokeStyle = 'rgba(255, 210, 90, 0.85)';
    ctx.stroke();
    ctx.restore();
    label(ctx, 'OVERDRIVE', x + cellW - 55, y + 26, `800 12px ${MONO}`, '#ffe08a', 'center');

    // Showcase body.
    const body = makeShowcaseBody(def);
    const fy = y + 170;
    body.x = cx;
    body.y = fy;

    // Ground contact shadow under the whole stack + overdrive aura behind.
    drawContactShadow(ctx, cx, fy + 42, 62, 0.9);
    drawOverdriveAura(ctx, cx, fy, time, i * 0.61, def.accent);

    // Real in-game renderer: layered 2.5D puck + weapon.
    drawFighter(ctx, body, time + i * 0.17);

    // Labels.
    label(ctx, def.name, cx, y + cellH - 48, `400 27px ${DISPLAY}`, PALETTE.paper, 'center', PALETTE.ink, 7);
    label(ctx, def.title.toUpperCase(), cx, y + cellH - 27, `800 11px ${MONO}`, PALETTE.gold, 'center');
    label(ctx, def.hook, cx, y + cellH - 11, `600 11px ${MONO}`, 'rgba(214, 226, 248, 0.82)', 'center');
  }

  // ---------- Bottom strip: magma + last stand glow ----------
  const stripY = gridY + cellH * 2 + gapY + 10;
  const stripH = H - stripY - 22;

  // Panel A: large live magma hazard band.
  const aX = marginX;
  const aW = 1130;
  rr(ctx, aX, stripY, aW, stripH, 20);
  ctx.fillStyle = '#1b0d08';
  ctx.fill();
  ctx.save();
  rr(ctx, aX, stripY, aW, stripH, 20);
  ctx.clip();
  drawMagmaField(ctx, aX, stripY + 26, aW, stripH - 26, time);
  ctx.restore();
  rr(ctx, aX, stripY, aW, stripH, 20);
  ctx.lineWidth = 4;
  ctx.strokeStyle = 'rgba(255, 170, 70, 0.85)';
  ctx.shadowColor = 'rgba(255, 120, 30, 0.9)';
  ctx.shadowBlur = 16;
  ctx.stroke();
  ctx.shadowBlur = 0;
  // Title plate.
  ctx.save();
  rr(ctx, aX + 16, stripY - 12, 430, 34, 12);
  ctx.fillStyle = '#141824';
  ctx.fill();
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = PALETTE.gold;
  ctx.stroke();
  ctx.restore();
  label(ctx, 'BUBBLING MAGMA HAZARD BAND - LIVE', aX + 32, stripY + 12, `800 16px ${MONO}`, PALETTE.gold);

  // Panel B: single magma tile 1 x 1.
  const bX = aX + aW + 16;
  const bW = 300;
  rr(ctx, bX, stripY, bW, stripH, 20);
  ctx.fillStyle = '#1b0d08';
  ctx.fill();
  const tile = Math.min(bW - 44, stripH - 54);
  const tx = bX + 22;
  const ty = stripY + 38;
  ctx.save();
  rr(ctx, tx, ty, tile, tile, 14);
  ctx.clip();
  drawMagmaField(ctx, tx, ty, tile, tile, time + 1.7);
  ctx.restore();
  rr(ctx, tx, ty, tile, tile, 14);
  ctx.lineWidth = 3;
  ctx.strokeStyle = 'rgba(255, 200, 110, 0.9)';
  ctx.stroke();
  label(ctx, 'MAGMA TILE 1x1', bX + bW / 2, stripY + 26, `800 15px ${MONO}`, PALETTE.gold, 'center');

  // Panel C: 1-HP Last Stand + peak Overdrive sample.
  const cX = bX + bW + 16;
  const cW = W - marginX - cX;
  rr(ctx, cX, stripY, cW, stripH, 20);
  const cg = ctx.createLinearGradient(0, stripY, 0, stripY + stripH);
  cg.addColorStop(0, '#3a1512');
  cg.addColorStop(0.5, '#241018');
  cg.addColorStop(1, '#120b14');
  ctx.fillStyle = cg;
  ctx.fill();
  rr(ctx, cX, stripY, cW, stripH, 20);
  ctx.lineWidth = 4;
  ctx.strokeStyle = '#ffcf3f';
  ctx.stroke();

  const scx = cX + cW * 0.5;
  const scy = stripY + stripH * 0.54;
  // Big last-stand aura + lightning arcs.
  const lsPulse = 0.5 + 0.5 * Math.sin(time * 16);
  const lg = ctx.createRadialGradient(scx, scy, 40, scx, scy, 150 + lsPulse * 14);
  lg.addColorStop(0, 'rgba(255, 245, 200, 0.95)');
  lg.addColorStop(0.3, 'rgba(255, 196, 60, 0.65)');
  lg.addColorStop(0.65, 'rgba(255, 80, 60, 0.3)');
  lg.addColorStop(1, 'rgba(255, 80, 60, 0)');
  ctx.fillStyle = lg;
  ctx.beginPath();
  ctx.arc(scx, scy, 160 + lsPulse * 14, 0, Math.PI * 2);
  ctx.fill();
  ctx.save();
  ctx.lineJoin = 'round';
  for (let k = 0; k < 5; k++) {
    const a = k * 1.2566 + time * 0.6;
    ctx.beginPath();
    let px = scx + Math.cos(a) * 58;
    let py = scy + Math.sin(a) * 58;
    ctx.moveTo(px, py);
    for (let s = 1; s <= 4; s++) {
      const rr2 = 58 + s * 20;
      const wob = (s % 2 === 0 ? 0.16 : -0.16) * (k + 1) * 0.4;
      px = scx + Math.cos(a + wob) * rr2;
      py = scy + Math.sin(a + wob) * rr2 - 6;
      ctx.lineTo(px, py);
    }
    ctx.strokeStyle = 'rgba(255, 236, 150, 0.9)';
    ctx.lineWidth = 3;
    ctx.shadowColor = 'rgba(255, 200, 60, 0.95)';
    ctx.shadowBlur = 12;
    ctx.stroke();
  }
  ctx.restore();
  // Hero puck (shield fighter) at 1 HP.
  const showcase = makeShowcaseBody(defs[5] ?? defs[0]);
  showcase.x = scx;
  showcase.y = scy;
  showcase.radius = 44;
  showcase.sizeMult = 1.05;
  showcase.weaponAngle = -0.5;
  showcase.kit.chargeTimer = 0.25;
  drawFighter(ctx, showcase, time);
  label(ctx, 'LAST STAND / PEAK OVERDRIVE', cX + cW / 2, stripY + 34, `800 17px ${MONO}`, PALETTE.gold, 'center', PALETTE.ink, 5);
  label(ctx, '1 HP  -  +75% SPEED  -  +60% POWER', cX + cW / 2, stripY + stripH - 18, `800 14px ${MONO}`, '#ffe2df', 'center');

  // ---------- Footer tag ----------
  label(ctx, 'RENDERED BY THE IN-GAME 2.5D SPRITE-STACKER  /  ICONS: GAME-ICONS.NET (CC BY 3.0)  /  SFX: KENNEY (CC0)', W / 2, H - 6, `700 12px ${MONO}`, 'rgba(255,255,255,0.42)', 'center');
  void drawPuck;
}
