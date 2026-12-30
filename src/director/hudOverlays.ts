import { DIRECTOR, SAFE, VIEW } from '../config/layout';
import { PALETTE } from '../config/palette';
import { getFighter } from '../fighters/registry';
import type { ChaosRuleDef, FighterDef } from '../fighters/types';
import { overdriveFor, type MatchEngine } from '../physics/engine';
import { clamp, easeInOutCubic, easeOutBack, easeOutCubic, lerp } from '../physics/rng';
import type { Camera } from '../render25d/camera';
import type { PhysicsCards } from '../render25d/physicsCards';
import { drawEmblem, drawPuck } from '../render25d/spriteStack';
import { drawCard, drawText, fitSize, fontString, formatClock, measureText, roundRectPath, wrapLines } from '../render25d/text';
import type { LeaderboardData, MatchResultSummary, RankedEntry } from '../state/leaderboard';

export type DirectorPhase = 'intro' | 'fight' | 'ko' | 'outro' | 'finished';

export interface Banner {
  id: number;
  kind: string;
  title: string;
  subtitle?: string;
  color: string;
  /** Timeline second when the banner popped. */
  startT: number;
  duration: number;
}

export interface OutroData {
  summary: MatchResultSummary;
  rowsBefore: RankedEntry[];
  rowsAfter: RankedEntry[];
  leaderboardBefore: LeaderboardData;
  leaderboardAfter: LeaderboardData;
  winnerDef: FighterDef;
  loserDef: FighterDef;
  hasWinnerStrip: boolean;
}

export interface HudState {
  phase: DirectorPhase;
  introT: number;
  /** Seconds since the bell (used for the intro card exit animation). */
  exitT: number;
  fightElapsed: number;
  koT: number;
  outroT: number;
  timelineT: number;
  dt: number;
  defA: FighterDef;
  defB: FighterDef;
  chaos: ChaosRuleDef;
  engine: MatchEngine;
  rankA: number | null;
  rankB: number | null;
  banners: Banner[];
  outro: OutroData | null;
  cards: PhysicsCards;
  camera: Camera;
  showSafeGuides?: boolean;
}

/** V2 shared geometry: centered on the 1080px logical canvas (x 56 → 1024, cx 540). */
export const OUTRO_GEOM = {
  x: 56,
  w: 968,
  cx: 540,
  titleY: 78,
  subY: 136,
  panelY: 160,
  rowH: 100,
  rowGap: 8,
  pad: 14,
  panelH: 556,
  stripH: 124,
  stripGap: 14,
  nextH: 90,
  winnerStripH: 88,
  bannerY: 1228,
  bannerH: 246,
  cardsFloorY: 1168,
} as const;

export function outroLayout(hasWinnerStrip: boolean): { panelBottom: number; stripY: number; nextY: number; bannerY: number } {
  const G = OUTRO_GEOM;
  const panelBottom = G.panelY + G.panelH;
  const stripY = hasWinnerStrip ? panelBottom + G.winnerStripH + 16 : panelBottom + 14;
  const nextY = stripY + G.stripH + 14;
  return { panelBottom, stripY, nextY, bannerY: G.bannerY };
}

/** Spring pop: 0 -> 1.18 -> 0.96 -> 1.0 over `dur` seconds. */
export function springPop(t: number, dur = 14 / 60): number {
  if (t <= 0) return 0;
  if (t >= dur) return 1;
  const u = t / dur;
  if (u < 0.45) return 1.18 * easeOutCubic(u / 0.45);
  if (u < 0.78) return 1.18 - 0.22 * easeInOutCubic((u - 0.45) / 0.33);
  return 0.96 + 0.04 * easeOutCubic((u - 0.78) / 0.22);
}

/** Spring slide with overshoot: 0 -> 1.06 -> 1.0. */
function springSlide(t: number, dur = 0.42): number {
  if (t <= 0) return 0;
  if (t >= dur) return 1;
  return easeOutBack(clamp(t / dur, 0, 1), 1.25);
}

function withAlpha(hex: string, alpha: number): string {
  const h = hex.replace('#', '');
  const full = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
  const n = parseInt(full, 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
}

function ink(alpha = 1): string {
  return `rgba(20, 24, 36, ${alpha})`;
}

function drawTape(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, rotation: number, fill = '#ffcf3f'): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rotation);
  roundRectPath(ctx, -w / 2, -h / 2, w, h, 4);
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = PALETTE.ink;
  ctx.stroke();
  ctx.globalAlpha = 0.25;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(-w / 2 + 6, -h / 2 + 5, w - 12, 5);
  ctx.restore();
}

function flameGlyph(ctx: CanvasRenderingContext2D, x: number, y: number, s: number): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.beginPath();
  ctx.moveTo(0, -s);
  ctx.bezierCurveTo(s * 0.9, -s * 0.25, s * 0.85, s * 0.75, 0, s);
  ctx.bezierCurveTo(-s * 0.85, s * 0.75, -s * 0.95, -s * 0.2, -s * 0.25, -s * 0.5);
  ctx.bezierCurveTo(-s * 0.35, s * 0.05, 0, s * 0.1, 0, -s);
  ctx.closePath();
  ctx.fillStyle = '#ff8a2a';
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = PALETTE.ink;
  ctx.lineJoin = 'round';
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(0, -s * 0.15);
  ctx.bezierCurveTo(s * 0.45, s * 0.2, s * 0.35, s * 0.7, 0, s * 0.75);
  ctx.bezierCurveTo(-s * 0.4, s * 0.7, -s * 0.45, s * 0.2, 0, -s * 0.15);
  ctx.fillStyle = '#ffe066';
  ctx.fill();
  ctx.restore();
}

function starburst(ctx: CanvasRenderingContext2D, cx: number, cy: number, outer: number, inner: number, points: number, fill: string, stroke: string, lineWidth: number, rotation = 0): void {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(rotation);
  ctx.beginPath();
  for (let i = 0; i < points * 2; i++) {
    const a = (i * Math.PI) / points;
    const r = i % 2 === 0 ? outer : inner;
    ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.lineWidth = lineWidth;
  ctx.lineJoin = 'round';
  ctx.strokeStyle = stroke;
  ctx.stroke();
  ctx.restore();
}

/* ------------------------------------------------------------------ */
/* Comment-bait word anchors (measured with the exact banner fonts)    */
/* ------------------------------------------------------------------ */

export interface WordAnchor {
  text: string;
  x: number;
  y: number;
  size: number;
  line: 1 | 2;
}

let cachedAnchors: WordAnchor[] | null = null;
let measureCtx: CanvasRenderingContext2D | null = null;

function getMeasureCtx(): CanvasRenderingContext2D | null {
  if (measureCtx) return measureCtx;
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = 8;
  c.height = 8;
  measureCtx = c.getContext('2d');
  return measureCtx;
}

/** Line-2 word texts and their detach times (seconds after the banner lands). */
export const BAIT_LINE2_WORDS = ['COMMENT:', 'NAME', '+', 'POWER'] as const;
export const BAIT_LINE2_DETACH = [0.55, 0.79, 1.03, 1.27] as const;

/**
 * Word centres for "WANT YOUR FIGHTER NEXT?" / "COMMENT: NAME + 1 POWER",
 * measured with the exact banner fonts.
 */
export function commentBaitWordAnchors(): WordAnchor[] {
  if (cachedAnchors) return cachedAnchors;
  const m = getMeasureCtx();
  if (!m) return [];
  const out: WordAnchor[] = [];
  const lines: Array<[1 | 2, string, number, number]> = [
    [1, 'WANT YOUR FIGHTER NEXT?', 58, OUTRO_GEOM.bannerY + 78],
    [2, 'COMMENT: NAME + 1 POWER', 54, OUTRO_GEOM.bannerY + 162],
  ];
  for (const [line, text, size, y] of lines) {
    m.save();
    m.font = fontString(size, 'display', 400);
    const words = text.split(' ');
    let idx = 0;
    for (const word of words) {
      const start = text.indexOf(word, idx);
      const prefixW = m.measureText(text.slice(0, start)).width;
      const w = m.measureText(word).width;
      out.push({ text: word, x: OUTRO_GEOM.cx - m.measureText(text).width / 2 + prefixW + w / 2, y, size, line });
      idx = start + word.length;
    }
    m.restore();
  }
  cachedAnchors = out;
  return out;
}

/** Word centres for the four words of "COMMENT: NAME + 1 POWER" (line 2). */
export function commentBaitLine2Anchors(): WordAnchor[] {
  const all = commentBaitWordAnchors();
  if (all.length < 4) {
    // Fallback before fonts/canvas exist: rough evenly spaced anchors.
    return BAIT_LINE2_WORDS.map((text, i) => ({
      text,
      x: OUTRO_GEOM.cx + (i - 1.5) * 180,
      y: OUTRO_GEOM.bannerY + 162,
      size: 54,
      line: 2 as const,
    }));
  }
  return all.filter((a) => a.line === 2);
}

/* ------------------------------------------------------------------ */
/* HUD renderer                                                        */
/* ------------------------------------------------------------------ */

export class HudRenderer {
  private lagHp: [number, number] = [0, 0];
  private lagInit = false;
  private lastPill: [string, string] = ['', ''];
  private pillChangedAt: [number, number] = [-10, -10];

  reset(): void {
    this.lagHp = [0, 0];
    this.lagInit = false;
    this.lastPill = ['', ''];
    this.pillChangedAt = [-10, -10];
  }

  draw(ctx: CanvasRenderingContext2D, s: HudState): void {
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    if (s.phase === 'intro') {
      this.drawIntro(ctx, s);
    } else if (s.phase === 'fight') {
      this.drawFightHud(ctx, s);
      if (s.exitT < 0.3) this.drawIntroExit(ctx, s);
    } else if (s.phase === 'ko') {
      this.drawKo(ctx, s);
    } else {
      this.drawOutro(ctx, s);
    }
    if (s.showSafeGuides) this.drawSafeGuides(ctx);
    ctx.restore();
  }

  /* ------------------------------ intro ----------------------------- */

  private drawIntroChrome(ctx: CanvasRenderingContext2D, s: HudState, exit: number): void {
    // exit in [0,1): 0 = fully on stage, 1 = gone.
    const exitE = exit > 0 ? easeInOutCubic(clamp(exit, 0, 1)) : 0;
    const t = s.introT;

    // 1. Top banner slam (0.0s).
    if (t >= 0) {
      const drop = clamp(t / 0.34, 0, 1);
      const y = lerp(-170, 150, easeOutBack(drop, 1.35)) - exitE * 420;
      const rot = -0.022 + (1 - drop) * 0.1;
      ctx.save();
      ctx.translate(OUTRO_GEOM.cx, y);
      ctx.rotate(rot);
      ctx.globalAlpha = 1 - exitE * 0.9;
      drawCard(ctx, -420, -62, 840, 124, 22, { fill: PALETTE.panel, stroke: PALETTE.gold, strokeWidth: 6, shadowColor: '#070a12', shadowY: 10 });
      drawTape(ctx, -380, -56, 96, 28, -0.32, '#f6ead2');
      drawTape(ctx, 380, -56, 96, 28, 0.3, '#f6ead2');
      drawText(ctx, 'CHOOSE WHO WILL WIN', 0, 2, {
        size: 74,
        role: 'display',
        fill: '#ffcf3f',
        stroke: PALETTE.ink,
        strokeWidth: 11,
        shadow: { dx: 0, dy: 5, color: PALETTE.ink },
        maxWidth: 770,
        minSize: 44,
      });
      ctx.restore();
    }

    // Chaos label pill.
    const labelLocal = clamp((t - 0.22) / 0.25, 0, 1);
    if (labelLocal > 0 && exitE < 1) {
      ctx.save();
      ctx.globalAlpha = labelLocal * (1 - exitE);
      const label = `CHAOS RULE: ${s.chaos.name}`;
      const w = Math.min(840, measureText(ctx, label, { size: 23, role: 'mono', weight: 800 }) + 64);
      const y = lerp(196, 238, easeOutCubic(labelLocal)) - exitE * 380;
      drawCard(ctx, OUTRO_GEOM.cx - w / 2, y - 22, w, 44, 22, { fill: 'rgba(20,24,36,0.92)', stroke: withAlpha(PALETTE.gold, 0.6), strokeWidth: 3, shadowColor: '#070a12', shadowY: 5 });
      drawText(ctx, label, OUTRO_GEOM.cx, y + 1, { size: 23, role: 'mono', weight: 800, fill: PALETTE.paper, strokeWidth: 0, shadow: null, align: 'center', letterSpacing: '1px' });
      ctx.restore();
    }

    // 2. Challenger cards (0.5s left, 0.62s right).
    // V2: both challenger cards stay inside the centered 92% viewport (44 → 1036).
    const cardY = 322;
    const cardW = 468;
    const cardH = 356;
    const leftLocal = t - 0.5;
    const rightLocal = t - 0.62;
    if (leftLocal > 0) {
      const p = springSlide(leftLocal, 0.42);
      const x = 44 + (1 - p) * -600 - exitE * 700;
      this.drawChallengerCard(ctx, x, cardY, cardW, cardH, s.defA, s.rankA, 'left', lerp(-0.16, -0.03, clamp(p, 0, 1)), 1 - exitE);
    }
    if (rightLocal > 0) {
      const p = springSlide(rightLocal, 0.42);
      const x = 568 + (1 - p) * 620 + exitE * 700;
      this.drawChallengerCard(ctx, x, cardY, cardW, cardH, s.defB, s.rankB, 'right', lerp(0.16, 0.03, clamp(p, 0, 1)), 1 - exitE);
    }

    // VS badge sits in the 56px gap between both cards, centered at x=540.
    const vsT = t - 0.96;
    if (vsT > 0) {
      const pop = springPop(vsT, 0.26);
      ctx.save();
      ctx.globalAlpha = clamp(vsT / 0.1, 0, 1) * (1 - exitE);
      ctx.translate(540, 500 - exitE * 300);
      const scl = Math.max(0.001, pop);
      ctx.scale(scl, scl);
      starburst(ctx, 0, 0, 58, 42, 12, PALETTE.gold, PALETTE.ink, 5, vsT * 0.5);
      ctx.beginPath();
      ctx.arc(0, 0, 35, 0, Math.PI * 2);
      ctx.fillStyle = PALETTE.ink;
      ctx.fill();
      ctx.lineWidth = 4.5;
      ctx.strokeStyle = PALETTE.paper;
      ctx.stroke();
      drawText(ctx, 'VS', 0, 2, { size: 38, role: 'display', fill: PALETTE.gold, stroke: PALETTE.ink, strokeWidth: 6, shadow: { dx: 0, dy: 3, color: PALETTE.ink } });
      ctx.restore();
    }

    // 3. PICK NOW! 3... 2... 1... FIGHT! (1.25s → 4.0s, 0.75s beats).
    const pickT = t - 1.25;
    if (pickT > 0) {
      const pop = springPop(pickT, 0.28);
      const beat = Math.floor(pickT / 0.75); // 0: 3..., 1: 2..., 2: 1..., 3: FIGHT!
      const numStr = beat <= 0 ? '3...' : beat === 1 ? '2...' : beat === 2 ? '1...' : 'FIGHT!';
      const sinceChange = pickT - beat * 0.75;
      const bump = 1 + 0.12 * Math.exp(-sinceChange * 9) * (sinceChange > 0.001 ? 1 : 0);
      ctx.save();
      ctx.globalAlpha = clamp(pickT / 0.08, 0, 1) * (1 - exitE);
      ctx.translate(OUTRO_GEOM.cx, 806 + exitE * 360);
      const scl = Math.max(0.001, pop * bump);
      ctx.scale(scl, scl);
      ctx.rotate(0.026);
      drawCard(ctx, -392, -60, 784, 120, 24, { fill: PALETTE.paper, stroke: PALETTE.ink, strokeWidth: 6, shadowColor: '#070a12', shadowY: 9 });
      drawTape(ctx, -352, -58, 84, 26, -0.3, PALETTE.gold);
      drawTape(ctx, 352, -58, 84, 26, 0.28, PALETTE.gold);
      const size = 60;
      const w1 = measureText(ctx, 'PICK NOW!', { size, role: 'display' });
      const w2 = measureText(ctx, numStr, { size, role: 'display' });
      const gap = 20;
      const startX = -(w1 + gap + w2) / 2;
      drawText(ctx, 'PICK NOW!', startX, 3, { size, role: 'display', fill: '#d6322c', stroke: PALETTE.ink, strokeWidth: 8, shadow: { dx: 0, dy: 4, color: PALETTE.ink }, align: 'left' });
      if (beat >= 3) {
        drawText(ctx, numStr, startX + w1 + gap, 3, { size, role: 'display', fill: '#d6322c', stroke: PALETTE.ink, strokeWidth: 8, shadow: { dx: 0, dy: 4, color: PALETTE.ink }, align: 'left', maxWidth: 784 - (w1 + gap) - 72, minSize: 40 });
      } else {
        drawText(ctx, numStr, startX + w1 + gap, 3, { size: size + 4, role: 'display', fill: PALETTE.ink, strokeWidth: 0, shadow: null, align: 'left' });
      }
      ctx.restore();
    }
  }

  private drawIntro(ctx: CanvasRenderingContext2D, s: HudState): void {
    this.drawIntroChrome(ctx, s, 0);
  }

  private drawIntroExit(ctx: CanvasRenderingContext2D, s: HudState): void {
    this.drawIntroChrome(ctx, { ...s, introT: 9 }, clamp(s.exitT / 0.3, 0, 1));
  }

  private drawChallengerCard(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    def: FighterDef,
    rank: number | null,
    side: 'left' | 'right',
    rotation: number,
    alpha: number,
  ): void {
    const border = side === 'left' ? PALETTE.red : PALETTE.cyan;
    ctx.save();
    ctx.globalAlpha = clamp(alpha, 0, 1);
    ctx.translate(x + w / 2, y + h / 2);
    ctx.rotate(rotation);
    ctx.translate(-w / 2, -h / 2);

    // Cut-out card: hard shadow, coloured frame, paper face.
    drawCard(ctx, 0, 0, w, h, 24, { fill: border, stroke: PALETTE.ink, strokeWidth: 6, shadowColor: '#070a12', shadowY: 12 });
    roundRectPath(ctx, 10, 10, w - 20, h - 20, 17);
    ctx.fillStyle = PALETTE.paper;
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = ink(0.85);
    ctx.stroke();
    // Corner colour block.
    ctx.save();
    roundRectPath(ctx, 10, 10, w - 20, 66, 17);
    ctx.clip();
    ctx.fillStyle = withAlpha(border, 0.22);
    ctx.fillRect(0, 0, w, 78);
    ctx.restore();
    drawTape(ctx, w / 2, -2, 104, 28, side === 'left' ? -0.06 : 0.07, '#f6ead2');

    // Rank badge + title.
    if (rank !== null) {
      const badge = `#${rank}`;
      const bw = measureText(ctx, badge, { size: 26, role: 'mono', weight: 800 }) + 34;
      drawCard(ctx, 24, 22, bw, 40, 20, { fill: PALETTE.ink, stroke: border, strokeWidth: 3, shadowY: 0 });
      drawText(ctx, badge, 24 + bw / 2, 44, { size: 26, role: 'mono', weight: 800, fill: PALETTE.paper, strokeWidth: 0, shadow: null });
      drawText(ctx, `RANKED · ${def.title.toUpperCase()}`, 24 + bw + 10, 43, { size: 18, role: 'ui', weight: 700, fill: ink(0.6), align: 'left', strokeWidth: 0, shadow: null, maxWidth: w - bw - 60, minSize: 13 });
    } else {
      const label = 'NEW CHALLENGER';
      const bw = 214;
      drawCard(ctx, 24, 22, bw, 40, 20, { fill: PALETTE.gold, stroke: PALETTE.ink, strokeWidth: 3, shadowY: 0 });
      drawText(ctx, label, 24 + bw / 2, 44, { size: 22, role: 'mono', weight: 800, fill: PALETTE.ink, strokeWidth: 0, shadow: null });
    }

    // Fighter name.
    const nameSize = fitSize(ctx, def.name, { size: 58, role: 'display' }, w - 52, 58);
    drawText(ctx, def.name, 24, 106, { size: nameSize, role: 'display', fill: PALETTE.ink, align: 'left', strokeWidth: 0, shadow: null });
    roundRectPath(ctx, 24, 136, w - 48, 10, 5);
    ctx.fillStyle = def.color;
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = PALETTE.ink;
    ctx.stroke();

    // Weapon icon + power hook.
    const emblemR = 36;
    const ecx = 24 + emblemR;
    const ecy = 196;
    ctx.beginPath();
    ctx.arc(ecx, ecy, emblemR, 0, Math.PI * 2);
    ctx.fillStyle = def.color;
    ctx.fill();
    ctx.lineWidth = 5;
    ctx.strokeStyle = PALETTE.ink;
    ctx.stroke();
    drawEmblem(ctx, def.archetype, ecx, ecy, 19, '#fff7e6', withAlpha(def.accent, 0.9));

    drawText(ctx, 'POWER HOOK', 24 + emblemR * 2 + 12, 172, { size: 17, role: 'mono', weight: 800, fill: ink(0.55), align: 'left', strokeWidth: 0, shadow: null, letterSpacing: '1px' });
    drawText(ctx, def.hook, 24 + emblemR * 2 + 12, 210, {
      size: 38,
      role: 'display',
      fill: PALETTE.ink,
      align: 'left',
      strokeWidth: 0,
      shadow: null,
      maxWidth: w - (24 + emblemR * 2 + 12) - 20,
      minSize: 22,
    });

    // Power explanation (2 lines).
    const bodyStyle = { size: 21, role: 'ui' as const, weight: 600 };
    const lines = wrapLines(ctx, def.powerLine, bodyStyle, w - 52).slice(0, 2);
    lines.forEach((line, i) => {
      drawText(ctx, line, 24, 270 + i * 26, { ...bodyStyle, fill: ink(0.74), align: 'left', strokeWidth: 0, shadow: null, maxWidth: w - 48, minSize: 17 });
    });

    // Footer: arena-side colour chip + stat.
    ctx.beginPath();
    ctx.arc(36, h - 26, 9, 0, Math.PI * 2);
    ctx.fillStyle = border;
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = PALETTE.ink;
    ctx.stroke();
    drawText(ctx, `${def.hp} HP · ${(def.weapon.damage + 0).toFixed(1)} DMG`, 54, h - 24, { size: 18, role: 'mono', weight: 800, fill: ink(0.62), align: 'left', strokeWidth: 0, shadow: null });
    ctx.restore();
  }

  /* ------------------------------ fight ----------------------------- */

  private drawFightHud(ctx: CanvasRenderingContext2D, s: HudState): void {
    const e = s.engine;
    const cur: [number, number] = [e.teamHp(0), e.teamHp(1)];
    const max: [number, number] = [e.teamMaxHp(0), e.teamMaxHp(1)];
    if (!this.lagInit) {
      this.lagHp = [cur[0], cur[1]];
      this.lagInit = true;
    }
    for (const i of [0, 1] as const) {
      if (this.lagHp[i] < cur[i]) this.lagHp[i] = cur[i];
      else this.lagHp[i] = Math.max(cur[i], this.lagHp[i] - max[i] * 0.42 * s.dt);
    }

    // 1. Chaos pill.
    const chaosLabel = `CHAOS: ${s.chaos.name}`;
    const cw = Math.min(840, measureText(ctx, chaosLabel, { size: 22, role: 'mono', weight: 800 }) + 66);
    const sd = e.escalation.suddenDeath;
    drawCard(ctx, OUTRO_GEOM.cx - cw / 2, 56, cw, 42, 21, { fill: 'rgba(20,24,36,0.94)', stroke: sd ? PALETTE.red : withAlpha(PALETTE.gold, 0.7), strokeWidth: 3.5, shadowColor: '#070a12', shadowY: 5 });
    ctx.beginPath();
    ctx.arc(OUTRO_GEOM.cx - cw / 2 + 26, 77, 8, 0, Math.PI * 2);
    ctx.fillStyle = sd ? PALETTE.red : PALETTE.gold;
    ctx.fill();
    drawText(ctx, chaosLabel, OUTRO_GEOM.cx + 10, 78, { size: 22, role: 'mono', weight: 800, fill: sd ? '#ffd7d2' : PALETTE.paper, strokeWidth: 0, shadow: null, letterSpacing: '0.5px' });

    // 2. Fighter names + rank badges (left edge 56, right edge 1024 — centered).
    this.drawNameRow(ctx, s.defA, s.rankA, 56, 142, 'left', s.defA.color);
    this.drawNameRow(ctx, s.defB, s.rankB, 1024, 142, 'right', s.defB.color);

    // 3. Dual HP bars + centered clock (56..500 | 580..1024, clock 500..580).
    const barY = 168;
    const barH = 46;
    const barW = 444;
    this.drawHpBar(ctx, 56, barY, barW, barH, cur[0] / Math.max(1, max[0]), this.lagHp[0] / Math.max(1, max[0]), `${Math.max(0, Math.ceil(cur[0]))} / ${max[0]}`, false, s.timelineT);
    this.drawHpBar(ctx, 580, barY, barW, barH, cur[1] / Math.max(1, max[1]), this.lagHp[1] / Math.max(1, max[1]), `${Math.max(0, Math.ceil(cur[1]))} / ${max[1]}`, true, s.timelineT);

    // Clock panel.
    drawCard(ctx, 498, 158, 84, 68, 16, { fill: sd ? '#3a1518' : 'rgba(20,24,36,0.95)', stroke: sd ? PALETTE.red : withAlpha(PALETTE.gold, 0.65), strokeWidth: 4, shadowColor: '#070a12', shadowY: 6 });
    drawText(ctx, formatClock(e.time), 540, 185, { size: 26, role: 'mono', weight: 800, fill: PALETTE.paper, strokeWidth: 0, shadow: null });
    drawText(ctx, 'TIME', 540, 210, { size: 13, role: 'mono', weight: 700, fill: withAlpha(PALETTE.gold, 0.8), strokeWidth: 0, shadow: null, letterSpacing: '1.5px' });

    // 3b. V2 Overdrive / Last Stand chips under each HP bar.
    for (const side of [0, 1] as const) {
      const body = e.getPrimary(side);
      if (!body || !body.alive) continue;
      const od = overdriveFor(body);
      const lsT = body.lastStandTimer;
      if (lsT > 0 || od.tier > 0) {
        const label = lsT > 0 ? `LAST STAND ${lsT.toFixed(1)}s` : `OVERDRIVE +${Math.round((od.speed - 1) * 100)}% SPD +${Math.round((od.power - 1) * 100)}% PWR`;
        const chipW = lsT > 0 ? 236 : 300;
        const chipX = side === 0 ? 56 : 1024 - chipW;
        const pulse = lsT > 0 ? 1 + 0.05 * Math.sin(s.timelineT * 16) : 1;
        ctx.save();
        ctx.translate(chipX + chipW / 2, 228);
        ctx.scale(pulse, pulse);
        drawCard(ctx, -chipW / 2, -15, chipW, 30, 15, {
          fill: lsT > 0 ? '#ffcf3f' : 'rgba(20,24,36,0.94)',
          stroke: lsT > 0 ? '#ff5a4e' : body.color,
          strokeWidth: 3,
          shadowColor: '#070a12',
          shadowY: 3,
        });
        drawText(ctx, label, 0, 1, {
          size: lsT > 0 ? 18 : 15,
          role: 'mono',
          weight: 800,
          fill: lsT > 0 ? PALETTE.ink : PALETTE.paper,
          strokeWidth: 0,
          shadow: null,
          maxWidth: chipW - 14,
          minSize: 11,
        });
        ctx.restore();
      }
    }

    // Scale modifiers under the clock.
    const scaleBits: string[] = [];
    if (e.escalation.damageScale > 1.001) scaleBits.push(`DMG ×${e.escalation.damageScale.toFixed(2)}`);
    if (e.speedBoostFactor > 1.001) scaleBits.push(`SPD ×${e.speedBoostFactor.toFixed(2)}`);
    if (e.hazardStepCount > 0) scaleBits.push(`LAVA ${e.hazardStepCount}`);
    if (scaleBits.length > 0) {
      const txt = scaleBits.join(' · ');
      const w = Math.min(360, measureText(ctx, txt, { size: 19, role: 'mono', weight: 800 }) + 34);
      drawCard(ctx, OUTRO_GEOM.cx - w / 2, 236, w, 32, 16, { fill: 'rgba(20,24,36,0.92)', stroke: withAlpha(PALETTE.red, 0.7), strokeWidth: 3, shadowY: 3 });
      drawText(ctx, txt, OUTRO_GEOM.cx, 253, { size: 19, role: 'mono', weight: 800, fill: '#ffd75e', strokeWidth: 0, shadow: null, maxWidth: w - 20, minSize: 12 });
    }

    // 4. Live scaling pills above each fighter (world → screen).
    for (const side of [0, 1] as const) {
      const body = e.getPrimary(side);
      if (!body || !body.alive) continue;
      const pill = e.getScalePill(body);
      const text = `${pill.label}: ${pill.value}`;
      if (this.lastPill[side] !== text) {
        if (this.lastPill[side] !== '') this.pillChangedAt[side] = s.timelineT;
        this.lastPill[side] = text;
      }
      const age = s.timelineT - this.pillChangedAt[side];
      const pop = age >= 0 && age < 0.24 ? 1 + 0.24 * Math.exp(-age * 14) : 1;
      const sp = s.camera.worldToScreen(body.x, body.y - body.radius * body.sizeMult - 38);
      const x = clamp(sp.x, 100, 980);
      const y = Math.max(292, sp.y);
      const w = measureText(ctx, text, { size: 24, role: 'mono', weight: 800 }) + 36;
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(pop, pop);
      drawCard(ctx, -w / 2, -21, w, 42, 12, { fill: 'rgba(20,24,36,0.94)', stroke: body.color, strokeWidth: 4, shadowColor: '#0a0d16', shadowY: 4 });
      drawCard(ctx, -w / 2, -21, w, 42, 12, { fill: 'rgba(0,0,0,0)', stroke: withAlpha('#ffffff', 0.18), strokeWidth: 2, shadowY: 0 });
      drawText(ctx, text, 0, 1, { size: 24, role: 'mono', weight: 800, fill: PALETTE.paper, strokeWidth: 0, shadow: null, maxWidth: w - 16, minSize: 15 });
      // Little pointer toward the fighter.
      ctx.beginPath();
      ctx.moveTo(-9, 20);
      ctx.lineTo(0, 31);
      ctx.lineTo(9, 20);
      ctx.closePath();
      ctx.fillStyle = 'rgba(20,24,36,0.94)';
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = body.color;
      ctx.stroke();
      ctx.restore();
    }

    // 5. Crate callout (countdown to auto-grant).
    if (e.crate && e.crate.active) {
      const remaining = Math.max(0, 8 - e.crate.age);
      const sp = s.camera.worldToScreen(e.crate.x, e.crate.y - 92);
      const x = clamp(sp.x, 120, 960);
      const y = Math.max(300, sp.y);
      const text = `MYSTERY DROP ${Math.ceil(remaining)}s`;
      const w = measureText(ctx, text, { size: 24, role: 'mono', weight: 800 }) + 34;
      ctx.save();
      const pulse = 1 + 0.05 * Math.sin(s.timelineT * 10);
      ctx.translate(x, y);
      ctx.scale(pulse, pulse);
      drawCard(ctx, -w / 2, -21, w, 42, 12, { fill: PALETTE.gold, stroke: PALETTE.ink, strokeWidth: 4, shadowColor: '#0a0d16', shadowY: 4 });
      drawText(ctx, text, 0, 1, { size: 24, role: 'mono', weight: 800, fill: PALETTE.ink, strokeWidth: 0, shadow: null });
      ctx.restore();
    }

    // 6. Event banners.
    this.drawBanners(ctx, s);
  }

  private drawNameRow(ctx: CanvasRenderingContext2D, def: FighterDef, rank: number | null, edgeX: number, y: number, align: 'left' | 'right', color: string): void {
    const left = align === 'left';
    if (rank !== null) {
      const cx = left ? edgeX + 22 : edgeX - 22;
      ctx.beginPath();
      ctx.arc(cx, y, 21, 0, Math.PI * 2);
      ctx.fillStyle = PALETTE.ink;
      ctx.fill();
      ctx.lineWidth = 4;
      ctx.strokeStyle = color;
      ctx.stroke();
      drawText(ctx, `#${rank}`, cx, y + 1, { size: 19, role: 'mono', weight: 800, fill: PALETTE.paper, strokeWidth: 0, shadow: null });
      drawText(ctx, def.name, left ? edgeX + 54 : edgeX - 54, y, {
        size: 36,
        role: 'display',
        fill: PALETTE.paper,
        stroke: PALETTE.ink,
        strokeWidth: 7,
        shadow: { dx: 0, dy: 3, color: PALETTE.ink },
        align: left ? 'left' : 'right',
        maxWidth: 290,
        minSize: 24,
      });
    } else {
      const bw = 92;
      const bx = left ? edgeX : edgeX - bw;
      drawCard(ctx, bx, y - 19, bw, 38, 19, { fill: PALETTE.gold, stroke: PALETTE.ink, strokeWidth: 3.5, shadowY: 0 });
      drawText(ctx, 'NEW', bx + bw / 2, y + 1, { size: 22, role: 'mono', weight: 800, fill: PALETTE.ink, strokeWidth: 0, shadow: null });
      drawText(ctx, def.name, left ? edgeX + bw + 12 : edgeX - bw - 12, y, {
        size: 36,
        role: 'display',
        fill: PALETTE.paper,
        stroke: PALETTE.ink,
        strokeWidth: 7,
        shadow: { dx: 0, dy: 3, color: PALETTE.ink },
        align: left ? 'left' : 'right',
        maxWidth: 240,
        minSize: 24,
      });
    }
  }

  private drawHpBar(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, frac: number, lagFrac: number, label: string, mirror: boolean, time: number): void {
    const f = clamp(frac, 0, 1);
    const lag = clamp(lagFrac, 0, 1);
    // Frame + track.
    drawCard(ctx, x, y, w, h, 23, { fill: PALETTE.hpBack, stroke: PALETTE.ink, strokeWidth: 5, shadowColor: '#070a12', shadowY: 6 });
    ctx.save();
    roundRectPath(ctx, x + 5, y + 5, w - 10, h - 10, 18);
    ctx.clip();
    if (mirror) {
      if (lag > 0) {
        ctx.fillStyle = PALETTE.hpLag;
        ctx.fillRect(x + w - 5 - lag * (w - 10), y + 5, lag * (w - 10), h - 10);
      }
      const fillW = f * (w - 10);
      const color = f > 0.55 ? PALETTE.hpGreen : f > 0.28 ? PALETTE.hpAmber : PALETTE.hpRed;
      const g = ctx.createLinearGradient(0, y, 0, y + h);
      g.addColorStop(0, withAlpha('#ffffff', 0.35));
      g.addColorStop(0.35, color);
      g.addColorStop(1, color);
      ctx.fillStyle = g;
      ctx.fillRect(x + w - 5 - fillW, y + 5, fillW, h - 10);
      ctx.fillStyle = 'rgba(255,255,255,0.22)';
      ctx.fillRect(x + 8, y + 9, w - 16, 6);
    } else {
      if (lag > 0) {
        ctx.fillStyle = PALETTE.hpLag;
        ctx.fillRect(x + 5, y + 5, lag * (w - 10), h - 10);
      }
      const fillW = f * (w - 10);
      const color = f > 0.55 ? PALETTE.hpGreen : f > 0.28 ? PALETTE.hpAmber : PALETTE.hpRed;
      const g = ctx.createLinearGradient(0, y, 0, y + h);
      g.addColorStop(0, withAlpha('#ffffff', 0.35));
      g.addColorStop(0.35, color);
      g.addColorStop(1, color);
      ctx.fillStyle = g;
      ctx.fillRect(x + 5, y + 5, fillW, h - 10);
      ctx.fillStyle = 'rgba(255,255,255,0.22)';
      ctx.fillRect(x + 8, y + 9, w - 16, 6);
    }
    ctx.restore();
    // Low-HP pulse frame.
    if (f > 0 && f < 0.25) {
      ctx.save();
      ctx.globalAlpha = 0.35 + 0.35 * Math.sin(time * 11);
      roundRectPath(ctx, x, y, w, h, 23);
      ctx.lineWidth = 4;
      ctx.strokeStyle = PALETTE.red;
      ctx.stroke();
      ctx.restore();
    }
    drawText(ctx, label, x + w / 2, y + h / 2 + 1, {
      size: 25,
      role: 'mono',
      weight: 800,
      fill: '#ffffff',
      stroke: PALETTE.ink,
      strokeWidth: 6,
      shadow: { dx: 0, dy: 2, color: PALETTE.ink },
    });
  }

  private drawBanners(ctx: CanvasRenderingContext2D, s: HudState): void {
    const active = s.banners.filter((b) => s.timelineT >= b.startT && s.timelineT - b.startT < b.duration);
    if (active.length === 0) return;
    const b = active[active.length - 1];
    const local = s.timelineT - b.startT;
    const pop = Math.max(0.001, springPop(local, 0.26));
    const alpha = Math.min(1, (b.duration - local) / 0.24);
    const hasSub = !!b.subtitle;
    const w = 868;
    const h = hasSub ? 164 : 116;
    const titleSize = 82;
    const rot = b.kind === 'sudden_death' ? 0.018 : -0.024;

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(OUTRO_GEOM.cx, 452 + (1 - Math.min(1, local / 0.12)) * -40);
    ctx.scale(pop, pop);
    ctx.rotate(rot);
    drawCard(ctx, -w / 2, -h / 2, w, h, 24, { fill: '#141824', stroke: b.color, strokeWidth: 6, shadowColor: '#05070d', shadowY: 10 });
    ctx.save();
    roundRectPath(ctx, -w / 2 + 10, -h / 2 + 10, w - 20, h - 20, 16);
    ctx.clip();
    ctx.fillStyle = withAlpha(b.color, 0.13);
    ctx.fillRect(-w / 2, -h / 2, w, h);
    ctx.restore();
    drawTape(ctx, -w / 2 + 44, -h / 2 + 4, 88, 26, -0.28, b.color);
    drawTape(ctx, w / 2 - 44, -h / 2 + 4, 88, 26, 0.26, b.color);
    drawText(ctx, b.title, 0, hasSub ? -28 : 2, {
      size: titleSize,
      role: 'display',
      fill: b.color,
      stroke: PALETTE.ink,
      strokeWidth: 12,
      shadow: { dx: 0, dy: 6, color: PALETTE.ink },
      maxWidth: w - 76,
      minSize: 42,
    });
    if (b.subtitle) {
      drawText(ctx, b.subtitle, 0, 44, {
        size: 38,
        role: 'display',
        fill: PALETTE.paper,
        stroke: PALETTE.ink,
        strokeWidth: 7,
        shadow: { dx: 0, dy: 3, color: PALETTE.ink },
        maxWidth: w - 80,
        minSize: 24,
      });
    }
    ctx.restore();
  }

  /* ------------------------------- KO ------------------------------- */

  private drawKo(ctx: CanvasRenderingContext2D, s: HudState): void {
    const o = s.outro;
    if (!o) return;
    const t = s.koT;
    ctx.save();
    // Soft vignette so the stamp pops.
    const v = clamp(t / 0.25, 0, 1);
    const g = ctx.createRadialGradient(OUTRO_GEOM.cx, 840, 180, OUTRO_GEOM.cx, 900, 1000);
    g.addColorStop(0, 'rgba(10,13,22,0)');
    g.addColorStop(1, `rgba(10,13,22,${0.55 * v})`);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, VIEW.W, VIEW.H);

    // Gold starburst.
    const pop = Math.max(0.001, springPop(t, 0.26));
    ctx.save();
    ctx.translate(OUTRO_GEOM.cx, 770);
    ctx.scale(pop, pop);
    starburst(ctx, 0, 0, 350, 250, 18, PALETTE.gold, PALETTE.ink, 9, t * 0.35);
    starburst(ctx, 0, 0, 285, 215, 18, '#ffe27a', withAlpha(PALETTE.goldDeep, 0.8), 0, -t * 0.2);
    ctx.restore();

    // WINNER! stamp.
    const winPop = springPop(t - 0.02, 0.3);
    ctx.save();
    ctx.translate(OUTRO_GEOM.cx, 760);
    ctx.rotate(-0.09 + Math.sin(t * 6) * 0.006);
    const ws = Math.max(0.001, winPop);
    ctx.scale(ws, ws);
    drawText(ctx, 'WINNER!', 0, 0, {
      size: 172,
      role: 'display',
      fill: '#ffcf3f',
      stroke: PALETTE.ink,
      strokeWidth: 18,
      shadow: { dx: 0, dy: 12, color: PALETTE.ink },
      maxWidth: 880,
      minSize: 90,
    });
    ctx.restore();

    // V2 animated champion banner: gold plate with titled champion, sprite puck and shine sweep.
    const namePop = springPop(t - 0.16, 0.28);
    if (namePop > 0.001) {
      ctx.save();
      ctx.translate(OUTRO_GEOM.cx, 968);
      ctx.scale(Math.max(0.001, namePop), Math.max(0.001, namePop));
      ctx.rotate(-0.02 + Math.sin(t * 4.5) * 0.006);
      const name = o.winnerDef.name;
      const nw = Math.min(860, Math.max(560, measureText(ctx, name, { size: 58, role: 'display' }) + 230));
      drawCard(ctx, -nw / 2, -66, nw, 132, 28, { fill: '#141824', stroke: PALETTE.gold, strokeWidth: 8, shadowColor: '#05070d', shadowY: 12 });
      drawCard(ctx, -nw / 2 + 9, -57, nw - 18, 114, 21, { fill: 'rgba(0,0,0,0)', stroke: o.winnerDef.color, strokeWidth: 4, shadowY: 0 });
      // CHAMPION ribbon on top.
      drawCard(ctx, -92, -92, 184, 40, 20, { fill: PALETTE.gold, stroke: PALETTE.ink, strokeWidth: 4, shadowY: 3 });
      drawText(ctx, 'CHAMPION', 0, -72, { size: 22, role: 'mono', weight: 800, fill: PALETTE.ink, strokeWidth: 0, shadow: null, letterSpacing: '1.5px' });
      // Animated shine sweep across the plate.
      const sweep = ((t * 0.55) % 1.4) - 0.2;
      ctx.save();
      roundRectPath(ctx, -nw / 2 + 9, -57, nw - 18, 114, 21);
      ctx.clip();
      const sg = ctx.createLinearGradient(-nw / 2 + sweep * nw, -60, -nw / 2 + sweep * nw + 90, 60);
      sg.addColorStop(0, 'rgba(255,255,255,0)');
      sg.addColorStop(0.5, 'rgba(255,255,255,0.16)');
      sg.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = sg;
      ctx.fillRect(-nw / 2, -66, nw, 132);
      ctx.restore();
      drawPuck(ctx, -nw / 2 + 72, 0, 32, o.winnerDef.color, o.winnerDef.accent, { layers: 5, emblem: o.winnerDef.archetype });
      drawText(ctx, name, 34, -14, {
        size: 56,
        role: 'display',
        fill: PALETTE.paper,
        stroke: PALETTE.ink,
        strokeWidth: 8,
        shadow: { dx: 0, dy: 4, color: PALETTE.ink },
        maxWidth: nw - 190,
        minSize: 32,
      });
      drawText(ctx, `${o.winnerDef.title.toUpperCase()} · ${(o.winnerDef.fanComment ?? 'CHAMPION').toUpperCase()}`, 34, 36, {
        size: 20,
        role: 'mono',
        weight: 800,
        fill: PALETTE.gold,
        strokeWidth: 0,
        shadow: null,
        maxWidth: nw - 190,
        minSize: 13,
        letterSpacing: '1px',
      });
      ctx.restore();
    }

    // Streak line.
    const streak = o.summary.streakAfter;
    const streakPop = springPop(t - 0.32, 0.26);
    if (streak >= 2 && streakPop > 0.001) {
      ctx.save();
      ctx.translate(OUTRO_GEOM.cx, 1052);
      ctx.scale(streakPop, streakPop);
      const label = `${streak} WIN STREAK`;
      const w = 300;
      drawCard(ctx, -w / 2, -26, w, 52, 26, { fill: '#3a2416', stroke: PALETTE.gold, strokeWidth: 4, shadowColor: '#05070d', shadowY: 6 });
      flameGlyph(ctx, -w / 2 + 40, 0, 15);
      drawText(ctx, label, 16, 1, { size: 28, role: 'mono', weight: 800, fill: '#ffd75e', strokeWidth: 0, shadow: null });
      ctx.restore();
    } else if (streak < 2 && streakPop > 0.001) {
      ctx.save();
      ctx.translate(OUTRO_GEOM.cx, 1052);
      ctx.scale(streakPop, streakPop);
      drawCard(ctx, -190, -26, 380, 52, 26, { fill: '#141824', stroke: withAlpha(PALETTE.gold, 0.6), strokeWidth: 4, shadowColor: '#05070d', shadowY: 6 });
      drawText(ctx, `+${o.summary.winnerDelta} RATING · ${o.summary.streakAfter} WIN STREAK`, 0, 1, { size: 24, role: 'mono', weight: 800, fill: PALETTE.paper, strokeWidth: 0, shadow: null, maxWidth: 356, minSize: 16 });
      ctx.restore();
    }
    ctx.restore();
  }

  /* ------------------------------ outro ----------------------------- */

  private drawOutro(ctx: CanvasRenderingContext2D, s: HudState): void {
    const o = s.outro;
    if (!o) return;
    const t = s.outroT;
    const G = OUTRO_GEOM;
    const lay = outroLayout(o.hasWinnerStrip);

    // Scrim over the world.
    ctx.save();
    const scrim = ctx.createLinearGradient(0, 0, 0, VIEW.H);
    scrim.addColorStop(0, 'rgba(9, 12, 20, 0.82)');
    scrim.addColorStop(0.55, 'rgba(9, 12, 20, 0.66)');
    scrim.addColorStop(1, 'rgba(9, 12, 20, 0.82)');
    ctx.fillStyle = scrim;
    ctx.fillRect(0, 0, VIEW.W, VIEW.H);
    ctx.restore();

    // Fan comment cards tumble behind the panels.
    s.cards.drawCards(ctx);

    // 1. Header.
    ctx.save();
    const headSlide = springSlide(t, 0.36);
    ctx.translate(G.cx, lerp(-150, G.titleY, headSlide));
    drawText(ctx, 'LEADERBOARD', 0, 0, {
      size: 80,
      role: 'display',
      fill: '#ffcf3f',
      stroke: PALETTE.ink,
      strokeWidth: 12,
      shadow: { dx: 0, dy: 6, color: PALETTE.ink },
      maxWidth: 840,
      minSize: 54,
    });
    ctx.restore();
    const subA = clamp((t - 0.12) / 0.25, 0, 1);
    if (subA > 0) {
      ctx.save();
      ctx.globalAlpha = subA;
      const sub = `RANKED LADDER  ·  SEASON ${o.summary.seasonAfter}  ·  +${o.summary.winnerDelta} RP / -${Math.abs(Math.min(o.summary.loserDelta, -1))} RP`.replace('--', '-');
      drawText(ctx, sub, G.cx, G.subY, { size: 21, role: 'mono', weight: 800, fill: withAlpha(PALETTE.paper, 0.82), strokeWidth: 0, shadow: null, letterSpacing: '1px', maxWidth: 840, minSize: 15 });
      ctx.restore();
    }

    // 2. Top-5 panel.
    const panelOff = (1 - Math.min(1, springSlide(t, 0.45))) * 700;
    ctx.save();
    ctx.translate(0, panelOff);
    drawCard(ctx, G.x, G.panelY, G.w, G.panelH, 26, { fill: 'rgba(20, 27, 43, 0.97)', stroke: '#2d3a55', strokeWidth: 4, shadowColor: '#04060c', shadowY: 12 });
    ctx.save();
    roundRectPath(ctx, G.x + 4, G.panelY + 4, G.w - 8, G.panelH - 8, 23);
    ctx.clip();

    const top5 = o.rowsAfter.slice(0, 5);
    const reorder = easeInOutCubic(clamp((t - 0.85) / 0.8, 0, 1));
    const rowStep = G.rowH + G.rowGap;
    for (let i = 0; i < top5.length; i++) {
      const row = top5[i];
      const beforeIdx = o.rowsBefore.findIndex((r) => r.id === row.id);
      const beforeSlot = beforeIdx >= 0 && beforeIdx < 5 ? beforeIdx : 5.45;
      const slot = lerp(beforeSlot, i, reorder);
      const rowY = G.panelY + G.pad + slot * rowStep;
      const appear = clamp((t - 0.18 - i * 0.035) / 0.24, 0, 1);
      if (appear <= 0) continue;
      this.drawLeaderboardRow(ctx, row, G.x + 8, rowY + G.rowH / 2, G.w - 16, G.rowH, o, t, appear, reorder);
    }
    // Winner strip when the winner is outside the top 5.
    if (o.hasWinnerStrip) {
      const wsY = G.panelY + G.panelH + 8;
      const appear = clamp((t - 0.35) / 0.25, 0, 1);
      ctx.save();
      ctx.globalAlpha = appear;
      drawCard(ctx, G.x + 8, wsY, G.w - 16, G.stripH, 22, { fill: '#33290f', stroke: PALETTE.gold, strokeWidth: 4, shadowColor: '#04060c', shadowY: 8 });
      const cy = wsY + G.stripH / 2;
      const winnerRow = o.rowsAfter.find((r) => r.id === o.summary.winnerId);
      if (winnerRow) this.drawLeaderboardRow(ctx, winnerRow, G.x + 8, cy, G.w - 16, G.stripH, o, t, 1, 1, true);
      ctx.restore();
    }
    ctx.restore();
    ctx.restore();

    // 3. Remaining roster strip.
    const stripAppear = clamp((t - 0.55) / 0.4, 0, 1);
    if (stripAppear > 0) {
      const off = (1 - springSlide(t - 0.55, 0.4)) * 180;
      ctx.save();
      ctx.globalAlpha = stripAppear;
      ctx.translate(0, off);
      const sy = lay.stripY;
      drawCard(ctx, G.x, sy, G.w, G.stripH, 24, { fill: 'rgba(20, 27, 43, 0.96)', stroke: 'rgba(255, 207, 63, 0.42)', strokeWidth: 3.5, shadowColor: '#04060c', shadowY: 9 });
      drawText(ctx, 'STILL IN THE ARENA', G.x + 24, sy + 27, { size: 28, role: 'display', fill: PALETTE.gold, stroke: PALETTE.ink, strokeWidth: 6, shadow: { dx: 0, dy: 2, color: PALETTE.ink }, align: 'left' });
      const cnt = `${o.summary.remaining.length} REMAINING`;
      drawText(ctx, cnt, G.x + G.w - 24, sy + 28, { size: 21, role: 'mono', weight: 800, fill: PALETTE.paper, align: 'right', strokeWidth: 0, shadow: null });
      // Silhouette tokens.
      const ids = o.summary.remaining.slice(0, 12);
      const slotW = Math.min(66, (G.w - 48) / Math.max(1, ids.length));
      const totalW = ids.length * slotW;
      const startX = G.cx - totalW / 2 + slotW / 2;
      for (let i = 0; i < ids.length; i++) {
        const def = getFighter(ids[i]);
        if (!def) continue;
        const popT = t - 0.66 - i * 0.03;
        const pop = springPop(popT, 0.22);
        if (pop <= 0.001) continue;
        const cx = startX + i * slotW;
        const cy = sy + 72 + Math.sin(t * 3.4 + i * 0.75) * 2.6;
        ctx.save();
        ctx.translate(cx, cy);
        ctx.scale(pop, pop);
        ctx.beginPath();
        ctx.arc(0, 0, 21, 0, Math.PI * 2);
        ctx.fillStyle = '#0c1220';
        ctx.fill();
        ctx.lineWidth = 4;
        ctx.strokeStyle = def.color;
        ctx.stroke();
        drawEmblem(ctx, def.archetype, 0, 0, 10.5, withAlpha(def.color, 0.95), '#ffffff');
        drawText(ctx, def.name.slice(0, 3).toUpperCase(), 0, 34, { size: 13, role: 'mono', weight: 800, fill: withAlpha(PALETTE.paper, 0.8), strokeWidth: 0, shadow: null });
        ctx.restore();
      }
      ctx.restore();
    }

    // 4. NEXT FIGHT pill.
    const nextAppear = clamp((t - 0.8) / 0.35, 0, 1);
    if (nextAppear > 0) {
      const off = (1 - springSlide(t - 0.8, 0.38)) * 140;
      ctx.save();
      ctx.globalAlpha = nextAppear;
      ctx.translate(0, off);
      const ny = lay.nextY;
      drawCard(ctx, G.x, ny, G.w, G.nextH, 22, { fill: '#2b1c11', stroke: PALETTE.gold, strokeWidth: 4, shadowColor: '#04060c', shadowY: 8 });
      drawText(ctx, 'NEXT FIGHT', G.x + 24, ny + 34, { size: 32, role: 'display', fill: PALETTE.gold, stroke: PALETTE.ink, strokeWidth: 6, shadow: { dx: 0, dy: 2, color: PALETTE.ink }, align: 'left' });
      drawText(ctx, 'RANKED LADDER', G.x + 24, ny + 65, { size: 16, role: 'mono', weight: 800, fill: withAlpha(PALETTE.paper, 0.62), strokeWidth: 0, shadow: null, align: 'left', letterSpacing: '1px' });
      const nm = o.summary.nextMatchup;
      if (nm) {
        const ranks = new Map(o.rowsAfter.map((r) => [r.id, r.rank]));
        const dA = getFighter(nm[0]);
        const dB = getFighter(nm[1]);
        if (dA && dB) {
          const rA = ranks.get(dA.id);
          const rB = ranks.get(dB.id);
          const labelA = `${rA ? `#${rA} ` : ''}${dA.name}`;
          const labelB = `${rB ? `#${rB} ` : ''}${dB.name}`;
          // Mini pucks + names (gentle idle bob keeps the strip alive).
          const bobA = Math.sin(t * 3.1) * 2.4;
          const bobB = Math.sin(t * 3.1 + Math.PI) * 2.4;
          drawPuck(ctx, 326, ny + G.nextH / 2 + bobA, 22, dA.color, dA.accent, { layers: 4, emblem: dA.archetype });
          const size = 31;
          drawText(ctx, labelA, 358, ny + 46, { size, role: 'display', fill: PALETTE.paper, stroke: PALETTE.ink, strokeWidth: 6, shadow: { dx: 0, dy: 2, color: PALETTE.ink }, align: 'left', maxWidth: 262, minSize: 20 });
          const vsW = 46;
          drawText(ctx, 'VS', 660, ny + 46, { size: 32, role: 'display', fill: PALETTE.gold, stroke: PALETTE.ink, strokeWidth: 6, shadow: { dx: 0, dy: 2, color: PALETTE.ink } });
          drawPuck(ctx, 726, ny + G.nextH / 2 + bobB, 22, dB.color, dB.accent, { layers: 4, emblem: dB.archetype });
          drawText(ctx, labelB, 758, ny + 46, { size, role: 'display', fill: PALETTE.paper, stroke: PALETTE.ink, strokeWidth: 6, shadow: { dx: 0, dy: 2, color: PALETTE.ink }, align: 'left', maxWidth: 246, minSize: 20 });
          void vsW;
        }
      } else {
        drawText(ctx, 'NEW SEASON LOADING', 680, ny + 46, { size: 30, role: 'display', fill: PALETTE.paper, stroke: PALETTE.ink, strokeWidth: 6, align: 'left' });
      }
      ctx.restore();
    }

    // 5. Comment bait banner (4.5s → end).
    const baitLocal = t - DIRECTOR.COMMENT_BAIT_SECONDS;
    if (baitLocal > 0) this.drawCommentBait(ctx, o, baitLocal);

    // Detached words tumble in front of everything.
    s.cards.drawWords(ctx);
  }

  private drawLeaderboardRow(
    ctx: CanvasRenderingContext2D,
    row: RankedEntry,
    x: number,
    cy: number,
    w: number,
    h: number,
    o: OutroData,
    t: number,
    alpha: number,
    reorder: number,
    compact = false,
  ): void {
    const isWinner = row.id === o.summary.winnerId;
    const isLoser = row.id === o.summary.loserId;
    const before = o.rowsBefore.find((r) => r.id === row.id);
    const beforeRating = before?.rating ?? row.rating;
    const delta = row.rating - beforeRating;
    const y = cy - h / 2;
    ctx.save();
    ctx.globalAlpha *= alpha;

    // Row plate.
    const plateH = compact ? h - 12 : h - 4;
    const plateY = compact ? y + 6 : y + 2;
    roundRectPath(ctx, x, plateY, w, plateH, 18);
    ctx.fillStyle = isWinner ? '#3a2f12' : isLoser ? '#221c28' : '#1b2438';
    ctx.fill();
    ctx.lineWidth = isWinner ? 4 : 2;
    ctx.strokeStyle = isWinner ? PALETTE.gold : 'rgba(255,255,255,0.07)';
    ctx.stroke();
    if (isWinner) {
      // Subtle moving shine on the winner row.
      ctx.save();
      roundRectPath(ctx, x, plateY, w, plateH, 18);
      ctx.clip();
      const shineX = x - 260 + ((t * 300) % (w + 520));
      const sg = ctx.createLinearGradient(shineX, 0, shineX + 240, 0);
      sg.addColorStop(0, 'rgba(255, 207, 63, 0)');
      sg.addColorStop(0.5, 'rgba(255, 207, 63, 0.26)');
      sg.addColorStop(1, 'rgba(255, 207, 63, 0)');
      ctx.fillStyle = sg;
      ctx.fillRect(x, plateY, w, plateH);
      ctx.restore();
    }

    // Rank badge (the winner's badge keeps a gentle heartbeat).
    const rankX = x + 42;
    const rankColors: Record<number, string> = { 1: '#ffcf3f', 2: '#cfd8e3', 3: '#e09a5a' };
    const rb = rankColors[row.rank] ?? '#2c3852';
    const rankPulse = isWinner && !compact ? 1 + 0.08 * Math.sin(t * 6.3) : 1;
    ctx.save();
    ctx.translate(rankX, cy);
    ctx.scale(rankPulse, rankPulse);
    ctx.beginPath();
    ctx.arc(0, 0, 29, 0, Math.PI * 2);
    ctx.fillStyle = rb;
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = PALETTE.ink;
    ctx.stroke();
    drawText(ctx, String(row.rank), 0, 2, { size: 34, role: 'display', fill: row.rank <= 3 ? PALETTE.ink : PALETTE.paper, strokeWidth: 0, shadow: null });
    ctx.restore();

    // Mini 2.5D puck.
    const def = getFighter(row.id);
    drawPuck(ctx, x + 104, cy, compact ? 20 : 22, row.color, row.accent, { layers: 4, emblem: def?.archetype ?? null, rotation: 0 });

    // Name + record.
    const nameX = x + 142;
    const nameSize = drawText(ctx, row.name, nameX, cy - 11, {
      size: compact ? 36 : 38,
      role: 'display',
      fill: PALETTE.paper,
      stroke: PALETTE.ink,
      strokeWidth: 6,
      shadow: { dx: 0, dy: 3, color: PALETTE.ink },
      align: 'left',
      maxWidth: 330,
      minSize: 22,
    });
    if (!compact) {
      drawText(ctx, `${row.wins}W · ${row.losses}L`, nameX, cy + 24, { size: 21, role: 'ui', weight: 600, fill: withAlpha(PALETTE.paper, 0.62), align: 'left', strokeWidth: 0, shadow: null });
    }
    // Streak flame chip.
    if (row.streak >= 2) {
      const nameW = measureText(ctx, row.name, { size: nameSize, role: 'display' });
      const chipX = Math.min(nameX + nameW + 16, x + w - 300);
      const chipY = compact ? cy : cy - 10;
      const label = `${row.streak}`;
      roundRectPath(ctx, chipX, chipY - 16, 74, 32, 16);
      ctx.fillStyle = '#3a2416';
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = PALETTE.gold;
      ctx.stroke();
      flameGlyph(ctx, chipX + 20, chipY, 10);
      drawText(ctx, label, chipX + 48, chipY + 1, { size: 22, role: 'mono', weight: 800, fill: '#ffd75e', strokeWidth: 0, shadow: null });
    }

    // Rating + delta.
    const rightX = x + w - 22;
    drawText(ctx, String(row.rating), rightX, compact ? cy - 2 : cy - 11, { size: compact ? 32 : 34, role: 'mono', weight: 800, fill: PALETTE.paper, align: 'right', strokeWidth: 0, shadow: null });
    if (delta !== 0) {
      const col = delta > 0 ? '#4ade80' : '#ff8a80';
      const txt = `${delta > 0 ? '+' : ''}${delta} RP`;
      if (compact || isWinner) {
        const cw = measureText(ctx, txt, { size: 20, role: 'mono', weight: 800 }) + 22;
        roundRectPath(ctx, rightX - cw, cy + 8, cw, 28, 14);
        ctx.fillStyle = withAlpha(col, 0.16);
        ctx.fill();
        ctx.lineWidth = 2.5;
        ctx.strokeStyle = withAlpha(col, 0.8);
        ctx.stroke();
        drawText(ctx, txt, rightX - cw / 2, cy + 23, { size: 20, role: 'mono', weight: 800, fill: col, strokeWidth: 0, shadow: null });
      }
    }

    // +RANK UP badge for the winner.
    if (isWinner && o.summary.rankUp && t >= 1.62) {
      const local = t - 1.62;
      const pop = Math.max(0.001, springPop(local, 0.24));
      ctx.save();
      ctx.translate(x + w - 96, plateY);
      const beat = 1 + 0.045 * Math.sin(local * 6.8);
      ctx.scale(pop * beat, pop * beat);
      ctx.rotate(-0.03);
      drawCard(ctx, -86, -19, 172, 38, 19, { fill: '#4ade80', stroke: PALETTE.ink, strokeWidth: 4, shadowColor: '#04060c', shadowY: 4 });
      drawText(ctx, '+RANK UP', 0, 1, { size: 24, role: 'mono', weight: 800, fill: PALETTE.ink, strokeWidth: 0, shadow: null });
      ctx.restore();
    } else if (isWinner && !o.summary.rankUp && delta > 0 && t >= 1.62 && !compact) {
      const pop = Math.max(0.001, springPop(t - 1.62, 0.24));
      const beat = 1 + 0.045 * Math.sin((t - 1.62) * 6.8);
      ctx.save();
      ctx.translate(x + w - 110, plateY);
      ctx.scale(pop * beat, pop * beat);
      drawCard(ctx, -92, -19, 184, 38, 19, { fill: PALETTE.gold, stroke: PALETTE.ink, strokeWidth: 4, shadowColor: '#04060c', shadowY: 4 });
      drawText(ctx, `+${delta} RATING`, 0, 1, { size: 22, role: 'mono', weight: 800, fill: PALETTE.ink, strokeWidth: 0, shadow: null });
      ctx.restore();
    }
    ctx.restore();
    void reorder;
  }

  private drawCommentBait(ctx: CanvasRenderingContext2D, o: OutroData, local: number): void {
    const G = OUTRO_GEOM;
    const drop = clamp(local / 0.34, 0, 1);
    const yOff = (1 - easeOutBack(drop, 1.45)) * -560;
    const cy = G.bannerY + yOff;
    const rot = -0.022 + (1 - drop) * -0.06;

    ctx.save();
    ctx.translate(G.cx, cy + G.bannerH / 2);
    ctx.rotate(rot);
    ctx.translate(-G.cx, -(cy + G.bannerH / 2));

    // Cut-out paper banner.
    drawCard(ctx, G.x, cy, G.w, G.bannerH, 26, { fill: PALETTE.paper, stroke: PALETTE.ink, strokeWidth: 8, shadowColor: '#04060c', shadowY: 14 });
    // Inner dashed frame.
    ctx.save();
    roundRectPath(ctx, G.x + 14, cy + 14, G.w - 28, G.bannerH - 28, 16);
    ctx.lineWidth = 4;
    ctx.strokeStyle = withAlpha(PALETTE.goldDeep, 0.75);
    ctx.stroke();
    ctx.restore();
    // Accent corners + tape.
    drawTape(ctx, G.x + 84, cy + 2, 108, 30, -0.26, PALETTE.gold);
    drawTape(ctx, G.x + G.w - 84, cy + 2, 108, 30, 0.24, PALETTE.gold);

    // Line 1 (spring pops slightly after the banner lands).
    const p1 = clamp((local - 0.12) / 0.22, 0, 1);
    if (p1 > 0) {
      ctx.save();
      ctx.translate(G.cx, cy + 78);
      const s1 = Math.max(0.001, springPop(local - 0.12, 0.22));
      ctx.scale(s1, s1);
      ctx.globalAlpha = clamp(p1 * 2, 0, 1);
      drawText(ctx, 'WANT YOUR FIGHTER NEXT?', 0, 0, {
        size: 58,
        role: 'display',
        fill: PALETTE.ink,
        strokeWidth: 0,
        shadow: { dx: 0, dy: 4, color: 'rgba(20,24,36,0.16)' },
        maxWidth: G.w - 84,
        minSize: 38,
      });
      ctx.restore();
    }
    // Line 2: drawn word by word so each word can tear off at its detach time.
    const p2 = clamp((local - 0.22) / 0.22, 0, 1);
    if (p2 > 0) {
      ctx.save();
      ctx.translate(G.cx, cy + 162);
      const s2 = Math.max(0.001, springPop(local - 0.22, 0.22));
      ctx.scale(s2, s2);
      ctx.globalAlpha = clamp(p2 * 2, 0, 1);
      const words = commentBaitLine2Anchors();
      for (let i = 0; i < words.length; i++) {
        const detachAt = BAIT_LINE2_DETACH[i] ?? 99;
        if (local >= detachAt) continue;
        const a = words[i];
        drawText(ctx, a.text, a.x - G.cx, 0, {
          size: a.size,
          role: 'display',
          fill: '#d6322c',
          stroke: PALETTE.ink,
          strokeWidth: 7,
          shadow: { dx: 0, dy: 4, color: PALETTE.ink },
        });
      }
      ctx.restore();
    }
    // Footer tag.
    const p3 = clamp((local - 0.34) / 0.2, 0, 1);
    if (p3 > 0) {
      ctx.save();
      ctx.globalAlpha = p3;
      const tag = 'TOP COMMENT FIGHTS NEXT';
      const tw = measureText(ctx, tag, { size: 20, role: 'mono', weight: 800 }) + 44;
      drawCard(ctx, G.cx - tw / 2, cy + 194, tw, 34, 17, { fill: PALETTE.gold, stroke: PALETTE.ink, strokeWidth: 3.5, shadowY: 0 });
      drawText(ctx, tag, G.cx, cy + 212, { size: 20, role: 'mono', weight: 800, fill: PALETTE.ink, strokeWidth: 0, shadow: null });
      ctx.restore();
    }
    ctx.restore();
    void o;
  }

  private drawSafeGuides(ctx: CanvasRenderingContext2D): void {
    ctx.save();
    ctx.fillStyle = 'rgba(255, 60, 60, 0.16)';
    ctx.fillRect(SAFE.safeRight, 0, VIEW.W - SAFE.safeRight, VIEW.H);
    ctx.fillRect(0, SAFE.safeBottom, VIEW.W, VIEW.H - SAFE.safeBottom);
    ctx.strokeStyle = 'rgba(255, 90, 90, 0.85)';
    ctx.lineWidth = 5;
    ctx.setLineDash([18, 12]);
    ctx.strokeRect(SAFE.safeRight, 0, VIEW.W - SAFE.safeRight, VIEW.H);
    ctx.strokeRect(0, SAFE.safeBottom, VIEW.W, VIEW.H - SAFE.safeBottom);
    ctx.setLineDash([]);
    drawText(ctx, 'RIGHT 14% UI SAFE', SAFE.safeRight + 8, 300, { size: 24, role: 'mono', weight: 800, fill: '#ff8a80', strokeWidth: 0, shadow: null, rotation: Math.PI / 2 });
    drawText(ctx, 'BOTTOM 22% UI SAFE', 260, SAFE.safeBottom + 40, { size: 24, role: 'mono', weight: 800, fill: '#ff8a80', strokeWidth: 0, shadow: null });
    ctx.restore();
  }
}

export { withAlpha as hudWithAlpha };
