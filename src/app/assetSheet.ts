import { listStarterFighters } from '../fighters/registry';
import type { FighterDef } from '../fighters/types';
import { MatchEngine, type FighterBody } from '../physics/engine';
import { PALETTE } from '../render25d/arenas';
import { drawContactShadow, drawFighter, drawWeapon } from '../render25d/spriteStack';
import { drawBeveledTile, drawPowerTile } from '../render25d/territoryTiles';

/**
 * V3 asset quality-gate sheet (1920 x 1080):
 * all 12 fighters + their full-size 2.5D weapons + flipped 2.5D territory tiles +
 * in-grid Power-Up Tiles + 5s Exponential Doubling scale preview.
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
  sword: -0.58,
  hammer: -0.52,
  dagger: -0.46,
  vampire: -0.78,
  clone: -0.48,
  poison: -0.58,
  bow: -0.5,
  boomerang: -0.42,
  laser: -0.38,
  magnet: -0.48,
  shield: -0.46,
  wildcard: -0.54,
};

function makeShowcaseBody(def: FighterDef): FighterBody {
  const engine = new MatchEngine(def, def, 'standard', 7, { collectEvents: false });
  const body = engine.bodies[0];
  body.alive = true;
  body.radius = def.radius;
  body.sizeMult = 1.12;
  body.buffs = [];
  body.shield = 0;
  body.venomStacks = 0;
  body.flashFrames = 0;
  body.squashFrames = 0;
  body.stunTimer = 0;
  body.lastStandTimer = 0;
  body.vx = Math.cos(-0.45) * 420;
  body.vy = Math.sin(-0.45) * 420;
  body.kit.hitCount = 0;
  body.kit.archetype = def.archetype;
  body.kit.chargeTimer = 0.9;
  body.kit.laserChargeTime = 1.15;
  body.weaponAngle = WEAPON_ANGLE[def.id] ?? -0.52;
  body.angle = 0;
  return body;
}

export function renderAssetSheet(canvas: HTMLCanvasElement, timeMs: number): void {
  const W = 1920;
  const H = 1080;
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const time = timeMs / 1000;

  // ---------- Background ----------
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#1a1410');
  bg.addColorStop(0.55, '#120d0a');
  bg.addColorStop(1, '#090706');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  ctx.save();
  ctx.globalAlpha = 0.05;
  ctx.strokeStyle = '#ffd9a0';
  ctx.lineWidth = 2;
  for (let gx = -H; gx < W + H; gx += 96) {
    ctx.beginPath();
    ctx.moveTo(gx, 0);
    ctx.lineTo(gx + H, H);
    ctx.stroke();
  }
  ctx.restore();

  // ---------- Header ----------
  label(ctx, 'ARENA CHAOS', 44, 60, `400 54px ${DISPLAY}`, PALETTE.paper, 'left', PALETTE.ink, 10);
  label(ctx, 'V3 - 2.5D ASSET QUALITY GATE', 388, 58, `800 28px ${MONO}`, PALETTE.gold, 'left', PALETTE.ink, 6);
  label(ctx, '12 CRAFTED FIGHTERS & WEAPONS  /  2.5D TERRITORY TILES  /  POWER-UP TILES', 1876, 56, `700 18px ${MONO}`, '#cfe0ff', 'right');
  ctx.fillStyle = PALETTE.gold;
  ctx.fillRect(44, 76, 1832, 4);
  ctx.fillStyle = 'rgba(255,255,255,0.18)';
  ctx.fillRect(44, 80, 1832, 1);

  // ---------- 6 x 2 fighter cells ----------
  const defs = listStarterFighters().slice(0, 12);
  const marginX = 40;
  const gapX = 14;
  const gapY = 10;
  const cellW = (W - marginX * 2 - gapX * 5) / 6;
  const cellH = 348;
  const gridY = 96;

  for (let i = 0; i < defs.length; i++) {
    const def = defs[i];
    const col = i % 6;
    const row = Math.floor(i / 6);
    const x = marginX + col * (cellW + gapX);
    const y = gridY + row * (cellH + gapY);
    const cx = x + cellW / 2;

    const panel = ctx.createLinearGradient(0, y, 0, y + cellH);
    panel.addColorStop(0, 'rgba(36, 46, 68, 0.95)');
    panel.addColorStop(0.55, 'rgba(19, 25, 40, 0.97)');
    panel.addColorStop(1, 'rgba(11, 15, 25, 0.98)');
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.55)';
    ctx.shadowBlur = 16;
    ctx.shadowOffsetY = 8;
    rr(ctx, x, y, cellW, cellH, 20);
    ctx.fillStyle = panel;
    ctx.fill();
    ctx.restore();

    rr(ctx, x, y, cellW, cellH, 20);
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(255,255,255,0.1)';
    ctx.stroke();
    rr(ctx, x + 5, y + 5, cellW - 10, cellH - 10, 16);
    ctx.lineWidth = 2;
    ctx.strokeStyle = `${def.color}88`;
    ctx.stroke();

    // Soft radial spotlight inside cell (clipped so nothing spills out).
    ctx.save();
    rr(ctx, x + 4, y + 4, cellW - 8, cellH - 8, 16);
    ctx.clip();
    const wash = ctx.createRadialGradient(cx, y + 160, 10, cx, y + 160, 165);
    wash.addColorStop(0, `${def.color}40`);
    wash.addColorStop(1, `${def.color}00`);
    ctx.fillStyle = wash;
    ctx.fillRect(x, y, cellW, cellH);

    // Top tags: index + direction style chip.
    label(ctx, `#${String(i + 1).padStart(2, '0')}`, x + 14, y + 26, `800 13px ${MONO}`, 'rgba(255,255,255,0.55)');
    const dirLabel = (def.directionStyle ?? 'DIRECTIONAL').split(' ')[0];
    rr(ctx, x + cellW - 108, y + 11, 96, 21, 10);
    ctx.fillStyle = 'rgba(255, 207, 63, 0.16)';
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = 'rgba(255, 207, 63, 0.72)';
    ctx.stroke();
    label(ctx, dirLabel, x + cellW - 60, y + 26, `800 11px ${MONO}`, '#ffe08a', 'center');

    // Showcase body shifted slightly left-down so long weapons (sword/scythe) sit proudly inside the frame.
    const body = makeShowcaseBody(def);
    const fx = cx - 22;
    const fy = y + 186;
    body.x = fx;
    body.y = fy;

    drawContactShadow(ctx, fx, fy + 40, 56, 0.85);
    drawFighter(ctx, body, time + i * 0.19);
    ctx.restore();

    // Labels.
    label(ctx, def.name, cx, y + cellH - 50, `400 27px ${DISPLAY}`, PALETTE.paper, 'center', PALETTE.ink, 7);
    label(ctx, def.title.toUpperCase(), cx, y + cellH - 30, `800 11px ${MONO}`, PALETTE.gold, 'center');
    label(ctx, def.directionStyle ?? def.hook, cx, y + cellH - 13, `700 10px ${MONO}`, 'rgba(214, 226, 248, 0.86)', 'center');
  }

  // ---------- Bottom strip: 2.5D Territory Tiles + Power-Up Tiles + 5s Doubling ----------
  const stripY = gridY + cellH * 2 + gapY + 12;
  const stripH = H - stripY - 24;

  // Panel A: 2.5D Flipped Territory Grid Preview (Crimson vs Cyan with Flip Pop)
  const aX = marginX;
  const aW = 790;
  rr(ctx, aX, stripY, aW, stripH, 20);
  ctx.fillStyle = '#121723';
  ctx.fill();
  rr(ctx, aX, stripY, aW, stripH, 20);
  ctx.lineWidth = 3.5;
  ctx.strokeStyle = 'rgba(255, 207, 63, 0.65)';
  ctx.stroke();

  label(ctx, '2.5D TERRITORY TILES (50/50 CONQUEST + FLIP POP)', aX + 20, stripY + 28, `800 15px ${MONO}`, PALETTE.gold);

  const cols = 14;
  const rows = 4;
  const tileW = 50;
  const tileH = 44;
  const gx0 = aX + 42;
  const gy0 = stripY + 46;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const tx = gx0 + c * tileW;
      const ty = gy0 + r * tileH;
      const diag = c + r * 0.8;
      const isRed = diag < 7.5;
      const isFlipping = Math.abs(diag - 7.5) < 0.9;
      const colHex = isRed ? '#ef4444' : '#22d3ee';
      const accHex = isRed ? '#ffc4bd' : '#cffafe';
      drawBeveledTile(ctx, tx, ty, tileW, tileH, colHex, accHex, {
        flash: isFlipping ? 0.82 : 0,
        scale: isFlipping ? 1.14 : 1,
      });
    }
  }

  // Panel B: In-Grid Power-Up Tiles
  const bX = aX + aW + 16;
  const bW = 490;
  rr(ctx, bX, stripY, bW, stripH, 20);
  ctx.fillStyle = '#121723';
  ctx.fill();
  rr(ctx, bX, stripY, bW, stripH, 20);
  ctx.lineWidth = 3.5;
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.72)';
  ctx.stroke();
  label(ctx, 'GRID POWER-UP TILES', bX + bW / 2, stripY + 28, `800 15px ${MONO}`, '#7dd3fc', 'center');

  const ptKinds: Array<{ kind: 'surge_bomb' | 'nova_cross' | 'overclock'; name: string; sub: string }> = [
    { kind: 'surge_bomb', name: 'SURGE BOMB', sub: '5x5 TILE BLAST' },
    { kind: 'nova_cross', name: 'NOVA CROSS', sub: 'ROW + COL SWEEP' },
    { kind: 'overclock', name: 'OVERCLOCK', sub: '2x RADIUS + SPD' },
  ];
  for (let k = 0; k < ptKinds.length; k++) {
    const px = bX + 28 + k * 150;
    const py = stripY + 62;
    drawBeveledTile(ctx, px + 18, py, 96, 96, '#1e293b', '#475569');
    drawPowerTile(ctx, px + 18, py, 96, 96, ptKinds[k].kind, time);
    label(ctx, ptKinds[k].name, px + 66, py + 124, `800 13px ${MONO}`, PALETTE.paper, 'center');
    label(ctx, ptKinds[k].sub, px + 66, py + 143, `700 11px ${MONO}`, '#94a3b8', 'center');
  }

  // Panel C: 5-Second Exponential Power Doubling Sequence
  const cX = bX + bW + 16;
  const cW = W - marginX - cX;
  rr(ctx, cX, stripY, cW, stripH, 20);
  const cg = ctx.createLinearGradient(0, stripY, 0, stripY + stripH);
  cg.addColorStop(0, '#2c1914');
  cg.addColorStop(1, '#12101a');
  ctx.fillStyle = cg;
  ctx.fill();
  rr(ctx, cX, stripY, cW, stripH, 20);
  ctx.lineWidth = 3.5;
  ctx.strokeStyle = PALETTE.gold;
  ctx.stroke();
  label(ctx, '5s ASYMMETRIC DOUBLING', cX + cW / 2, stripY + 28, `800 15px ${MONO}`, PALETTE.gold, 'center');

  // Physical doubling: 1x -> 4x -> 16x real sword instances drawn by the renderer.
  const tiers = [1, 4, 16];
  const times = ['0:00 · 1x', '0:10 · 4x', '0:20 · 16x'];
  const cellT = 138;
  for (let i = 0; i < tiers.length; i++) {
    const bx = cX + 14 + i * (cellT + 8);
    const by = stripY + 54;
    rr(ctx, bx, by, cellT, 172, 12);
    ctx.fillStyle = 'rgba(255, 207, 63, 0.14)';
    ctx.fill();
    ctx.lineWidth = 2.2;
    ctx.strokeStyle = PALETTE.gold;
    ctx.stroke();
    ctx.save();
    rr(ctx, bx, by, cellT, 172, 12);
    ctx.clip();
    const demo = makeShowcaseBody(defs.find((d) => d.id === 'sword') ?? defs[0]);
    demo.x = 0;
    demo.y = 0;
    demo.weaponCount = tiers[i];
    demo.weaponAngle = -Math.PI / 2;
    demo.sizeMult = 1.0;
    ctx.translate(bx + cellT / 2, by + 86);
    const fit = tiers[i] === 1 ? 1.25 : tiers[i] === 4 ? 0.92 : 0.52;
    ctx.scale(fit, fit);
    drawWeapon(ctx, demo, time);
    ctx.restore();
    label(ctx, times[i], bx + cellT / 2, by + 160, `800 11px ${MONO}`, '#cbd5e1', 'center');
  }

  label(ctx, 'V3 QUALITY GATE · 12 UNMISTAKABLE 2.5D ASSETS + TERRITORY TILES · LOCKED 60 FPS', W / 2, H - 6, `700 12px ${MONO}`, 'rgba(255,255,255,0.45)', 'center');
}
