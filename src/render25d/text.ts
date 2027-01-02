import {CUT,castShadow} from '../theme/cutoutStyle';
import { P } from '../theme/palette';
import { FONT } from '../config/typography';

export type FontRole = keyof typeof FONT;

export interface TextStyle {
  size: number;
  role?: FontRole;
  /** CSS font weight; defaults per role. */
  weight?: number;
  fill?: string;
  stroke?: string;
  strokeWidth?: number;
  shadow?: { dx: number; dy: number; color: string } | null;
  align?: CanvasTextAlign;
  baseline?: CanvasTextBaseline;
  maxWidth?: number;
  minSize?: number;
  letterSpacing?: string;
  alpha?: number;
  rotation?: number;
}

export interface ResolvedTextStyle extends Required<Omit<TextStyle, 'shadow' | 'maxWidth' | 'minSize'>> {
  shadow: { dx: number; dy: number; color: string } | null;
  size: number;
}

const DEFAULT_WEIGHT: Record<FontRole, number> = { display: 400, ui: 700, mono: 800 };

export function fontString(size: number, role: FontRole = 'display', weight?: number): string {
  const w = weight ?? DEFAULT_WEIGHT[role];
  return `${w} ${Math.max(4, Math.round(size * 10) / 10)}px ${FONT[role]}`;
}

function resolve(style: TextStyle): ResolvedTextStyle {
  return {
    size: style.size,
    role: style.role ?? 'display',
    weight: style.weight ?? DEFAULT_WEIGHT[style.role ?? 'display'],
    fill: style.fill ?? P.WARM_PAPER,
    stroke: style.stroke ?? P.DEEP_INK,
    strokeWidth: style.strokeWidth ?? 0,
    shadow: style.shadow === undefined ? { dx: 0, dy: 5, color: P.DEEP_INK } : style.shadow,
    align: style.align ?? 'center',
    baseline: style.baseline ?? 'middle',
    letterSpacing: style.letterSpacing ?? '0px',
    alpha: style.alpha ?? 1,
    rotation: style.rotation ?? 0,
  };
}

export function measureText(ctx: CanvasRenderingContext2D, text: string, style: TextStyle): number {
  const s = resolve(style);
  ctx.save();
  ctx.font = fontString(s.size, s.role, s.weight);
  if ('letterSpacing' in ctx) ctx.letterSpacing = s.letterSpacing;
  const w = ctx.measureText(text).width;
  ctx.restore();
  return w;
}

/** Fit a single line to maxWidth by shrinking the font size (never below minSize). */
export function fitSize(ctx: CanvasRenderingContext2D, text: string, style: TextStyle, maxWidth: number, startSize: number): number {
  const s = resolve(style);
  ctx.save();
  if ('letterSpacing' in ctx) ctx.letterSpacing = s.letterSpacing;
  let size = startSize;
  for (let i = 0; i < 12; i++) {
    ctx.font = fontString(size, s.role, s.weight);
    if (ctx.measureText(text).width <= maxWidth || size <= (style.minSize ?? 18)) break;
    size *= Math.min(0.97, maxWidth / ctx.measureText(text).width);
  }
  ctx.restore();
  return size;
}

/**
 * Draw outlined + hard-shadowed kinetic text.
 * Returns the rendered font size (useful when maxWidth shrinks it).
 */
export function drawText(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, style: TextStyle): number {
  const s = resolve(style);
  let size = s.size;
  ctx.save();
  if ('letterSpacing' in ctx) ctx.letterSpacing = s.letterSpacing;
  ctx.font = fontString(size, s.role, s.weight);
  if (style.maxWidth && style.maxWidth > 0) {
    const w = ctx.measureText(text).width;
    if (w > style.maxWidth) {
      size = Math.max(style.minSize ?? 18, size * (style.maxWidth / w));
      ctx.font = fontString(size, s.role, s.weight);
    }
  }
  ctx.textAlign = s.align;
  ctx.textBaseline = s.baseline;
  ctx.lineJoin = 'round';
  ctx.miterLimit = 2;
  ctx.globalAlpha = s.alpha;
  ctx.translate(x, y);
  if (s.rotation) ctx.rotate(s.rotation);

  const paint = (fill: string, stroke: string, dx: number, dy: number) => {
    if (s.strokeWidth > 0) {
      ctx.lineWidth = s.strokeWidth;
      ctx.strokeStyle = stroke;
      ctx.strokeText(text, dx, dy);
    }
    ctx.fillStyle = fill;
    ctx.fillText(text, dx, dy);
  };

  if (s.shadow) {
    paint(s.shadow.color, s.shadow.color, s.shadow.dx, s.shadow.dy);
  }
  paint(s.fill, s.stroke, 0, 0);
  ctx.restore();
  return size;
}

/** Word-wrap a single paragraph into lines that fit maxWidth at the given style. */
export function wrapLines(ctx: CanvasRenderingContext2D, text: string, style: TextStyle, maxWidth: number): string[] {
  const s = resolve(style);
  ctx.save();
  ctx.font = fontString(s.size, s.role, s.weight);
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    const next = current ? `${current} ${word}` : word;
    if (ctx.measureText(next).width <= maxWidth || !current) current = next;
    else {
      lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  ctx.restore();
  return lines;
}

export function roundRectPath(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  const rad = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

/** Fill + stroke a rounded panel with a hard offset shadow (cut-out diorama card look). */
export function drawCard(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  opts: { fill: string; stroke?: string; strokeWidth?: number; shadowColor?: string; air?:number; shadowX?: number; shadowY?: number; alpha?: number },
): void {
  const sw = CUT.line;
  ctx.save();
  ctx.globalAlpha *= opts.alpha ?? 1;
  if (opts.shadowY !== 0) {
    const m=ctx.getTransform();ctx.save();
    const a=Math.atan2(m.b,m.a);
    castShadow(ctx,a);
    if(opts.air){
      ctx.translate(opts.air*(10*Math.cos(a)+13*Math.sin(a)),opts.air*(13*Math.cos(a)-10*Math.sin(a)));
    }
    roundRectPath(ctx, x, y, w, h, r);
    ctx.lineWidth=sw;ctx.stroke();ctx.restore();ctx.fillStyle=CUT.ink;
    ctx.fill();
  }
  roundRectPath(ctx, x, y, w, h, r);
  ctx.fillStyle = opts.fill;
  ctx.fill();
  if(opts.fill===P.WARM_PAPER&&w>=400&&h>=70){
    ctx.save();ctx.clip();const band=Math.min(22,h*.13);
    ctx.fillStyle=P.DEEP_INK;ctx.fillRect(x,y,w,band+3);
    for(let i=0;i<w;i+=40){ctx.fillStyle=i%80?"#FFF":P.BURNT_ORANGE;ctx.fillRect(x+i,y,40,band);}
    ctx.restore();
  }
  if (sw > 0) {
    ctx.lineWidth = sw;
    ctx.strokeStyle = CUT.ink;
    ctx.lineJoin = 'round';
    ctx.stroke();
  }
  ctx.restore();
}

export function clampText(text: string, max: number): string {
  return text.length <= max ? text : `${text.slice(0, Math.max(0, max - 1))}…`;
}

export function formatClock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds+1e-7));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
}
