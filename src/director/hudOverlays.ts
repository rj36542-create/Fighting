import { P, alpha as paintAlpha } from '../theme/palette';
import { stampPose, springEase, climbEase } from '../ui/hudMotion';
import { SURGE_LABELS, evolutionStage } from '../physics/engine';
import { POWER_LABELS } from '../fighters/powerLabels';
import { DIRECTOR, SAFE, VIEW } from '../config/layout';
import { PALETTE } from '../theme/palette';
import { getFighter } from '../fighters/registry';
import type { ChaosRuleDef, FighterDef } from '../fighters/types';
import type { MatchEngine } from '../physics/engine';
import { clamp, easeOutCubic, lerp } from '../physics/rng';
import type { Camera } from '../render25d/camera';
import type { PhysicsCards } from '../render25d/physicsCards';
import { drawFighterBadge } from '../render25d/spriteStack';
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
  arenaTheme?:string;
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
  /** 0..1 HUD pulse (tier-up / power tile). 0 = idle. */
  tierPulse: number;
  tierPulseColor: string;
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
  return springEase(t/dur);
}

/** Spring slide with overshoot: 0 -> 1.06 -> 1.0. */
function springSlide(t: number, dur = 0.42): number {
  if (t <= 0) return 0;
  if (t >= dur) return 1;
  return springEase(clamp(t / dur, 0, 1));
}

function withAlpha(hex: string, alpha: number): string {
  const h = hex.replace('#', '');
  const full = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
  const n = parseInt(full, 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
}

/** Light tint of the signature color, keeping muted colors readable on the dark HUD. */
function hudInk(hex:string):string{
  const n=parseInt(hex.replace('#',''),16);
  const tint=(c:number)=>Math.round(c*.58+255*.42);
  return `rgb(${tint((n>>16)&255)},${tint((n>>8)&255)},${tint(n&255)})`;
}
function ink(alpha = 1): string {
  return paintAlpha(P.DEEP_INK,alpha);
}

function drawTape(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, rotation: number, fill = P.GOLD): void {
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
  ctx.fillStyle = P.WARM_PAPER;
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
  ctx.fillStyle = P.BURNT_ORANGE;
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = PALETTE.ink;
  ctx.lineJoin = 'round';
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(0, -s * 0.15);
  ctx.bezierCurveTo(s * 0.45, s * 0.2, s * 0.35, s * 0.7, 0, s * 0.75);
  ctx.bezierCurveTo(-s * 0.4, s * 0.7, -s * 0.45, s * 0.2, 0, -s * 0.15);
  ctx.fillStyle = P.MOON_CREAM;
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
  private strip?: HTMLCanvasElement;
  private lastSecond=-1;
  private lastSurgeStrip=false;
  private lastState=new Int32Array(4).fill(-1);
  private emblems:string[]=[];
  private match?:MatchEngine;
  reset(): void {this.match=undefined;}

  private cachedHud(c:CanvasRenderingContext2D,s:HudState){
    const e=s.engine;
    if(e.finalCountStarted!==null){this.drawFightHud(c,s);return;}
    if(!this.strip){
      this.strip=document.createElement('canvas');this.strip.width=VIEW.W;this.strip.height=203;
    }
    const second=Math.floor(e.time);
    const surgeStrip=!!(e.surgeWarning||e.arenaSurge);
    let changed=this.match!==e||this.lastSecond!==second||this.lastSurgeStrip!==surgeStrip;
    for(let i=0;i<e.sideCount;i++){
      const stage=evolutionStage(e.getPrimary(i)?.evolutionHits??0);
      const key=Math.round(e.territory.pct(i))+128*stage+(e.desperationActive(i)?1024:0);
      const emblem=e.liveArchetype(i);
      if(key!==this.lastState[i]||emblem!==this.emblems[i])changed=true;
      this.lastState[i]=key;this.emblems[i]=emblem;
    }
    if(changed){
      const layer=this.strip.getContext('2d')!;
      layer.clearRect(0,0,VIEW.W,203);
      this.drawFightHud(layer,s);this.match=e;this.lastSecond=second;this.lastSurgeStrip=surgeStrip;
    }
    c.drawImage(this.strip,0,0);
  }

  draw(ctx: CanvasRenderingContext2D, s: HudState): void {
    ctx.save();
    ctx.setTransform(ctx.canvas.width/VIEW.W,0,0,ctx.canvas.height/VIEW.H,0,0);
    if (s.phase === 'intro') {
      this.drawIntro(ctx, s);
    } else if (s.phase === 'fight') {
      this.cachedHud(ctx,s);
      this.drawSurgeStamp(ctx,s);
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
    const exitE = exit > 0 ? clamp(exit,0,1)**3 : 0;
    const t = s.introT;

    // 1. Top banner slam (0.0s).
    if (t >= 0) {
      const drop = clamp(t / 0.28, 0, 1);
      const y = 150-48*(1-springEase(drop)) - exitE * 420;
      const rot = -0.022 + (1 - drop) * 0.1;
      ctx.save();
      ctx.translate(OUTRO_GEOM.cx, y);
      ctx.rotate(rot);ctx.scale(.9+.1*springEase(drop),.9+.1*springEase(drop));
      ctx.globalAlpha = 1 - exitE * 0.9;
      drawCard(ctx, -420, -62, 840, 124, 22, { fill: P.WARM_PAPER, stroke: P.DEEP_INK, strokeWidth: 6, shadowColor: P.DEEP_INK, shadowY: 10 });
      drawTape(ctx, -380, -56, 96, 28, -0.32, P.WARM_PAPER);
      drawTape(ctx, 380, -56, 96, 28, 0.3, P.WARM_PAPER);
      drawText(ctx, 'CHOOSE WHO WILL WIN', 0, 2, {
        size: 74,
        role: 'display',
        fill: P.DEEP_INK,
        strokeWidth: 0,
        shadow: null,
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
      drawCard(ctx, OUTRO_GEOM.cx - w / 2, y - 22, w, 44, 22, { fill: paintAlpha(P.DEEP_INK,0.92), stroke: withAlpha(PALETTE.gold, 0.6), strokeWidth: 3, shadowColor: P.DEEP_INK, shadowY: 5 });
      drawText(ctx, label, OUTRO_GEOM.cx, y + 1, { size: 23, role: 'mono', weight: 800, fill: PALETTE.paper, strokeWidth: 0, shadow: null, align: 'center', letterSpacing: '1px' });
      ctx.restore();
    }

    if(s.engine.sideCount>2){
      const cols=2,w=468,h=235;
      for(let i=0;i<s.engine.sideCount;i++){
        const d=s.engine.defs[i],x=44+(i%cols)*524,y=292+Math.floor(i/cols)*248-exitE*450;
        ctx.save();ctx.globalAlpha=(1-exitE)*clamp((t-.45-i*.1)/.3,0,1);
        drawCard(ctx,x,y,w,h,18,{fill:P.DEEP_INK,stroke:s.engine.sideColors[i],strokeWidth:4,shadowY:4});
        drawFighterBadge(ctx,x+92,y+94,54,d.color,d.accent,{emblem:d.archetype});
        drawText(ctx,d.name,x+182,y+68,{size:44,role:'display',fill:s.engine.sideColors[i],align:'left',maxWidth:w-195,minSize:26,strokeWidth:0,shadow:null});
        drawText(ctx,POWER_LABELS[d.archetype],x+w/2,y+193,{size:24,role:'mono',fill:P.WARM_PAPER,maxWidth:w-22,minSize:15,strokeWidth:0,shadow:null});
        ctx.restore();
      }
    } else {
    // 2. Challenger cards (0.5s left, 0.62s right).
    // V2: both challenger cards stay inside the centered 92% viewport (44 → 1036).
    const cardY = 322;
    const cardW = 468;
    const cardH = 356;
    const leftLocal=t;
    const rightLocal=t;
    if (leftLocal > 0) {
      const p = springSlide(leftLocal,.28);
      const x = 44 + (1 - p) * -515 - exitE * 700;
      this.drawChallengerCard(ctx, x, cardY, cardW, cardH, {...s.defA,color:s.engine.sideColors[0]}, s.rankA, 'left', lerp(-0.16, -0.03, clamp(p, 0, 1)), 1 - exitE);
    }
    if (rightLocal > 0) {
      const p = springSlide(rightLocal,.28);
      const x = 568 + (1 - p) * 515 + exitE * 700;
      this.drawChallengerCard(ctx, x, cardY, cardW, cardH, {...s.defB,color:s.engine.sideColors[1]}, s.rankB, 'right', lerp(0.16, 0.03, clamp(p, 0, 1)), 1 - exitE);
    }

    // VS badge sits in the 56px gap between both cards, centered at x=540.
    const vsT=t-.28;
    if (vsT > 0) {
      const pop=2-springEase(clamp(vsT/.27,0,1));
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

    }
    // 3. PICK NOW! 3... 2... 1... FIGHT! (1.25s → 4.0s, 0.75s beats).
    const pickT=t-.55;
    if (pickT > 0) {
      const pop = springPop(pickT, 0.28);
      const beat = Math.min(3,Math.floor(pickT/.35)); // 0: 3..., 1: 2..., 2: 1..., 3: FIGHT!
      const numStr = beat <= 0 ? '3...' : beat === 1 ? '2...' : beat === 2 ? '1...' : 'FIGHT!';
      const sinceChange = pickT-beat*.35;
      const bump = 1+.18*(1-springEase(clamp(sinceChange/.14,0,1)));
      ctx.save();
      ctx.globalAlpha = clamp(pickT / 0.08, 0, 1) * (1 - exitE);
      ctx.translate(OUTRO_GEOM.cx, (s.engine.sideCount>2?925:806) + exitE * 360);
      const scl = Math.max(0.001, pop * bump);
      ctx.scale(scl, scl);
      ctx.rotate(0.026);
      drawCard(ctx, -392, -60, 784, 120, 24, { fill: PALETTE.paper, stroke: PALETTE.ink, strokeWidth: 6, shadowColor: P.DEEP_INK, shadowY: 9 });
      drawTape(ctx, -352, -58, 84, 26, -0.3, PALETTE.gold);
      drawTape(ctx, 352, -58, 84, 26, 0.28, PALETTE.gold);
      const size = 60;
      const w1 = measureText(ctx, 'PICK NOW!', { size, role: 'display' });
      const w2 = measureText(ctx, numStr, { size, role: 'display' });
      const gap = 20;
      const startX = -(w1 + gap + w2) / 2;
      drawText(ctx, 'PICK NOW!', startX, 3, { size, role: 'display', fill: P.BADGE_RED, stroke: PALETTE.ink, strokeWidth: 8, shadow: { dx: 0, dy: 4, color: PALETTE.ink }, align: 'left' });
      if (beat >= 3) {
        drawText(ctx, numStr, startX + w1 + gap, 3, { size, role: 'display', fill: P.BADGE_RED, stroke: PALETTE.ink, strokeWidth: 8, shadow: { dx: 0, dy: 4, color: PALETTE.ink }, align: 'left', maxWidth: 784 - (w1 + gap) - 72, minSize: 40 });
      } else {
        drawText(ctx, numStr, startX + w1 + gap, 3, { size: size + 4, role: 'display', fill: PALETTE.ink, strokeWidth: 0, shadow: null, align: 'left' });
      }
      ctx.restore();
    }
  }

  private drawIntro(ctx: CanvasRenderingContext2D, s: HudState): void {
    if(s.introT<2.21)this.drawIntroChrome(ctx,s,clamp((s.introT-1.95)/.26,0,1));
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
    const border = def.color;
    ctx.save();
    ctx.globalAlpha = clamp(alpha, 0, 1);
    ctx.translate(x + w / 2, y + h / 2);
    ctx.rotate(rotation);
    ctx.translate(-w / 2, -h / 2);

    // Cut-out card: hard shadow, coloured frame, paper face.
    drawCard(ctx, 0, 0, w, h, 24, { fill: border, stroke: PALETTE.ink, strokeWidth: 6, shadowColor: P.DEEP_INK, shadowY: 12 });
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
    drawTape(ctx, w / 2, -2, 104, 28, side === 'left' ? -0.06 : 0.07, P.WARM_PAPER);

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
    drawFighterBadge(ctx,ecx,ecy,35,def.color,def.accent,{emblem:def.archetype});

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
    const lines = wrapLines(ctx, POWER_LABELS[def.archetype], bodyStyle, w - 52).slice(0, 2);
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
    drawText(ctx, `${def.title.toUpperCase()} · ${def.archetype.toUpperCase()}`, 54, h - 24, { size: 17, role: 'mono', weight: 800, fill: ink(0.66), align: 'left', strokeWidth: 0, shadow: null, maxWidth: w - 72, minSize: 12 });
    ctx.restore();
  }

  /* ------------------------------ fight ----------------------------- */

  private drawFightHud(ctx: CanvasRenderingContext2D, s: HudState): void {
    const e=s.engine,t=e.territory,colors=e.sideColors;
    const margin=28,width=1024,columns=width/e.sideCount;
    // Fixed logical bands shared by live canvas and export. The board starts
    // at y=225; this card never occupies the surge strip or the arena.
    drawCard(ctx,margin,10,width,108,15,{fill:P.DEEP_INK,stroke:P.DEEP_INK,strokeWidth:4,shadowColor:P.DEEP_INK,shadowY:4});
    for(let side=0;side<e.sideCount;side++){
      const def=e.defs[side],b=e.getPrimary(side),left=margin+side*columns,cx=left+columns/2;
      const stage=evolutionStage(b?.evolutionHits??0),buff=e.desperationActive(side);
      if(side){ctx.fillStyle=P.DEEP_INK;ctx.fillRect(left,24,2,68);}
      drawFighterBadge(ctx,left+33,31,18,colors[side],def.accent,{emblem:e.liveArchetype(side)});
      drawText(ctx,def.name,left+57,31,{size:e.sideCount>2?29:34,role:'display',align:'left',fill:P.WARM_PAPER,strokeWidth:0,shadow:null,maxWidth:columns-83,minSize:16});
      // Short plain-English power hook right-aligned on the name row, clear of the big % readout.
      if(columns>=380){
        drawText(ctx,POWER_LABELS[e.liveArchetype(side)].toUpperCase(),left+columns-8,31,{size:14,role:'mono',weight:800,fill:withAlpha(colors[side],0.95),align:'right',strokeWidth:0,shadow:null,maxWidth:columns/2-95,minSize:10});
      }
      for(let i=0;i<stage;i++){
        ctx.fillStyle=colors[side];ctx.beginPath();ctx.arc(left+columns-16-i*8,48,2.7,0,Math.PI*2);ctx.fill();
      }
      const value=Math.round(t.pct(side))+'%';
      if(e.finalReveal&&e.finalCountStarted!==null){
        const avg=e.averageCells[side]*clamp((e.time-e.finalCountStarted-3)/1.05,0,1);
        drawText(ctx,t.counts[side]+' + '+avg.toFixed(1),cx,72,{size:33,role:'mono',weight:800,fill:P.WARM_PAPER,strokeWidth:0,shadow:null,maxWidth:columns-20,minSize:14});
      }else{
        const valueX=cx-(buff?28:0),used=drawText(ctx,value,valueX,73,{size:e.sideCount>2?53:65,role:'display',fill:hudInk(colors[side]),strokeWidth:0,shadow:null,maxWidth:columns-(buff?69:12)});
        if(buff){const x=Math.min(left+columns-51,valueX+measureText(ctx,value,{size:used,role:'display'})/2+9);drawCard(ctx,x-5,59,48,28,7,{fill:P.NIGHT_TEAL_DEEP,stroke:P.MOON_CREAM,strokeWidth:2,shadowY:0});
          drawText(ctx,'2×',x+19,73,{size:22,role:'mono',weight:800,fill:P.MOON_CREAM,strokeWidth:0,shadow:null});}
      }
    }
    const x=margin+13,y=103,w=width-26,h=10;
    ctx.save();roundRectPath(ctx,x,y,w,h,5);ctx.clip();
    let offset=x;
    for(let i=0;i<e.sideCount;i++){
      const span=w*t.frac(i);ctx.fillStyle=colors[i];ctx.fillRect(offset,y,span,h);offset+=span;
      if(i<e.sideCount-1&&span>0){ctx.fillStyle=P.WARM_PAPER;ctx.fillRect(offset-1,y,2,h);}
    }
    ctx.restore();
    const label=e.finalCountStarted!==null?(e.countdown>0?'FINAL · '+e.countdown:'FINAL COUNT'):formatClock(e.time);
    const surgeStrip=!!(e.surgeWarning||e.arenaSurge);
    drawText(ctx,label,surgeStrip?106:540,surgeStrip?164:139,{size:23,role:'mono',weight:800,fill:P.WARM_PAPER,strokeWidth:0,shadow:null,maxWidth:400});
  }

  private drawSurgeStamp(ctx:CanvasRenderingContext2D,s:HudState):void {
    const e=s.engine,warning=e.surgeWarning,active=e.arenaSurge;
    if(!warning&&!active){
      if(e.time>=55&&e.time<57.2){
        drawCard(ctx,340,158,400,39,6,{fill:P.WARM_PAPER,stroke:P.DEEP_INK,strokeWidth:3,shadowY:4});
        drawText(ctx,'LOCK-IN ACTIVE',540,178,{size:27,role:'display',fill:P.DEEP_INK,strokeWidth:0,shadow:null});
      }
      return;
    }
    const remain=warning?warning.start-e.time:active!.end-e.time;
    const title=warning?'SURGE INCOMING':SURGE_LABELS[active!.kind];
    const p=warning?{alpha:1,scale:1,rotation:0,compact:1}:stampPose(e.time-active!.start);
    // Reserve distinct bands: HUD ends at y=140; frame begins y=207.
    // The timer moves to a dedicated left slot while the stamp is visible.
    const c=clamp(p.compact,0,1),w=740+(510-740)*c,h=50+(36-50)*c;
    const scale=Math.min(1.02,p.scale);
    ctx.save();ctx.beginPath();ctx.rect(205,121,855,86);ctx.clip();
    ctx.translate(635,164);ctx.rotate(p.rotation);ctx.scale(scale,scale);ctx.globalAlpha=clamp(p.alpha,0,1);
    drawCard(ctx,-w/2,-h/2,w,h,7,{fill:P.WARM_PAPER,stroke:P.DEEP_INK,strokeWidth:3,shadowColor:P.DEEP_INK,shadowY:4});
    // Red ink stripe and tape, with a dark title on cream for phone legibility.
    ctx.fillStyle=P.ROOF_RUST;ctx.fillRect(-w/2+12,-h/2+4,42,4);ctx.fillRect(w/2-54,-h/2+4,42,4);
    for(const side of [-1,1])drawTape(ctx,side*(w/2-17),-h/2+5,39,12,side*.24,P.WARM_PAPER);
    drawText(ctx,title, -46,-1,{size:35-7*c,role:'display',weight:400,fill:P.DEEP_INK,strokeWidth:0,shadow:null,maxWidth:w-155,minSize:25});
    drawText(ctx,Math.max(0,remain).toFixed(1)+'s',w/2-55,-1,{size:29-5*c,role:'mono',weight:800,fill:P.ROOF_RUST,strokeWidth:0,shadow:null});
    ctx.fillStyle=P.ROOF_RUST;ctx.fillRect(-w/2+14,h/2-7,(w-28)*clamp(remain/(warning?1.5:5),0,1),3);
    ctx.restore();
  }

  private drawKo(ctx: CanvasRenderingContext2D, s: HudState): void {
    const o = s.outro;
    if (!o) return;
    if(s.koT<.95)return;
    const t=s.koT-.95;
    ctx.save();
    // Dark-neon champion banner, with the actual victory condition.
    const pop=1+.5*(1-springEase(clamp(t/.5,0,1))),color=o.winnerDef.color;
    const reason=s.engine.finishReason==='lock'?'HALF BOARD LOCKED':s.engine.finishReason==='count'?'FINAL COUNT WINNER':s.engine.winnerSide!==null&&s.engine.territory.counts[s.engine.winnerSide]===s.engine.territory.total?'100% TERRITORY CONQUERED':'LAST CORE STANDING';
    ctx.save();ctx.globalAlpha=Math.min(1,pop);ctx.translate(OUTRO_GEOM.cx,830+(1-pop)*30);
    ctx.scale(pop,pop);
    drawCard(ctx,-445,-177,890,340,30,{fill:P.WARM_PAPER,stroke:P.DEEP_INK,strokeWidth:3,shadowColor:P.DEEP_INK,shadowY:4});

    drawTape(ctx,-395,-170,100,28,-.25,P.MOON_CREAM);drawTape(ctx,395,-170,100,28,.25,P.MOON_CREAM);
    ctx.fillStyle=P.GOLD;ctx.fillRect(-416,-150,832,8);
    ctx.fillStyle=P.WARM_PAPER;ctx.fillRect(-416,138,832,4);
    drawText(ctx,reason,0,-125,{size:28,role:'mono',weight:800,fill:P.DEEP_INK,strokeWidth:0,shadow:null,maxWidth:830});
    drawText(ctx,'VICTORY',0,-47,{size:100,role:'display',fill:P.DEEP_INK,strokeWidth:0,shadow:null,maxWidth:810});
    drawFighterBadge(ctx,-320,65,48,color,o.winnerDef.accent,{emblem:o.winnerDef.archetype});
    drawText(ctx,o.winnerDef.name,45,55,{size:58,role:'display',fill:P.DEEP_INK,strokeWidth:0,shadow:null,maxWidth:650});
    drawText(ctx,o.winnerDef.title.toUpperCase(),45,111,{size:23,role:'mono',weight:800,fill:color,strokeWidth:0,shadow:null,maxWidth:650});
    ctx.restore();

    // Streak line.
    const streak = o.summary.streakAfter;
    const streakPop = springPop(t - 0.32, 0.26);
    if (streak >= 2 && streakPop > 0.001) {
      ctx.save();
      ctx.translate(OUTRO_GEOM.cx, 1052);
      ctx.scale(streakPop, streakPop);
      const label = `${streak} WIN STREAK`;
      const w = 300;
      drawCard(ctx, -w / 2, -26, w, 52, 26, { fill: P.NIGHT_TEAL_DEEP, stroke: PALETTE.gold, strokeWidth: 4, shadowColor: P.DEEP_INK, shadowY: 6 });
      flameGlyph(ctx, -w / 2 + 40, 0, 15);
      drawText(ctx, label, 16, 1, { size: 28, role: 'mono', weight: 800, fill: P.GOLD, strokeWidth: 0, shadow: null });
      ctx.restore();
    } else if (streak < 2 && streakPop > 0.001) {
      ctx.save();
      ctx.translate(OUTRO_GEOM.cx, 1052);
      ctx.scale(streakPop, streakPop);
      drawCard(ctx, -190, -26, 380, 52, 26, { fill: P.DEEP_INK, stroke: withAlpha(PALETTE.gold, 0.6), strokeWidth: 4, shadowColor: P.DEEP_INK, shadowY: 6 });
      drawText(ctx, `+1 WIN · ${o.summary.streakAfter} WIN STREAK`, 0, 1, { size: 24, role: 'mono', weight: 800, fill: PALETTE.paper, strokeWidth: 0, shadow: null, maxWidth: 356, minSize: 16 });
      ctx.restore();
    }
    ctx.restore();
  }

  /* ------------------------------ outro ----------------------------- */

  private drawOutro(ctx: CanvasRenderingContext2D, s: HudState): void {
    const o = s.outro;
    if (!o) return;
    const t = s.outroT;
    const G={...OUTRO_GEOM,panelH:Math.max(132,Math.min(5,o.rowsAfter.length)*(OUTRO_GEOM.rowH+OUTRO_GEOM.rowGap)+22)};
    const panelBottom=G.panelY+G.panelH;
    const stripY=panelBottom+(o.hasWinnerStrip?G.stripH+22:14);
    const lay={panelBottom,stripY,nextY:stripY+G.stripH+14,bannerY:G.bannerY};

    // Scrim over the world.
    ctx.save();
    const scrim = P.NIGHT_TEAL;ctx.fillStyle = scrim;
    ctx.fillRect(0, 0, VIEW.W, VIEW.H);
    ctx.restore();

    // Fan comment cards tumble behind the panels.


    // 1. Header.
    ctx.save();
    const headSlide = springSlide(t, 0.36);
    ctx.translate(G.cx, lerp(-150, G.titleY, headSlide));
    drawText(ctx, 'LEADERBOARD', 0, 0, {
      size: 80,
      role: 'display',
      fill: P.GOLD,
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
      const sub = 'TOTAL WINS  ·  SEASON 1';
      drawText(ctx, sub, G.cx, G.subY, { size: 21, role: 'mono', weight: 800, fill: withAlpha(PALETTE.paper, 0.82), strokeWidth: 0, shadow: null, letterSpacing: '1px', maxWidth: 840, minSize: 15 });
      ctx.restore();
    }

    // 2. Top-5 panel.
    const panelOff = (1 - Math.min(1, springSlide(t, 0.45))) * 700;
    ctx.save();
    ctx.translate(0, panelOff);
    drawCard(ctx, G.x, G.panelY, G.w, G.panelH, 26, { fill: P.NIGHT_TEAL_DEEP, stroke: P.DEEP_INK, strokeWidth: 7, shadowColor: P.DEEP_INK, shadowY: 12 });
    ctx.save();
    roundRectPath(ctx, G.x + 4, G.panelY + 4, G.w - 8, G.panelH - 8, 23);
    ctx.clip();

    const top5 = o.rowsAfter.slice(0, 5);
    const reorder = climbEase(clamp((t - 0.85) / 0.8, 0, 1));
    const rowStep = G.rowH + G.rowGap;
    for (let i = 0; i < top5.length; i++) {
      const row = top5[i];
      const beforeIdx = o.rowsBefore.findIndex((r) => r.id === row.id);
      const beforeSlot = beforeIdx >= 0 && beforeIdx < 5 ? beforeIdx : 5.45;
      const slot = lerp(beforeSlot, i, reorder);
      const rowY = G.panelY + G.pad + slot * rowStep;
      // Rows are pre-populated: fully visible from t = 0 (before the panel slides in). No blank flash.
      const appear = 1;
      this.drawLeaderboardRow(ctx, row, G.x + 8, rowY + G.rowH / 2, G.w - 16, G.rowH, o, t, appear, reorder);
    }
    ctx.restore(); // release top-five clipping before winner strip
    // Winner strip when the winner is outside the top 5.
    if (o.hasWinnerStrip) {
      const wsY = G.panelY + G.panelH + 8;
      ctx.save();
      drawCard(ctx, G.x + 8, wsY, G.w - 16, G.stripH, 22, { fill: P.NIGHT_TEAL_DEEP, stroke: PALETTE.gold, strokeWidth: 4, shadowColor: P.DEEP_INK, shadowY: 8 });
      const cy = wsY + G.stripH / 2;
      const winnerRow = o.rowsAfter.find((r) => r.id === o.summary.winnerId);
      if (winnerRow) this.drawLeaderboardRow(ctx, winnerRow, G.x + 8, cy, G.w - 16, G.stripH, o, t, 1, 1, true);
      ctx.restore();
    }
    ctx.restore();

    // 3. Remaining roster strip.
    const stripAppear = clamp((t - 0.55) / 0.4, 0, 1);
    if (stripAppear > 0) {
      const off = (1 - springSlide(t - 0.55, 0.4)) * 180;
      ctx.save();
      ctx.globalAlpha = stripAppear;
      ctx.translate(0, off);
      const sy = lay.stripY;
      drawCard(ctx, G.x, sy, G.w, G.stripH, 24, { fill: P.NIGHT_TEAL_DEEP, stroke: P.DEEP_INK, strokeWidth: 5, shadowColor: P.DEEP_INK, shadowY: 9 });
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
        drawFighterBadge(ctx,0,0,20,def.color,def.accent,{emblem:def.archetype});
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
      drawCard(ctx, G.x, ny, G.w, G.nextH, 22, { fill: P.DEEP_INK, stroke: PALETTE.gold, strokeWidth: 4, shadowColor: P.DEEP_INK, shadowY: 8 });
      drawText(ctx, 'SUGGESTED NEXT', G.x + 24, ny + 34, { size: 32, role: 'display', fill: PALETTE.gold, stroke: PALETTE.ink, strokeWidth: 6, shadow: { dx: 0, dy: 2, color: PALETTE.ink }, align: 'left' });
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
          drawFighterBadge(ctx, 326, ny + G.nextH / 2 + bobA, 22, dA.color, dA.accent, { emblem: dA.archetype });
          const size = 31;
          drawText(ctx, labelA, 358, ny + 46, { size, role: 'display', fill: PALETTE.paper, stroke: PALETTE.ink, strokeWidth: 6, shadow: { dx: 0, dy: 2, color: PALETTE.ink }, align: 'left', maxWidth: 262, minSize: 20 });
          const vsW = 46;
          drawText(ctx, 'VS', 660, ny + 46, { size: 32, role: 'display', fill: PALETTE.gold, stroke: PALETTE.ink, strokeWidth: 6, shadow: { dx: 0, dy: 2, color: PALETTE.ink } });
          drawFighterBadge(ctx, 726, ny + G.nextH / 2 + bobB, 22, dB.color, dB.accent, { emblem: dB.archetype });
          drawText(ctx, labelB, 758, ny + 46, { size, role: 'display', fill: PALETTE.paper, stroke: PALETTE.ink, strokeWidth: 6, shadow: { dx: 0, dy: 2, color: PALETTE.ink }, align: 'left', maxWidth: 246, minSize: 20 });
          void vsW;
        }
      } else {
        drawText(ctx, 'NEXT MATCH LOADING', 680, ny + 46, { size: 30, role: 'display', fill: PALETTE.paper, stroke: PALETTE.ink, strokeWidth: 6, align: 'left' });
      }
      ctx.restore();
    }

    // 5. Comment bait banner (4.5s → end).
    const baitLocal = t - DIRECTOR.COMMENT_BAIT_SECONDS;
    if (baitLocal > 0) this.drawCommentBait(ctx, o, baitLocal);

    // Detached words tumble in front of everything.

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
    const before = o.rowsBefore.find((r) => r.id === row.id);
    const delta = row.wins - (before?.wins ?? 0);
    const y = cy - h / 2;
    ctx.save();
    ctx.globalAlpha *= alpha;

    // Row plate.
    const plateH = compact ? h - 12 : h - 4;
    const plateY = compact ? y + 6 : y + 2;
    roundRectPath(ctx, x, plateY, w, plateH, 18);
    ctx.fillStyle = P.WARM_PAPER;
    ctx.fill();
    ctx.lineWidth = isWinner ? 4 : 2;
    ctx.strokeStyle = isWinner ? PALETTE.gold : P.DEEP_INK;
    ctx.stroke();
    if (isWinner) {
      // Subtle moving shine on the winner row.
      ctx.save();
      roundRectPath(ctx, x, plateY, w, plateH, 18);
      ctx.clip();
      const sg = paintAlpha(P.GOLD,0.26);ctx.fillStyle = sg;
      ctx.fillRect(x, plateY, w, plateH);
      ctx.restore();
    }

    // Rank badge (the winner's badge keeps a gentle heartbeat).
    const rankX = x + 42;
    const rankColors: Record<number, string> = { 1: P.GOLD, 2: P.WARM_PAPER, 3: P.GOLD };
    const rb = rankColors[row.rank] ?? P.NIGHT_TEAL_DEEP;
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
    drawFighterBadge(ctx, x + 104, cy, compact ? 20 : 22, row.color, row.accent, { emblem: def?.archetype ?? null });

    // Name + record.
    const nameX = x + 142;
    const nameSize = drawText(ctx, row.name, nameX, cy - 11, {
      size: compact ? 36 : 38,
      role: 'display',
      fill: P.DEEP_INK,
      strokeWidth: 0,
      shadow: null,
      align: 'left',
      maxWidth: 330,
      minSize: 22,
    });
    if (!compact) {
      drawText(ctx, row.tag || `STREAK ${row.streak}`, nameX, cy + 24, { size: 21, role: 'ui', weight: 600, fill: withAlpha(P.DEEP_INK, 0.8), align: 'left', strokeWidth: 0, shadow: null });
    }
    // Streak flame chip.
    if (row.streak >= 2) {
      const nameW = measureText(ctx, row.name, { size: nameSize, role: 'display' });
      const chipX = Math.min(nameX + nameW + 16, x + w - 300);
      const chipY = compact ? cy : cy - 10;
      const label = `${row.streak}`;
      roundRectPath(ctx, chipX, chipY - 16, 74, 32, 16);
      ctx.fillStyle = P.NIGHT_TEAL_DEEP;
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = PALETTE.gold;
      ctx.stroke();
      flameGlyph(ctx, chipX + 20, chipY, 10);
      drawText(ctx, label, chipX + 48, chipY + 1, { size: 22, role: 'mono', weight: 800, fill: P.GOLD, strokeWidth: 0, shadow: null });
    }

    // W–L only, including compact rows.
    const rightX=x+w-22;
    drawText(ctx,`${row.wins}W–${row.losses}L`,rightX,cy,{size:compact?29:32,role:'mono',weight:800,fill:P.DEEP_INK,align:'right',strokeWidth:0,shadow:null});
    // +RANK UP badge for the winner.
    if (isWinner && o.summary.rankUp && t >= 1.62) {
      const local = t - 1.62;
      const pop = Math.max(0.001, springPop(local, 0.24));
      ctx.save();
      ctx.translate(x + w - 96, plateY);
      const beat = 1 + 0.045 * Math.sin(local * 6.8);
      ctx.scale(pop * beat, pop * beat);
      ctx.rotate(-0.03);
      drawCard(ctx, -86, -19, 172, 38, 19, { fill: P.CLONE, stroke: PALETTE.ink, strokeWidth: 4, shadowColor: P.DEEP_INK, shadowY: 4 });
      drawText(ctx, '+RANK UP', 0, 1, { size: 24, role: 'mono', weight: 800, fill: PALETTE.ink, strokeWidth: 0, shadow: null });
      ctx.restore();
    } else if (isWinner && !o.summary.rankUp && delta > 0 && t >= 1.62 && !compact) {
      const pop = Math.max(0.001, springPop(t - 1.62, 0.24));
      const beat = 1 + 0.045 * Math.sin((t - 1.62) * 6.8);
      ctx.save();
      ctx.translate(x + w - 110, plateY);
      ctx.scale(pop * beat, pop * beat);
      drawCard(ctx, -92, -19, 184, 38, 19, { fill: PALETTE.gold, stroke: PALETTE.ink, strokeWidth: 4, shadowColor: P.DEEP_INK, shadowY: 4 });
      drawText(ctx, `+${delta} WIN`, 0, 1, { size: 22, role: 'mono', weight: 800, fill: PALETTE.ink, strokeWidth: 0, shadow: null });
      ctx.restore();
    }
    ctx.restore();
    void reorder;
  }

  private drawCommentBait(ctx: CanvasRenderingContext2D, o: OutroData, local: number): void {
    const G = OUTRO_GEOM;
    const drop = clamp(local / 0.34, 0, 1);
    const yOff = (1 - clamp(springEase(drop),0,1)) * 200;
    const cy = G.bannerY + yOff;
    const rot = -0.022 + (1 - drop) * -0.06;

    ctx.save();
    ctx.translate(G.cx, cy + G.bannerH / 2);
    ctx.rotate(rot);
    ctx.translate(-G.cx, -(cy + G.bannerH / 2));

    // Slips share the card transform, so they stay tucked in throughout the drop.
    for(const n of [-1,0,1]){
      ctx.save();ctx.translate(G.cx+n*235,cy+26);ctx.rotate(n*.19);
      drawCard(ctx,-158,-129,316,160,12,{fill:P.WARM_PAPER,stroke:P.DEEP_INK,strokeWidth:5});
      ctx.fillStyle=[P.BADGE_RED,P.BOW,P.HAMMER][n+1];ctx.fillRect(-132,-100,26,26);
      ctx.fillStyle=P.POISON;ctx.fillRect(-92,-94,193,8);ctx.fillRect(-132,-53,240,6);
      ctx.restore();
    }
    // Cut-out paper banner.
    drawCard(ctx, G.x, cy, G.w, G.bannerH, 26, { fill: PALETTE.paper, stroke: PALETTE.ink, strokeWidth: 8, shadowColor: P.DEEP_INK, shadowY: 14 });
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
        shadow: { dx: 0, dy: 4, color: paintAlpha(P.DEEP_INK,0.16) },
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
      drawText(ctx,'COMMENT: NAME + 1 POWER',0,0,{size:50,role:'display',fill:P.BADGE_RED,stroke:PALETTE.ink,strokeWidth:6,shadow:null,maxWidth:G.w-100,minSize:36});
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
    ctx.fillStyle = paintAlpha(P.BADGE_RED,0.16);
    ctx.fillRect(SAFE.safeRight, 0, VIEW.W - SAFE.safeRight, VIEW.H);
    ctx.fillRect(0, SAFE.safeBottom, VIEW.W, VIEW.H - SAFE.safeBottom);
    ctx.strokeStyle = paintAlpha(P.BURNT_ORANGE,0.85);
    ctx.lineWidth = 5;
    ctx.setLineDash([18, 12]);
    ctx.strokeRect(SAFE.safeRight, 0, VIEW.W - SAFE.safeRight, VIEW.H);
    ctx.strokeRect(0, SAFE.safeBottom, VIEW.W, VIEW.H - SAFE.safeBottom);
    ctx.setLineDash([]);
    drawText(ctx, 'RIGHT 14% UI SAFE', SAFE.safeRight + 8, 300, { size: 24, role: 'mono', weight: 800, fill: P.GOLD, strokeWidth: 0, shadow: null, rotation: Math.PI / 2 });
    drawText(ctx, 'BOTTOM 22% UI SAFE', 260, SAFE.safeBottom + 40, { size: 24, role: 'mono', weight: 800, fill: P.GOLD, strokeWidth: 0, shadow: null });
    ctx.restore();
  }
}

export { withAlpha as hudWithAlpha };
