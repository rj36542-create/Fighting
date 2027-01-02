import {CUT} from '../theme/cutoutStyle';
import { P, alpha as paintAlpha } from '../theme/palette';
import { stampPose, springEase, climbEase, backOut14, backOut16, backOut20, power3In } from '../ui/hudMotion';
import { evolutionStage } from '../physics/engine';
import { POWER_LABELS } from '../fighters/powerLabels';
import { ARENA_SURGE, DIRECTOR, SAFE, VIEW } from '../config/layout';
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

function awning(c:CanvasRenderingContext2D,x:number,y:number,w:number,h:number){
  c.save();
  const count=2*Math.round(w/84);
  c.fillStyle=P.DEEP_INK;c.fillRect(x,y,w,h+3);
  for(let i=0;i<count;i++){
    c.fillStyle=i%2?'#FFFFFF':P.BURNT_ORANGE;
    c.fillRect(x+Math.floor(i*w/count),y,Math.ceil(w/count),h);
  }
  c.restore();
}

/** Copy for the overhead surge stamp and the compact countdown pill. */
function surgeCopy(kind: string, remain: number): { title: string; sub: string; short: string } {
  const secs = Math.max(0, remain).toFixed(1) + 's';
  if (kind === 'hyper_speed') return { title: 'SPEED 2×!', sub: `BOTH FIGHTERS · 2× SPEED · ${secs}`, short: 'SPEED 2×' };
  if (kind === 'double_impact') return { title: 'POWER 2×!', sub: `DOUBLE IMPACT · 2× POWER · ${secs}`, short: 'POWER 2×' };
  if (kind === 'frontline_orb') return { title: 'FRONTLINE ORB!', sub: `GRAB THE ORB · 2× POWER · ${secs}`, short: 'ORB 2×' };
  if (kind === 'meteor_burst') return { title: 'METEOR BURST!', sub: `EXTRA BLAST ON EVERY HIT · ${secs}`, short: 'METEOR BURST' };
  return { title: 'SHOCKWAVE BOUNCE!', sub: `KNOCKBACK RING ON HITS · ${secs}`, short: 'SHOCKWAVE' };
}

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
  /** True KO (0 tiles left) gets flash + VICTORY finale; Final Count gets a plain card. */
  koFinale: boolean;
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

function withAlpha(hex: string, alpha: number): string {
  const h = hex.replace('#', '');
  const full = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
  const n = parseInt(full, 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
}

/** Light tint of the signature color, keeping muted colors readable on the dark HUD. */
function hudInk(hex:string):string{
  const n=parseInt(hex.replace('#',''),16);
  const tint=(c:number)=>Math.round(c*.82+255*.18);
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
  ctx.lineWidth = lineWidth>0?CUT.line:0;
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
    if(!this.strip)this.strip=document.createElement('canvas');
    const width=c.canvas.width,height=Math.max(1,Math.round(203*c.canvas.height/VIEW.H));
    if(this.strip.width!==width||this.strip.height!==height){
      this.strip.width=width;this.strip.height=height;this.match=undefined;
    }
    const second=Math.floor(e.time);
    const surgeStrip=!!(e.surgeWarning||e.arenaSurge);
    let changed=this.match!==e||this.lastSecond!==second||this.lastSurgeStrip!==surgeStrip;
    for(let i=0;i<e.sideCount;i++){
      const stage=evolutionStage(e.getPrimary(i)?.evolutionHits??0);
      const key=Math.round(e.territory.pct(i))+128*stage;
      const emblem=e.liveArchetype(i);
      if(key!==this.lastState[i]||emblem!==this.emblems[i])changed=true;
      this.lastState[i]=key;this.emblems[i]=emblem;
    }
    if(changed){
      const layer=this.strip.getContext('2d')!;
      layer.setTransform(width/VIEW.W,0,0,height/203,0,0);
      layer.clearRect(0,0,VIEW.W,203);
      this.drawFightHud(layer,s);this.match=e;this.lastSecond=second;this.lastSurgeStrip=surgeStrip;
    }
    c.drawImage(this.strip,0,0,VIEW.W,203);
  }

  private score?:HTMLElement;
  private scoreEngine?:MatchEngine;
  private scoreValues:string[]=[];
  private seamLeft=-1;
  private liveScore(ctx:CanvasRenderingContext2D,s:HudState){
    const e=s.engine, host=ctx.canvas.parentElement;
    const standings=s.phase==='outro'||s.phase==='finished';
    if(host?.id==='stage-wrap'&&host.classList.contains('standings')!==standings)
      host.classList.toggle('standings',standings);
    if(host?.id!=='stage-wrap'||s.phase!=='fight'){
      if(this.score&&!this.score.hidden)this.score.hidden=true;
      return false;
    }
    if(!this.score||this.scoreEngine!==e){
      host.querySelector('#paper-score')?.remove();
      const root=document.createElement('div');
      root.id='paper-score';
      root.classList.toggle('many',e.sideCount>2);
      root.innerHTML='<div class="mode"></div><div class="lineup"></div><time></time><div class="meter"></div><div class="readings"></div><footer></footer><span class="seam-ball" aria-hidden="true"><i></i></span>';
      const [mode,row,,bar,values,footer]=Array.from(root.children);
      mode.textContent='● CHAOS: '+s.chaos.shortName+' RANKED '+(e.sideCount===2?'DUEL':e.sideCount+'-WAY');
      for(let i=0;i<e.sideCount;i++){
        if(i===Math.ceil(e.sideCount/2)){
          row.append(document.createElement('em'));
          footer.append(document.createElement('em'));
        }
        const rank=i===0?s.rankA:i===1?s.rankB:null;
        const label=document.createElement('b'),badge=document.createElement('span');
        badge.textContent=rank?'#'+rank:'NEW';
        badge.style.borderColor=e.sideColors[i];
        label.append(badge,e.defs[i].name);
        row.append(label);
        const segment=document.createElement('i');
        segment.style.backgroundColor=e.sideColors[i];
        bar.append(segment);
        values.append(document.createElement('b'));
        const power=document.createElement('span');
        power.style.borderColor=e.sideColors[i];
        footer.append(power);
      }
      host.append(root);
      this.score=root;this.scoreEngine=e;this.scoreValues=[];this.seamLeft=-1;
    }
    const root=this.score;
    if(root.hidden)root.hidden=false;
    const middle=Math.ceil(e.sideCount/2);
    for(let i=0;i<e.sideCount;i++){
      const n=Math.round(e.territory.pct(i)*10);
      if(this.scoreValues[i]!==String(n)){
        root.children[4].children[i].textContent=(n/10).toFixed(1)+'%';
        (root.children[3].children[i] as HTMLElement).style.flex=String(n);
        this.scoreValues[i]=String(n);
      }
      // Default: the fighter's crisp power hook. Only a real live boost on
      // this fighter flips the pill to a bold multiplier badge.
      const boost=e.finalRushActive()?'1.7× SPEED!':e.arenaSurge?.kind==='hyper_speed'?'2× SPEED!'
        :e.arenaSurge?.kind==='double_impact'?'2× POWER!'
        :e.overdriveSide===i&&e.time<e.overdriveUntil-1e-7?'ORB BOOST!'
        :e.defs[i].hook;
      if(this.scoreValues[6+i]!==boost){
        const pill=root.children[5].children[i< middle?i:i+1] as HTMLElement;
        pill.textContent=boost;
        pill.classList.toggle('boost',boost.endsWith('!'));
        this.scoreValues[6+i]=boost;
      }
    }
    // Tug-of-war divider ball rides the live territory seam (side 0 share).
    const seam=2.52+clamp(e.territory.frac(0),0,1)*94.96;
    if(Math.abs(this.seamLeft-seam)>.02){
      const ball=root.lastElementChild as HTMLElement;
      if(ball)ball.style.left=seam.toFixed(2)+'%';
      const values=root.children[4];
      const first=values.firstElementChild as HTMLElement;
      const last=values.lastElementChild as HTMLElement;
      first.style.transform=seam<17?'translateX(calc('+seam+'cqw + 1px))':'';
      last.style.transform=seam>83?'translateX(calc(-'+(100-seam)+'cqw - 1px))':'';
      this.seamLeft=seam;
    }
    const second=Math.floor(e.time);
    if(this.scoreValues[4]!==String(second)){
      root.children[2].textContent=formatClock(e.time);
      this.scoreValues[4]=String(second);
    }
    if(e.finalCountStarted!==null){
      const label='FINAL COUNT · '+(e.countdown||'TIME');
      if(this.scoreValues[5]!==label){root.children[5].children[middle].textContent=label;this.scoreValues[5]=label;}
      return true;
    }
    const next=(e.surgeOrdinal+1)*ARENA_SURGE.INTERVAL;
    const end=e.arenaSurge?.end??Math.min(next,DIRECTOR.SUDDEN_DEATH_SECONDS);
    const tick=Math.ceil(Math.max(0,end-e.time)*10);
    if(this.scoreValues[5]!==String(tick)){
      const prefix=e.arenaSurge?'SURGE':next>=DIRECTOR.SUDDEN_DEATH_SECONDS?'FINAL COUNT':'NEXT SURGE';
      root.children[5].children[middle].textContent=prefix+': '+(tick/10).toFixed(1)+'s';
      this.scoreValues[5]=String(tick);
    }
    return true;
  }

  draw(ctx: CanvasRenderingContext2D, s: HudState): void {
    ctx.save();
    ctx.setTransform(ctx.canvas.width/VIEW.W,0,0,ctx.canvas.height/VIEW.H,0,0);
    const live=this.liveScore(ctx,s);
    if (s.phase === 'intro') {
      this.drawIntro(ctx, s);
    } else if (s.phase === 'fight') {
      if(!live)this.cachedHud(ctx,s);
      this.drawSurgeStamp(ctx,s);
      const {finalCountStarted,countdown,time}=s.engine;
      if(finalCountStarted!==null&&countdown>0){
        const beat=clamp(time-finalCountStarted-(3-countdown),0,1);
        const land=backOut16(clamp(beat/.22,0,1));
        ctx.save();
        ctx.translate(540,344-168*(1-land));
        ctx.rotate((countdown%2?1:-1)*.07*(1-beat));
        starburst(ctx,4,5,94,94,12,P.DEEP_INK,P.DEEP_INK,6,0);
        starburst(ctx,0,0,94,94,12,P.GOLD,P.DEEP_INK,6,0);
        drawText(ctx,String(countdown),0,3,{size:109,role:'display',fill:P.WARM_PAPER,stroke:P.DEEP_INK,strokeWidth:10,shadow:null});
        ctx.restore();
      }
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
    const t = s.introT;
    const exitE = clamp(exit, 0, 1);
    // Whip-off (4.62s -> 5.0s): intro elements accelerate off-screen with power3.in.
    const whip = power3In(clamp((t - 4.62) / 0.38, 0, 1));

    // Chaos rule pill seated at the top (cleanly below the mobile status bar).
    const labelLocal = clamp(t / 0.25, 0, 1);
    if (labelLocal > 0 && whip < 1) {
      ctx.save();
      ctx.globalAlpha = labelLocal * (1 - whip);
      const label = `CHAOS RULE: ${s.chaos.name}`;
      const w = Math.min(840, measureText(ctx, label, { size: 23, role: 'mono', weight: 800 }) + 64);
      const y = lerp(46, 62, easeOutCubic(labelLocal)) - whip * 140;
      drawCard(ctx, OUTRO_GEOM.cx - w / 2, y - 22, w, 44, 22, { fill: paintAlpha(P.DEEP_INK, 0.92), stroke: withAlpha(PALETTE.gold, 0.6), strokeWidth: 3, shadowColor: P.DEEP_INK, shadowY: 5 });
      drawText(ctx, label, OUTRO_GEOM.cx, y + 1, { size: 23, role: 'mono', weight: 800, fill: PALETTE.paper, strokeWidth: 0, shadow: null, align: 'center', letterSpacing: '1px' });
      ctx.restore();
    }
    void exitE;

    // Cards drop straight down from -120vh, staggered 90ms, wobbling ±6° -> ±1.5°,
    // then squash-settle with opaque corner dust puffs on landing.
    const cardDust = (w: number, h: number, loc: number) => {
      const dAge = loc - 0.3;
      if (dAge <= 0 || dAge >= 0.34) return;
      const u = dAge / 0.34;
      for (const sx2 of [-1, 1]) for (let j = 0; j < 3; j++) {
        const px = sx2 < 0 ? 22 + j * 18 : w - 22 - j * 18;
        const py = h - 2 - j * 9 * u - u * 5;
        const r = (11 - j * 2) * (1 - u * 0.55);
        ctx.beginPath();
        ctx.moveTo(px - r, py); ctx.lineTo(px - r * .3, py - r); ctx.lineTo(px + r * .7, py - r * .5);
        ctx.lineTo(px + r, py + r * .4); ctx.lineTo(px, py + r); ctx.closePath();
        ctx.fillStyle = j % 2 ? P.WARM_PAPER : P.MOON_CREAM; ctx.fill();
        ctx.lineWidth = 3; ctx.strokeStyle = P.DEEP_INK; ctx.stroke();
      }
    };
    if (s.engine.sideCount > 2) {
      const cols = 2, w = 468, h = 235;
      for (let i = 0; i < s.engine.sideCount; i++) {
        const start = 0.06 + i * 0.09;
        const drop = clamp((t - start) / 0.46, 0, 1);
        if (drop <= 0) continue;
        const d = s.engine.defs[i], x = 44 + (i % cols) * 524, yBase = 292 + Math.floor(i / cols) * 248;
        const loc = Math.max(0, t - start);
        const y = yBase + (1 - backOut14(drop)) * (-1.2*VIEW.H) - whip * 900;
        const wob = lerp(6, 1.5, clamp(loc / 0.85, 0, 1)) * (Math.PI / 180);
        const rot = Math.sin(loc * 19) * wob * Math.exp(-loc * 1.8);
        const sq = loc > 0.3 ? Math.exp(-(loc - 0.3) * 11) * Math.sin((loc - 0.3) * 42) : 0;
        ctx.save(); ctx.globalAlpha = clamp(drop * 5, 0, 1) * (1 - whip);
        ctx.translate(x + w / 2, y + h / 2); ctx.rotate(rot); ctx.scale(1 + 0.045 * sq, 1 - 0.07 * sq); ctx.translate(-(x + w / 2), -(y + h / 2));
        drawCard(ctx, x, y, w, h, 18, { fill: P.DEEP_INK, stroke: s.engine.sideColors[i], strokeWidth: 4, shadowY: 4 });
        drawFighterBadge(ctx, x + 92, y + 94, 54, d.color, d.accent, { emblem: d.archetype });
        drawText(ctx, d.name, x + 182, y + 68, { size: 44, role: 'display', fill: s.engine.sideColors[i], align: 'left', maxWidth: w - 195, minSize: 26, strokeWidth: 0, shadow: null });
        drawText(ctx, POWER_LABELS[d.archetype], x + w / 2, y + 193, { size: 24, role: 'mono', fill: P.WARM_PAPER, maxWidth: w - 22, minSize: 15, strokeWidth: 0, shadow: null });
        ctx.save(); ctx.translate(x, y); cardDust(w, h, loc); ctx.restore();
        ctx.restore();
      }
    } else {
      // 1v1: challenger cards drop from above, staggered 90ms (0.10s / 0.19s).
      const cardY = 322, cardW = 468, cardH = 356;
      const dropCard = (start: number, x: number, def: FighterDef, rank: number | null, side: 'left' | 'right', color: string) => {
        const drop = clamp((t - start) / 0.46, 0, 1);
        if (drop <= 0) return;
        const loc = Math.max(0, t - start);
        const y = cardY + (1 - backOut14(drop)) * (-1.2*VIEW.H) - whip * 90;
        const sgn = side === 'left' ? -1 : 1;
        const wob = lerp(6, 1.5, clamp(loc / 0.85, 0, 1)) * (Math.PI / 180);
        const rot = sgn * (Math.PI/120 + .75*Math.cos(loc*19)*wob*Math.exp(-loc*4)) - whip * 0.2 * sgn;
        const sq = loc > 0.3 ? Math.exp(-(loc - 0.3) * 11) * Math.sin((loc - 0.3) * 42) : 0;
        ctx.save();
        ctx.globalAlpha = clamp(drop * 5, 0, 1) * (1 - whip);
        ctx.translate(x + cardW / 2, y + cardH / 2); ctx.rotate(rot); ctx.scale(1 + 0.045 * sq, 1 - 0.07 * sq); ctx.translate(-(x + cardW / 2), -(y + cardH / 2));
        this.drawChallengerCard(ctx, x, y, cardW, cardH, { ...def, color }, rank, side, 0, 1);
        ctx.save(); ctx.translate(x, y); cardDust(cardW, cardH, loc); ctx.restore();
        ctx.restore();
      };
      dropCard(0.10, 44 - whip * 760, s.defA, s.rankA, 'left', s.engine.sideColors[0]);
      dropCard(0.19, 568 + whip * 760, s.defB, s.rankB, 'right', s.engine.sideColors[1]);
      // VS badge sits in the 56px gap between both cards, centered at x=540.
      const vsT = t - 0.58;
      if (vsT > 0 && whip < 1) {
        const pop = backOut16(clamp(vsT / 0.3, 0, 1));
        ctx.save();
        ctx.globalAlpha = clamp(vsT / 0.1, 0, 1) * (1 - whip);
        ctx.translate(540, 500 - whip * 500);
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

    // 1.2s -> 3.6s: "WHAT DO YOU THINK? WHO WILL WIN?" splash + oversized "?".
    const splashOut = power3In(clamp((t - 3.46) / 0.14, 0, 1));
    if (t >= 1.2 && splashOut < 1) {
      const cx = OUTRO_GEOM.cx + splashOut * 1250;
      const oy = 330;
      // WHO WILL WIN bursts onto screen with a die-cut splash (back.out(2.0)).
      const winT = clamp((t - 1.78) / 0.38, 0, 1);
      if (winT > 0) {
        const pop = backOut20(winT);
        ctx.save();
        ctx.translate(cx, 838 + oy);
        // Solid die-cut splash rays behind the text (zero blur).
        ctx.save();
        ctx.rotate(0.05 + winT * 0.12);
        ctx.scale(Math.max(0.001, pop * 1.06), Math.max(0.001, pop * 0.62));
        starburst(ctx, 0, 0, 452, 330, 18, P.GOLD, P.DEEP_INK, 7);
        starburst(ctx, 0, 0, 392, 300, 22, P.WARM_PAPER, P.DEEP_INK, 5, 0.13);
        ctx.restore();
        // Crisp die-cut spark pops around the splash.
        for (let i = 0; i < 9; i++) {
          const a = i * 2.399 + 0.4, r = 372 + (i % 3) * 34 + Math.sin(t * 6 + i) * 5;
          const sp = springPop(t - 1.86 - i * 0.05, 0.22);
          if (sp <= 0.001) continue;
          ctx.save();
          ctx.translate(Math.cos(a) * r, Math.sin(a) * r * 0.62);
          ctx.scale(sp, sp); ctx.rotate(a);
          starburst(ctx, 0, 0, 26 + (i % 3) * 7, 9, 4, i % 2 ? P.MOON_CREAM : P.BADGE_RED, P.DEEP_INK, 4);
          ctx.restore();
        }
        // Springs down from above, then settles.
        ctx.translate(0, -420 * (1 - backOut14(winT)));
        ctx.scale(Math.max(0.001, pop), Math.max(0.001, pop));
        ctx.rotate(-0.022 + 0.05 * Math.sin(winT * 17) * Math.exp(-winT * 3));
        drawText(ctx, 'WHO WILL WIN', 0, 0, { size: 114, role: 'display', fill: P.BADGE_RED, stroke: P.DEEP_INK, strokeWidth: 16, shadow: { dx: 0, dy: 7, color: P.DEEP_INK }, maxWidth: 780, minSize: 68 });
        drawText(ctx, 'WHO WILL WIN', 0, 0, { size: 114, role: 'display', fill: P.GOLD, strokeWidth: 0, shadow: null, maxWidth: 780, minSize: 68 });
        ctx.restore();
      }
      // WHAT DO YOU THINK? pops in crisply above the splash (back.out(1.6)),
      // layered in front so the die-cut paper burst never hides it.
      const thinkT = clamp((t - 1.2) / 0.32, 0, 1);
      if (thinkT > 0) {
        const pop = backOut16(thinkT);
        ctx.save();
        // Drops in sequentially above the splash with a spring settle.
        ctx.translate(cx, 712 + oy - 300 * (1 - backOut14(thinkT)));
        ctx.rotate(-0.018 - splashOut * 0.12 + 0.04 * Math.sin(thinkT * 18) * Math.exp(-thinkT * 3));
        ctx.scale(Math.max(0.001, pop), Math.max(0.001, pop));
        drawCard(ctx, -396, -46, 792, 92, 18, { fill: P.WARM_PAPER, stroke: P.DEEP_INK, strokeWidth: 6, shadowColor: P.DEEP_INK, shadowY: 8 });
        drawTape(ctx, -362, -44, 86, 24, -0.28, PALETTE.gold);
        drawTape(ctx, 362, -44, 86, 24, 0.26, PALETTE.gold);
        drawText(ctx, 'WHAT DO YOU THINK?', 0, 4, { size: 58, role: 'display', fill: P.DEEP_INK, strokeWidth: 0, shadow: null, maxWidth: 730, minSize: 38 });
        ctx.restore();
      }
      // Oversized "?" punching into place with snappy spring tilt (-8deg -> +4deg -> 0deg).
      const qT = t - 2.55;
      if (qT > 0) {
        const pop = backOut20(clamp(qT / 0.19, 0, 1));
        const tilt = -8 * Math.cos(qT * 15.5) * Math.exp(-qT * 3.4) + 4 * Math.sin(qT * 15.5) * Math.exp(-qT * 5.2);
        ctx.save();
        ctx.translate(cx, 1042 + oy);
        ctx.rotate((tilt - 2) * Math.PI / 180);
        const qScale = Math.max(0.001, pop * (1 + 0.035 * Math.sin(t * 9)));
        ctx.scale(qScale, qScale);
        starburst(ctx, 0, 0, 118, 84, 10, P.WARM_PAPER, P.DEEP_INK, 8, 0.2);
        drawText(ctx, '?', 0, 6, { size: 150, role: 'display', fill: P.GOLD, stroke: P.DEEP_INK, strokeWidth: 16, shadow: { dx: 0, dy: 8, color: P.DEEP_INK } });
        ctx.restore();
      }
    }

    // 3.6s -> 5.0s: chunky ink-cutout 3 · 2 · 1 · FIGHT! on a hard-shadowed
    // sunburst badge over the arena seam; each beat drops and thumps +3px.
    if (t >= 3.6 && whip < 1) {
      const pickT = t - 3.6;
      const beat = Math.min(3, Math.floor(pickT / 0.3));
      const numStr = beat === 0 ? '3' : beat === 1 ? '2' : beat === 2 ? '1' : 'FIGHT!';
      const sinceChange = pickT - beat * 0.3;
      const drop01 = clamp(sinceChange / 0.16, 0, 1);
      const dropY = -430 * (1 - backOut14(drop01));
      const thump = 3 * Math.exp(-sinceChange * 14) * Math.cos(sinceChange * 44);
      const sq = sinceChange < 0.3 ? Math.exp(-sinceChange * 12) * Math.sin(sinceChange * 46) : 0;
      ctx.save();
      ctx.globalAlpha = clamp(pickT / 0.06, 0, 1) * (1 - whip);
      ctx.translate(OUTRO_GEOM.cx, VIEW.H/2 + dropY + thump - whip * 1100);
      ctx.rotate(-0.03 + 0.025 * Math.sin(pickT * 11));
      ctx.scale(1 + 0.06 * sq, 1 - 0.08 * sq);
      // Hard shadow of the sunburst badge (offset +4,+5, zero blur).
      ctx.save();
      ctx.translate(4, 5);
      starburst(ctx, 0, 0, 194, 194, 16, P.DEEP_INK, P.DEEP_INK, 9, pickT * 0.35);
      ctx.restore();
      // Gold sunburst plate + cream die-cut face.
      starburst(ctx, 0, 0, 194, 194, 16, P.GOLD, P.DEEP_INK, 9, pickT * 0.35);
      starburst(ctx, 0, 0, 154, 154, 20, P.WARM_PAPER, P.DEEP_INK, 6, -pickT * 0.25 + 0.16);
      // Bolt heads on the face corners bring the papercraft hardware feel.
      for (const [bx, by] of [[-104, -70], [104, -70], [-104, 70], [104, 70]] as const) {
        ctx.beginPath(); ctx.arc(bx, by, 6.5, 0, Math.PI * 2);
        ctx.fillStyle = P.GOLD; ctx.fill(); ctx.lineWidth = 3; ctx.strokeStyle = P.DEEP_INK; ctx.stroke();
      }
      if (beat >= 3) {
        drawText(ctx, numStr, 0, 8, { size: 104, role: 'display', fill: P.BADGE_RED, stroke: P.WARM_PAPER, strokeWidth: 16, shadow: { dx: 0, dy: 8, color: P.DEEP_INK }, maxWidth: 290, minSize: 62 });
        drawText(ctx, numStr, 0, 8, { size: 104, role: 'display', fill: P.BADGE_RED, stroke: P.DEEP_INK, strokeWidth: 9, shadow: null, maxWidth: 290, minSize: 62 });
      } else {
        drawText(ctx, numStr, 0, 8, { size: 176, role: 'display', fill: P.BADGE_RED, stroke: P.WARM_PAPER, strokeWidth: 20, shadow: { dx: 0, dy: 9, color: P.DEEP_INK }, maxWidth: 300, minSize: 96 });
        drawText(ctx, numStr, 0, 6, { size: 176, role: 'display', fill: P.DEEP_INK, strokeWidth: 0, shadow: null, maxWidth: 290, minSize: 90 });
      }
      ctx.restore();
    }
  }

  private drawIntro(ctx: CanvasRenderingContext2D, s: HudState): void {
    if (s.introT < 5.0) this.drawIntroChrome(ctx, s, 0);
  }

  private drawChallengerCard(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    def: FighterDef,
    rank: number | null,
    _side: 'left' | 'right',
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
    ctx.lineWidth = CUT.line;
    ctx.strokeStyle = ink(0.85);
    ctx.stroke();
    // Challenger awning.
    ctx.save();
    roundRectPath(ctx, 10, 10, w - 20, 66, 17);
    ctx.clip();
    ctx.fillStyle = withAlpha(border, 0.22);
    ctx.fillRect(0, 0, w, 78);
    ctx.restore();
    awning(ctx,10,9,w-20,14);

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
    const W=VIEW.W,HUD_H=203;
    // Full-bleed warm wood header background (top-to-bottom warm wood).
    const wood='#A85D35';ctx.fillStyle=wood;ctx.fillRect(0,0,W,HUD_H);
    for(let i=0;i<5;i++){
      const y=22+i*36;
      ctx.fillStyle='rgba(28,16,8,0.24)';ctx.fillRect(0,y,W,2);
      ctx.fillStyle='rgba(255,220,170,0.07)';ctx.fillRect(0,y+2,W,1.5);
    }
    const lip='#773D25';ctx.fillStyle=lip;ctx.fillRect(0,HUD_H-26,W,26);
    ctx.fillStyle=P.DEEP_INK;ctx.fillRect(0,HUD_H-5,W,5);
    ctx.fillStyle=P.WARM_PAPER;ctx.fillRect(0,HUD_H-8,W,2);

    const pad=26,colW=(W-pad*2)/e.sideCount;
    for(let side=0;side<e.sideCount;side++){
      const def=e.defs[side],b=e.getPrimary(side),left=pad+side*colW,cx=left+colW/2;
      const stage=evolutionStage(b?.evolutionHits??0),buff=e.finalRushActive();
      if(side){ctx.fillStyle='rgba(28,20,12,0.55)';ctx.fillRect(left,12,3,126);}
      drawFighterBadge(ctx,left+22,34,19,colors[side],def.accent,{emblem:e.liveArchetype(side)});
      drawText(ctx,def.name,left+50,34,{size:e.sideCount>2?27:35,role:'display',align:'left',fill:P.WARM_PAPER,stroke:P.DEEP_INK,strokeWidth:6,shadow:null,maxWidth:colW-92,minSize:16});
      if(colW>=380){
        drawText(ctx,POWER_LABELS[e.liveArchetype(side)].toUpperCase(),left+colW-6,34,{size:15,role:'mono',weight:800,fill:colors[side],stroke:P.DEEP_INK,strokeWidth:4,align:'right',shadow:null,maxWidth:colW*.5-70,minSize:10});
      }
      for(let i=0;i<stage;i++){
        ctx.fillStyle=P.GOLD;ctx.beginPath();ctx.arc(left+colW-14-i*10,52,4,0,Math.PI*2);ctx.fill();
        ctx.lineWidth=1.6;ctx.strokeStyle=P.DEEP_INK;ctx.stroke();
      }
      const value=Math.round(t.pct(side))+'%';
      if(e.finalReveal&&e.finalCountStarted!==null){
        const avg=e.averageCells[side]*clamp((e.time-e.finalCountStarted-3)/1.05,0,1);
        drawText(ctx,t.counts[side]+' + '+avg.toFixed(1),cx,102,{size:40,role:'mono',weight:800,fill:P.WARM_PAPER,stroke:P.DEEP_INK,strokeWidth:7,shadow:null,maxWidth:colW-24,minSize:16});
      }else{
        drawText(ctx,value,cx,102,{size:e.sideCount>2?62:90,role:'display',fill:hudInk(colors[side]),stroke:P.DEEP_INK,strokeWidth:9,shadow:{dx:0,dy:5,color:'rgba(20,12,6,0.55)'},maxWidth:colW-(buff?74:18),minSize:30});
        if(buff){
          const bx=left+colW-42;
          drawCard(ctx,bx-24,88,52,32,8,{fill:P.NIGHT_TEAL_DEEP,stroke:P.MOON_CREAM,strokeWidth:2.5,shadowY:3});
          drawText(ctx,'2×',bx+2,104,{size:23,role:'mono',weight:800,fill:P.MOON_CREAM,strokeWidth:0,shadow:null});
        }
      }
    }
    // Territory / health bar.
    const bx=pad,y=148,bw=W-pad*2,bh=15;
    ctx.save();
    roundRectPath(ctx,bx-3,y-3,bw+6,bh+6,10);ctx.fillStyle=P.DEEP_INK;ctx.fill();
    roundRectPath(ctx,bx,y,bw,bh,7.5);ctx.clip();
    ctx.fillStyle='#14100C';ctx.fillRect(bx,y,bw,bh);
    let offset=bx;
    for(let i=0;i<e.sideCount;i++){
      const span=bw*t.frac(i);ctx.fillStyle=colors[i];ctx.fillRect(offset,y,span,bh);offset+=span;
      if(i<e.sideCount-1&&span>0){ctx.fillStyle=P.WARM_PAPER;ctx.fillRect(offset-1,y,2,bh);}
    }
    ctx.fillStyle='rgba(255,255,255,0.20)';ctx.fillRect(bx,y,bw,3);
    ctx.restore();
    // Timer / Final Count band.
    const label=e.finalCountStarted!==null?(e.countdown>0?'FINAL · '+e.countdown:'FINAL COUNT'):formatClock(e.time);
    drawText(ctx,label,W/2,185,{size:e.finalCountStarted!==null?29:33,role:'mono',weight:800,fill:P.WARM_PAPER,stroke:P.DEEP_INK,strokeWidth:6,shadow:null,maxWidth:460});
  }

  private drawSurgeStamp(ctx: CanvasRenderingContext2D, s: HudState): void {
    const e = s.engine, warning = e.surgeWarning, active = e.arenaSurge;
    if (!warning && !active) {
      if (e.sideCount===2 && e.time >= DIRECTOR.OVERTIME_SECONDS && e.time < DIRECTOR.OVERTIME_SECONDS + 2.2) {
        drawCard(ctx, 340, 227, 400, 36, 6, { fill: P.WARM_PAPER, stroke: P.DEEP_INK, strokeWidth: 3, shadowY: 3 });
        drawText(ctx, 'LOCK-IN ACTIVE', 540, 245, { size: 25, role: 'display', fill: P.DEEP_INK, strokeWidth: 0, shadow: null });
      }
      return;
    }
    const remain = warning ? warning.start - e.time : active!.end - e.time;
    // Incoming surge warning pill, seated in the HUD timer band.
    if (warning) {
      ctx.save();
      ctx.translate(540, 245);
      drawCard(ctx, -255, -19, 510, 38, 8, { fill: P.WARM_PAPER, stroke: P.DEEP_INK, strokeWidth: 3, shadowColor: P.DEEP_INK, shadowY: 3 });
      drawText(ctx, 'SURGE INCOMING', -225, -1, { size: 25, role: 'display', fill: P.DEEP_INK, strokeWidth: 0, shadow: null, align: 'left' });
      drawText(ctx, Math.max(0, remain).toFixed(1) + 's', 225, -1, { size: 24, role: 'mono', weight: 800, fill: P.ROOF_RUST, strokeWidth: 0, shadow: null, align: 'right' });
      ctx.fillStyle = P.ROOF_RUST; ctx.fillRect(-240, 11, 480 * clamp(remain / 1.5, 0, 1), 3);
      ctx.restore();
      return;
    }
    if (!active) return;
    const age = e.time - active.start;
    // Every 30-second surge: big physical overhead ink-stamp slam.
    // Tilted -5deg cardstock, double ink border, striped awning accent.
    // scale 2.5 -> 0.96 -> 1.0, y -120 -> 0 in 150ms, 1.1s hold, then the
    // compact top pill takes over for the rest of the surge.
    if (age < 1.5) {
      const p = stampPose(age);
      if (p.alpha <= 0.001) return;
      const w = 810, h = 176;
      const copy = surgeCopy(active.kind, remain);
      ctx.save();
      ctx.translate(540 + Math.sin(age * 170) * p.shake, 372 + p.y + Math.cos(age * 140) * p.shake * .6);
      ctx.rotate(p.rotation);
      ctx.scale(p.scale, p.scale);
      ctx.globalAlpha = clamp(p.alpha, 0, 1);
      // Hard ink offset shadow + cardstock body.
      drawCard(ctx, -w / 2, -h / 2, w, h, 16, { fill: P.WARM_PAPER, stroke: P.DEEP_INK, strokeWidth: 9, shadowColor: P.DEEP_INK, shadowY: 10 });
      // Thick double ink frame.
      roundRectPath(ctx, -w / 2 + 10, -h / 2 + 10, w - 20, h - 20, 11);
      ctx.lineWidth = CUT.line; ctx.strokeStyle = P.DEEP_INK; ctx.stroke();
      roundRectPath(ctx, -w / 2 + 24, -h / 2 + 24, w - 48, h - 48, 7);
      ctx.lineWidth = 3; ctx.strokeStyle = P.DEEP_INK; ctx.stroke();
      // Striped awning accent along the top edge of the card.
      ctx.save();
      roundRectPath(ctx, -w / 2 + 28, -h / 2 + 27, w - 56, 15, 4); ctx.clip();
      awning(ctx, -w / 2 + 28, -h / 2 + 27, w - 56, 15);
      ctx.restore();
      // Corner ink rivets.
      for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
        ctx.beginPath(); ctx.arc(sx * (w / 2 - 36), sy * (h / 2 - 36), 4.5, 0, Math.PI * 2);
        ctx.fillStyle = P.ROOF_RUST; ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = P.DEEP_INK; ctx.stroke();
      }
      drawText(ctx, copy.title, 0, 2, { size: 58, role: 'display', fill: P.DEEP_INK, strokeWidth: 0, shadow: null, maxWidth: w - 150, minSize: 34 });
      drawText(ctx, copy.sub.replace("BOTH FIGHTERS",e.sideCount>2?"ALL FIGHTERS":"BOTH FIGHTERS"), 0, 48, { size: 22, role: 'mono', weight: 800, fill: P.ROOF_RUST, strokeWidth: 0, shadow: null, maxWidth: w - 150, minSize: 14 });
      ctx.fillStyle = P.DEEP_INK; ctx.fillRect(-w / 2 + 62, 64, w - 124, 8);
      ctx.fillStyle = P.BURNT_ORANGE; ctx.fillRect(-w / 2 + 64, 66, (w - 128) * clamp(remain / 5, 0, 1), 4);
      // Corner dust bursts on impact: opaque cream paper puffs, ink outlined.
      const imp = p.impact;
      if (imp > 0 && imp < 1) {
        const spread = 26 + imp * 54, rad = 11 * (1 - imp) + 3;
        for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
          for (let j = 0; j < 3; j++) {
            const dx = sx * (w / 2 + spread * (.55 + j * .35)), dy = sy * (h / 2 + spread * (.35 + j * .25));
            const r = rad * (1 - j * .22);
            ctx.beginPath();
            ctx.moveTo(dx - r, dy); ctx.lineTo(dx - r * .3, dy - r); ctx.lineTo(dx + r * .7, dy - r * .5);
            ctx.lineTo(dx + r, dy + r * .4); ctx.lineTo(dx, dy + r); ctx.closePath();
            ctx.fillStyle = j % 2 ? P.WARM_PAPER : P.MOON_CREAM; ctx.fill();
            ctx.lineWidth = 3; ctx.strokeStyle = P.DEEP_INK; ctx.stroke();
          }
        }
      }
      ctx.restore();
      return;
    }
    // Compact top countdown pill for the rest of the surge.
    const short = surgeCopy(active.kind, remain).short;
    const pop = backOut16(clamp((age - 1.28) / .18, 0, 1));
    if (pop <= 0) return;
    ctx.save();
    ctx.translate(540, 252 - (1 - pop) * 30);
    ctx.scale(pop, pop);
    ctx.globalAlpha = clamp(pop, 0, 1);
    const w = 430, h = 56;
    drawCard(ctx, -w / 2, -h / 2, w, h, 12, { fill: P.WARM_PAPER, stroke: P.DEEP_INK, strokeWidth: 5, shadowColor: P.DEEP_INK, shadowY: 5 });
    ctx.save();
    roundRectPath(ctx, -w / 2 + 8, -h / 2 + 8, w - 16, h - 16, 7); ctx.clip();
    awning(ctx, -w / 2 + 8, h / 2 - 20, w - 16, 7);
    ctx.restore();
    drawText(ctx, `${short} · ${Math.max(0, remain).toFixed(1)}s`, 0, -7, { size: 27, role: 'display', fill: P.DEEP_INK, strokeWidth: 0, shadow: null, maxWidth: w - 44, minSize: 16 });
    ctx.fillStyle = P.DEEP_INK; ctx.fillRect(-w / 2 + 26, 17, w - 52, 5);
    ctx.fillStyle = P.BURNT_ORANGE; ctx.fillRect(-w / 2 + 28, 18, (w - 56) * clamp(remain / 5, 0, 1), 3);
    ctx.restore();
  }

  private drawKo(ctx: CanvasRenderingContext2D, s: HudState): void {
    const o = s.outro;
    if (!o) return;
    // No full-screen flash wash: the OpenVFX splash plays clean on the board.
    if (s.koT < 0.65) return;
    if (!s.koFinale) {
      const pop=backOut16(clamp((s.koT-.65)/.28,0,1));
      if(pop<=0)return;
      ctx.save();
      ctx.translate(OUTRO_GEOM.cx,806);
      ctx.rotate(-.035*pop);
      ctx.scale(pop,pop);
      drawCard(ctx,-435,-166,870,332,24,{fill:P.WARM_PAPER,stroke:P.DEEP_INK,strokeWidth:3});
      drawFighterBadge(ctx,-280,12,80,o.winnerDef.color,o.winnerDef.accent,{emblem:o.winnerDef.archetype});
      drawText(ctx,'FINAL COUNT WINNER',115,-78,{size:44,role:'display',fill:P.ROOF_RUST,strokeWidth:0,shadow:null,maxWidth:530});
      drawText(ctx,o.winnerDef.name,115,10,{size:90,role:'display',fill:P.DEEP_INK,strokeWidth:0,shadow:null,maxWidth:530});
      drawText(ctx,o.winnerDef.title.toUpperCase(),115,99,{size:26,role:'mono',fill:P.DEEP_INK,strokeWidth:0,shadow:null,maxWidth:520});
      ctx.restore();
      return;
    }
    if (s.koT < 1.6) return;
    const t = s.koT - 1.6;
    const color = o.winnerDef.color;
    const reason = s.engine.winnerSide !== null && s.engine.territory.counts[s.engine.winnerSide] === s.engine.territory.total ? '100% TERRITORY CONQUERED' : '0 TILES LEFT · KNOCKOUT';
    ctx.save();
    // 1.6s -> 3.8s: bold taped VICTORY banner holds proudly over the vibrant board.
    const pop = Math.max(0.001, backOut20(clamp(t / 0.42, 0, 1)));
    const hold = 1 + 0.012 * Math.sin(t * 4.2);
    ctx.save();
    ctx.translate(OUTRO_GEOM.cx, 806 + (1 - clamp(pop, 0, 1.4)) * 40);
    ctx.scale(pop * hold, pop * hold);
    ctx.rotate(-0.012);
    drawCard(ctx, -450, -200, 900, 400, 30, { fill: P.WARM_PAPER, stroke: P.DEEP_INK, strokeWidth: 6, shadowColor: P.DEEP_INK, shadowY: 12 });
    drawTape(ctx, -400, -194, 104, 28, -0.25, P.MOON_CREAM); drawTape(ctx, 400, -194, 104, 28, 0.25, P.MOON_CREAM);
    ctx.fillStyle = P.GOLD; ctx.fillRect(-418, -170, 836, 8);
    // Crown centered above the banner.
    ctx.save();
    ctx.translate(0, -150);
    ctx.beginPath();
    ctx.moveTo(-54, 18); ctx.lineTo(-62, -18); ctx.lineTo(-30, 2); ctx.lineTo(0, -28); ctx.lineTo(30, 2); ctx.lineTo(62, -18); ctx.lineTo(54, 18); ctx.closePath();
    ctx.fillStyle = P.GOLD; ctx.fill(); ctx.lineWidth = 5; ctx.lineJoin = 'round'; ctx.strokeStyle = P.DEEP_INK; ctx.stroke();
    for (const [x, y] of [[-46, -10], [0, -18], [46, -10]]) { ctx.beginPath(); ctx.arc(x, y, 5, 0, Math.PI * 2); ctx.fillStyle = P.BADGE_RED; ctx.fill(); ctx.lineWidth = 2.5; ctx.strokeStyle = P.DEEP_INK; ctx.stroke(); }
    ctx.restore();
    drawText(ctx, reason, 0, -108, { size: 27, role: 'mono', weight: 800, fill: P.DEEP_INK, strokeWidth: 0, shadow: null, maxWidth: 830 });
    drawFighterBadge(ctx,-290,40,80,color,o.winnerDef.accent,{emblem:o.winnerDef.archetype});
    drawText(ctx,'VICTORY',110,-30,{size:76,role:'display',fill:P.ROOF_RUST,strokeWidth:0,shadow:null,maxWidth:540});
    drawText(ctx,o.winnerDef.name,110,61,{size:76,role:'display',fill:P.DEEP_INK,strokeWidth:0,shadow:null,maxWidth:540});
    drawText(ctx,o.winnerDef.title.toUpperCase(),110,137,{size:24,role:'mono',fill:P.DEEP_INK,strokeWidth:0,shadow:null,maxWidth:530});
    ctx.restore();

    // Subtle celebratory CC0-style spark pops around the banner.
    for (let i = 0; i < 8; i++) {
      const sp = springPop(t - 0.12 - i * 0.09, 0.24);
      if (sp <= 0.001) continue;
      const a = i * 0.785 + 0.3;
      const rx = 470 + Math.sin(t * 2.2 + i) * 10, ry = 205 + Math.cos(t * 2 + i) * 8;
      ctx.save();
      ctx.translate(OUTRO_GEOM.cx + Math.cos(a) * rx, 806 + Math.sin(a) * ry);
      ctx.scale(sp, sp); ctx.rotate(a + t);
      starburst(ctx, 0, 0, 20 + (i % 3) * 6, 7, 4, i % 2 ? P.GOLD : P.MOON_CREAM, P.DEEP_INK, 3.5);
      ctx.restore();
    }

    // Streak line.
    const streak = o.summary.streakAfter;
    const streakPop = springPop(t - 0.34, 0.26);
    if (streak >= 2 && streakPop > 0.001) {
      ctx.save();
      ctx.translate(OUTRO_GEOM.cx, 1058);
      ctx.scale(streakPop, streakPop);
      const label = `${streak} WIN STREAK`;
      const w = 300;
      drawCard(ctx, -w / 2, -26, w, 52, 26, { fill: P.NIGHT_TEAL_DEEP, stroke: PALETTE.gold, strokeWidth: 4, shadowColor: P.DEEP_INK, shadowY: 6 });
      flameGlyph(ctx, -w / 2 + 40, 0, 15);
      drawText(ctx, label, 16, 1, { size: 28, role: 'mono', weight: 800, fill: P.GOLD, strokeWidth: 0, shadow: null });
      ctx.restore();
    } else if (streak < 2 && streakPop > 0.001) {
      ctx.save();
      ctx.translate(OUTRO_GEOM.cx, 1058);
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

    const bannerY=lay.nextY+G.nextH+184;
    ctx.save();
    ctx.translate(0,Math.max(0,(VIEW.H-bannerY-G.bannerH)*.38));


    // 1. Header: striped-awning marquee over a hard-shadowed tabletop plate.
    ctx.save();
    const headSlide = backOut14(clamp(t / 0.4, 0, 1));
    ctx.translate(G.cx, lerp(-230, G.titleY, headSlide));
    ctx.save(); ctx.translate(4, 8);
    drawCard(ctx, -366, -116, 732, 50, 12, { fill: P.DEEP_INK, stroke: P.DEEP_INK, strokeWidth: 6, shadowY: 0 });
    ctx.restore();
    drawCard(ctx, -366, -116, 732, 50, 12, { fill: P.NIGHT_TEAL_DEEP, stroke: P.DEEP_INK, strokeWidth: 6, shadowY: 0 });
    ctx.save();
    roundRectPath(ctx, -363, -113, 726, 44, 9); ctx.clip();
    awning(ctx, -366, -116, 732, 38);
    ctx.restore();
    // Scalloped awning lip.
    for (let i = 0; i < 12; i++) {
      const sx = -360 + i * 60;
      ctx.beginPath(); ctx.arc(sx + 30, -78, 27, 0, Math.PI); ctx.closePath();
      ctx.fillStyle = i % 2 ? P.WARM_PAPER : P.BURNT_ORANGE; ctx.fill();
      ctx.lineWidth = 4; ctx.strokeStyle = P.DEEP_INK; ctx.stroke();
    }
    const title='LEADERBOARD';
    ctx.font=fontString(80,'display');
    let pen=-ctx.measureText(title).width/2;
    for(let i=0;i<title.length;i++){
      const width=ctx.measureText(title[i]).width;
      const progress=clamp((t-.06-i*.023)/.29,0,1);
      if(progress>0){
        ctx.save();
        ctx.translate(pen+width/2,-190*(1-backOut16(progress)));
        ctx.rotate((1-progress)*(i%2?.12:-.12));
        drawText(ctx,title[i],0,0,{size:80,role:'display',fill:P.GOLD,stroke:PALETTE.ink,strokeWidth:10,shadow:{dx:4,dy:5,color:PALETTE.ink}});
        ctx.restore();
      }
      pen+=width;
    }
    ctx.restore();
    const subA = clamp((t - 0.12) / 0.25, 0, 1);
    if (subA > 0) {
      ctx.save();
      ctx.globalAlpha = subA;
      const sub = 'TOTAL WINS  ·  SEASON 1';
      drawText(ctx, sub, G.cx, G.subY, { size: 21, role: 'mono', weight: 800, fill: withAlpha(PALETTE.paper, 0.82), strokeWidth: 0, shadow: null, letterSpacing: '1px', maxWidth: 840, minSize: 15 });
      ctx.restore();
    }

    // 2. Top-5 panel: drops sharply from the top (-60% -> 0, back.out(1.4)).
    const panelOff = -(0.60 * VIEW.H) * (1 - backOut14(clamp(t / DIRECTOR.LEADERBOARD_ENTER_SECONDS, 0, 1)));
    ctx.save();
    ctx.translate(0, panelOff);
    // Wood tabletop backplate + gold inner trim around the top-5 board.
    drawCard(ctx, G.x - 12, G.panelY - 10, G.w + 24, G.panelH + 20, 30, { fill: P.ROOF_RUST, stroke: P.DEEP_INK, strokeWidth: 7, shadowColor: P.DEEP_INK, shadowY: 12 });
    for (const [bx, by] of [[G.x + 2, G.panelY + 3], [G.x + G.w - 2, G.panelY + 3], [G.x + 2, G.panelY + G.panelH - 3], [G.x + G.w - 2, G.panelY + G.panelH - 3]] as const) {
      ctx.beginPath(); ctx.arc(bx, by, 5.5, 0, Math.PI * 2); ctx.fillStyle = P.GOLD; ctx.fill(); ctx.lineWidth = 2.5; ctx.strokeStyle = P.DEEP_INK; ctx.stroke();
    }
    drawCard(ctx, G.x, G.panelY, G.w, G.panelH, 26, { fill: P.NIGHT_TEAL_DEEP, stroke: P.GOLD, strokeWidth: 5, shadowColor: P.DEEP_INK, shadowY: 0 });
    ctx.save();
    roundRectPath(ctx, G.x + 4, G.panelY + 4, G.w - 8, G.panelH - 8, 23);
    ctx.clip();

    const top5 = o.rowsAfter.slice(0, 5);
    const reorder = climbEase(clamp((t - 0.42) / 0.58, 0, 1));
    const rowStep = G.rowH + G.rowGap;
    for (let i = 0; i < top5.length; i++) {
      const row = top5[i];
      const beforeIdx = o.rowsBefore.findIndex((r) => r.id === row.id);
      const beforeSlot = beforeIdx >= 0 && beforeIdx < top5.length ? beforeIdx : i;
      const slot = lerp(beforeSlot, i, reorder);
      // Rows fall into their slots one after another inside the sliding board.
      const rowIn = clamp((t - i * 0.05) / 0.3, 0, 1);
      const rowY = G.panelY + G.pad + slot * rowStep - (1 - backOut14(rowIn)) * 54;
      const appear = clamp((t - i * 0.05) / 0.14, 0, 1);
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
    const stripAppear = clamp((t - 0.5) / 0.35, 0, 1);
    if (stripAppear > 0) {
      const off = (1 - backOut14(clamp((t - 0.5) / 0.4, 0, 1))) * 180;
      ctx.save();
      ctx.globalAlpha = stripAppear;
      ctx.translate(0, off);
      const sy = lay.stripY;
      drawCard(ctx, G.x - 8, sy - 6, G.w + 16, G.stripH + 12, 26, { fill: P.ROOF_RUST, stroke: P.DEEP_INK, strokeWidth: 6, shadowColor: P.DEEP_INK, shadowY: 9 });
      drawCard(ctx, G.x, sy, G.w, G.stripH, 24, { fill: P.NIGHT_TEAL_DEEP, stroke: PALETTE.gold, strokeWidth: 4, shadowColor: P.DEEP_INK, shadowY: 0 });
      // Striped awning kicker over the rosters strip.
      ctx.save();
      roundRectPath(ctx, G.x + 4, sy + 4, G.w - 8, 15, 5); ctx.clip();
      awning(ctx, G.x, sy, G.w, 14);
      ctx.restore();
      drawText(ctx, 'STILL IN THE ARENA', G.x + 24, sy + 46, { size: 28, role: 'display', fill: PALETTE.gold, stroke: PALETTE.ink, strokeWidth: 6, shadow: { dx: 0, dy: 2, color: PALETTE.ink }, align: 'left' });
      // Count only fighters who have not yet played this season (5 played -> 7 left).
      const remainingIds = o.summary.remaining;
      const cnt = `${remainingIds.length} REMAINING`;
      drawText(ctx, cnt, G.x + G.w - 24, sy + 47, { size: 21, role: 'mono', weight: 800, fill: PALETTE.paper, align: 'right', strokeWidth: 0, shadow: null });
      // Cream token medallions for every unplayed fighter.
      const ids = remainingIds.slice(0, 12);
      const slotW = Math.min(66, (G.w - 48) / Math.max(1, ids.length));
      const totalW = ids.length * slotW;
      const startX = G.cx - totalW / 2 + slotW / 2;
      for (let i = 0; i < ids.length; i++) {
        const def = getFighter(ids[i]);
        if (!def) continue;
        const popT = t - 0.72 - i * 0.03;
        const pop = 1 + .14*Math.sin(Math.PI*clamp(popT/.22,0,1));
        if (pop <= 0.001) continue;
        const cx = startX + i * slotW;
        const cy = sy + 88 + Math.sin(t * 3.4 + i * 0.75) * 2.6;
        ctx.save();
        ctx.translate(cx, cy);
        ctx.scale(pop, pop);
        ctx.beginPath(); ctx.arc(0, 0, 27, 0, Math.PI * 2);
        ctx.fillStyle = P.WARM_PAPER; ctx.fill(); ctx.lineWidth = 3.5; ctx.strokeStyle = P.DEEP_INK; ctx.stroke();
        drawFighterBadge(ctx,0,0,20,def.color,def.accent,{emblem:def.archetype});
        drawText(ctx, def.name.slice(0, 3).toUpperCase(), 0, 43, { size: 13, role: 'mono', weight: 800, fill: withAlpha(PALETTE.paper, 0.86), strokeWidth: 0, shadow: null });
        ctx.restore();
      }
      ctx.restore();
    }

    // 4. NEXT FIGHT pill.
    const nextAppear = clamp((t - 0.68) / 0.32, 0, 1);
    if (nextAppear > 0) {
      const off = (1 - backOut14(clamp((t - 0.68) / 0.38, 0, 1))) * 140;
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
    if (baitLocal > 0) this.drawCommentBait(ctx, o, baitLocal,bannerY);

    ctx.restore();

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
      ctx.save();
      roundRectPath(ctx, x, plateY, w, plateH, 18);
      ctx.clip();
      ctx.fillStyle = paintAlpha(P.GOLD, 0.22);
      ctx.fillRect(x, plateY, w, plateH);
      // Moving gold highlight sweep across the row as it climbs into its new rank.
      const sweep = clamp((t - 0.42) / 0.62, 0, 1);
      if (sweep > 0 && sweep < 1) {
        const sx = x - 170 + (w + 340) * sweep;
        ctx.fillStyle = paintAlpha(P.WARM_PAPER, 0.6);
        ctx.beginPath();
        ctx.moveTo(sx, plateY); ctx.lineTo(sx + 110, plateY); ctx.lineTo(sx + 60, plateY + plateH); ctx.lineTo(sx - 50, plateY + plateH);
        ctx.closePath(); ctx.fill();
      }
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
    if (row.streak >= 2 && !isWinner) {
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
    // "+1 WIN" rubber-stamp slam across the winner's row (1.6x -> 1.0x in ~0.14s).
    if (isWinner && t >= 0.92) {
      const local = t - 0.92;
      const slam = clamp(local / 0.14, 0, 1);
      const scl = 1.6 - 0.6 * slam + 0.03 * Math.exp(-local * 16) * Math.sin(local * 52);
      const label = delta > 0 ? `+${delta} WIN` : '+1 WIN';
      ctx.save();
      ctx.translate(x + w - 292, plateY + 46);
      ctx.scale(scl, scl);
      ctx.rotate(-0.11 + 0.025 * Math.exp(-local * 14) * Math.cos(local * 46));
      ctx.globalAlpha *= clamp(local / 0.05, 0, 1);
      // Hard ink shadow + cream stamp body + double border + distressed inner rule.
      ctx.save(); ctx.translate(4, 5);
      roundRectPath(ctx, -112, -25, 224, 50, 10); ctx.fillStyle = P.DEEP_INK; ctx.fill();
      ctx.restore();
      roundRectPath(ctx, -112, -25, 224, 50, 10);
      ctx.fillStyle = P.GOLD; ctx.fill();
      ctx.lineWidth = 5; ctx.strokeStyle = P.DEEP_INK; ctx.stroke();
      roundRectPath(ctx, -103, -17, 206, 34, 6);
      ctx.lineWidth = 2.5; ctx.strokeStyle = P.DEEP_INK; ctx.stroke();
      // Corner registration ticks.
      for (const [tx2, ty2] of [[-97, -11], [97, -11], [-97, 11], [97, 11]] as const) {
        ctx.beginPath(); ctx.arc(tx2, ty2, 2.6, 0, Math.PI * 2); ctx.fillStyle = P.DEEP_INK; ctx.fill();
      }
      drawText(ctx, label, 0, 1, { size: 27, role: 'display', fill: P.DEEP_INK, strokeWidth: 0, shadow: null, letterSpacing: '1px', maxWidth: 188, minSize: 18 });
      ctx.restore();
      // Impact flash ticks on the slam frame.
      if (local < 0.16) {
        const u = local / 0.16;
        ctx.save(); ctx.globalAlpha *= (1 - u); ctx.strokeStyle = P.GOLD; ctx.lineWidth = 4; ctx.lineCap = 'round';
        for (let i = 0; i < 6; i++) {
          const a = i * 1.047 + 0.3, r0 = 120 + u * 34, r1 = r0 + 20 * (1 - u);
          ctx.beginPath(); ctx.moveTo(x + w - 292 + Math.cos(a) * r0, plateY + 46 + Math.sin(a) * r0 * 0.6);
          ctx.lineTo(x + w - 292 + Math.cos(a) * r1, plateY + 46 + Math.sin(a) * r1 * 0.6); ctx.stroke();
        }
        ctx.restore();
      }
    }
    ctx.restore();
    void reorder;
  }

  private drawCommentBait(ctx: CanvasRenderingContext2D, o: OutroData, local: number,bannerY:number): void {
    const G = OUTRO_GEOM;
    const drop = clamp(local / 0.34, 0, 1);
    const yOff = (1 - backOut14(drop)) * -VIEW.H;
    const cy = bannerY + yOff;
    const rot = -0.022 + (1 - drop) * -0.06;

    ctx.save();
    ctx.translate(G.cx, cy + G.bannerH / 2);
    ctx.rotate(rot);
    ctx.translate(-G.cx, -(cy + G.bannerH / 2));

    // Comment slips fan out with a 0.25s stagger after the banner pops up.
    for(const n of [-1,0,1]){
      const slipP=springPop(local-0.25*(n+2),0.26);
      if(slipP<=0.001)continue;
      ctx.save();ctx.translate(G.cx+n*235,cy+26);ctx.rotate(n*.19);ctx.scale(slipP,slipP);
      drawCard(ctx,-158,-129,316,160,12,{fill:P.WARM_PAPER,stroke:P.DEEP_INK,strokeWidth:5});
      ctx.fillStyle=[P.BADGE_RED,P.BOW,P.HAMMER][n+1];ctx.fillRect(-132,-100,26,26);
      ctx.fillStyle=P.POISON;ctx.fillRect(-92,-94,193,8);ctx.fillRect(-132,-53,240,6);
      ctx.restore();
    }
    // Cut-out paper banner on a wood tabletop mat with a hard ink drop shadow.
    drawCard(ctx, G.x - 12, cy - 8, G.w + 24, G.bannerH + 18, 30, { fill: P.ROOF_RUST, stroke: P.DEEP_INK, strokeWidth: 7, shadowColor: P.DEEP_INK, shadowY: 14 });
    drawCard(ctx, G.x, cy, G.w, G.bannerH, 26, { fill: PALETTE.paper, stroke: PALETTE.ink, strokeWidth: 7, shadowColor: P.DEEP_INK, shadowY: 0 });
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

    // Headline letters cascade down one after another (staggered spring drop).
    const fallLine = (text: string, cx: number, y: number, size: number, startAt: number, style: Parameters<typeof drawText>[4]) => {
      ctx.save(); ctx.font = fontString(size, 'display', style.weight); const total = ctx.measureText(text).width; ctx.restore();
      const scale = Math.min(1, (G.w - 92) / Math.max(1, total));
      const sz = size * scale;
      ctx.save(); ctx.font = fontString(sz, 'display', style.weight);
      const widths = Array.from(text).map((ch) => ctx.measureText(ch).width); ctx.restore();
      const sum = widths.reduce((a, b) => a + b, 0);
      let x = cx - sum / 2;
      for (let i = 0; i < text.length; i++) {
        const ch = text[i], cw = widths[i];
        if (ch !== ' ') {
          const p = clamp((startAt - i * 0.011) / 0.24, 0, 1);
          if (p > 0) {
            const e = backOut16(p);
            ctx.save(); ctx.globalAlpha = clamp(p * 4, 0, 1);
            ctx.translate(x + cw / 2, y - (1 - e) * 64);
            ctx.rotate((1 - p) * (i % 2 ? 0.4 : -0.4));
            drawText(ctx, ch, 0, 0, { ...style, size: sz });
            ctx.restore();
          }
        }
        x += cw;
      }
    };
    const baitT = local - 0.06;
    fallLine('WANT YOUR FIGHTER NEXT?', G.cx, cy + 78, 56, baitT, { size: 56, role: 'display', fill: PALETTE.ink, strokeWidth: 0, shadow: null });
    fallLine('COMMENT: NAME + 1 POWER', G.cx, cy + 162, 50, baitT - 0.2, { size: 50, role: 'display', fill: P.BADGE_RED, stroke: PALETTE.ink, strokeWidth: 6, shadow: null });
    const tag='TOP COMMENT FIGHTS NEXT';
    const tw=measureText(ctx,tag,{size:20,role:'mono',weight:800})+44;
    drawCard(ctx,G.cx-tw/2,cy+194,tw,34,17,{fill:PALETTE.gold,stroke:PALETTE.ink,strokeWidth:3.5,shadowY:0});
    fallLine(tag,G.cx,cy+212,20,baitT-.38,{size:20,role:'display',weight:800,fill:PALETTE.ink,strokeWidth:0,shadow:null});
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
