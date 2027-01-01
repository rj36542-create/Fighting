import { P, alpha as paintAlpha } from '../theme/palette';
import { VIEW } from '../config/layout';
import { PALETTE } from '../theme/palette';
import { Rng } from '../physics/rng';
import { drawText, roundRectPath } from './text';

export interface FallingCard {
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  vr: number;
  w: number;
  h: number;
  fill: string;
  accent: string;
  handle: string;
  text: string;
  delay: number;
  life: number;
  maxLife: number;
  phase: number;
  bounced: boolean;
}

export interface FallingWord {
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  vr: number;
  text: string;
  size: number;
  color: string;
  stroke: string;
  strokeWidth: number;
  delay: number;
  life: number;
  maxLife: number;
  phase: number;
  bounced: boolean;
}

const CARD_GRAVITY = 1450;
const WORD_GRAVITY = 2600;

/**
 * Rigid-body falling pieces used by the outro: fan comment cards tumble in
 * and settle, and the comment-bait headline breaks into tumbling words that
 * stack on the table with satisfying thuds.
 */
export class PhysicsCards {
  cards: FallingCard[] = [];
  words: FallingWord[] = [];
  private rng: Rng;
  /** Y of the tabletop floor the pieces settle on. */
  floorY = VIEW.H - 150;

  constructor(seed: number) {
    this.rng = new Rng((seed ^ 0xc0ffee) >>> 0);
  }

  reset(): void {
    this.cards.length = 0;
    this.words.length = 0;
  }

  spawnCard(opts: {
    x: number;
    y: number;
    vx?: number;
    vy?: number;
    vr?: number;
    angle?: number;
    fill?: string;
    accent?: string;
    handle: string;
    text: string;
    delay?: number;
    w?: number;
    h?: number;
  }): FallingCard {
    const card: FallingCard = {
      x: opts.x,
      y: opts.y,
      vx: opts.vx ?? this.rng.range(-160, 160),
      vy: opts.vy ?? this.rng.range(-220, 120),
      angle: opts.angle ?? this.rng.range(-0.35, 0.35),
      vr: opts.vr ?? this.rng.range(-2.4, 2.4),
      w: opts.w ?? 352,
      h: opts.h ?? 96,
      fill: opts.fill ?? PALETTE.paper,
      accent: opts.accent ?? PALETTE.gold,
      handle: opts.handle,
      text: opts.text,
      delay: opts.delay ?? 0,
      life: 6,
      maxLife: 6,
      phase: this.rng.range(0, Math.PI * 2),
      bounced: false,
    };
    this.cards.push(card);
    return card;
  }

  spawnWord(opts: {
    x: number;
    y: number;
    text: string;
    size: number;
    color: string;
    stroke?: string;
    strokeWidth?: number;
    vx: number;
    vy: number;
    vr?: number;
    angle?: number;
    delay?: number;
    life?: number;
  }): FallingWord {
    const word: FallingWord = {
      x: opts.x,
      y: opts.y,
      vx: opts.vx,
      vy: opts.vy,
      angle: opts.angle ?? 0,
      vr: opts.vr ?? this.rng.range(-1.9, 1.9),
      text: opts.text,
      size: opts.size,
      color: opts.color,
      stroke: opts.stroke ?? PALETTE.ink,
      strokeWidth: opts.strokeWidth ?? Math.max(6, opts.size * 0.16),
      delay: opts.delay ?? 0,
      life: opts.life ?? 6,
      maxLife: opts.life ?? 6,
      phase: this.rng.range(0, Math.PI * 2),
      bounced: false,
    };
    this.words.push(word);
    return word;
  }

  update(dt: number): void {
    const floor = this.floorY;
    for (const c of this.cards) {
      if (c.delay > 0) {
        c.delay -= dt;
        continue;
      }
      c.life -= dt;
      c.vy += CARD_GRAVITY * dt;
      // Paper flutter drag + lift.
      c.vx *= Math.exp(-0.5 * dt);
      if (c.vy > 0) c.vy *= Math.exp(-0.35 * dt);
      c.x += c.vx * dt;
      c.y += c.vy * dt;
      c.angle += c.vr * dt;
      c.phase += dt * 5;
      // Keep inside the horizontal frame.
      if (c.x < c.w / 2 + 20) {
        c.x = c.w / 2 + 20;
        c.vx = Math.abs(c.vx) * 0.6;
      }
      if (c.x > VIEW.W - c.w / 2 - 20) {
        c.x = VIEW.W - c.w / 2 - 20;
        c.vx = -Math.abs(c.vx) * 0.6;
      }
      const rest = floor - c.h * 0.25 + (c.bounced ? 0 : 26);
      if (c.y > rest && c.vy > 0) {
        c.y = rest;
        c.vy = -c.vy * 0.34;
        c.vx *= 0.7;
        c.vr *= 0.55;
        if (Math.abs(c.vy) < 70) {
          c.vy = 0;
          c.vr = 0;
          c.bounced = true;
          // Settle flat-ish.
          c.angle *= 0.9;
          c.vx *= 0.5;
        }
      } else if (c.bounced) {
        c.vy = 0;
        c.vx *= Math.exp(-6 * dt);
        c.vr = 0;
        c.angle *= Math.exp(-6 * dt);
      }
    }
    // Headline words detach and fall straight off the bottom edge (no bounce).
    for (let i = this.words.length - 1; i >= 0; i--) {
      const w = this.words[i];
      if (w.delay > 0) {
        w.delay -= dt;
        continue;
      }
      w.life -= dt;
      w.vy += WORD_GRAVITY * dt;
      w.x += w.vx * dt;
      w.y += w.vy * dt;
      w.angle += w.vr * dt;
      w.phase += dt * 6;
      if (w.life <= 0 || w.y > VIEW.H + 220) this.words.splice(i, 1);
    }
  }

  /** True when every comment card has landed and settled (words fall off-screen). */
  allSettled(): boolean {
    return this.cards.every((c) => (c.bounced || c.life <= 0) && c.delay <= 0);
  }

  draw(ctx: CanvasRenderingContext2D): void {
    this.drawWords(ctx);
    this.drawCards(ctx);
  }

  /** Only the detached headline words (draw above the comment-bait banner). */
  drawWords(ctx: CanvasRenderingContext2D): void {
    // Words first (cards land on top).
    for (const w of this.words) {
      if (w.delay > 0) continue;
      ctx.save();
      ctx.translate(w.x, w.y);
      ctx.rotate(w.angle);
      // Fake 3D flutter while falling.
      const flutter = Math.min(1, Math.max(0.55, Math.abs(Math.cos(w.phase)) * 0.5 + 0.6));
      ctx.scale(flutter, 1);
      const alpha = Math.min(1, w.life / 0.6);
      ctx.globalAlpha = alpha;
      drawText(ctx, w.text, 0, 0, {
        size: w.size,
        role: 'display',
        fill: w.color,
        stroke: w.stroke,
        strokeWidth: w.strokeWidth,
        shadow: { dx: 0, dy: Math.round(w.size * 0.09), color: w.stroke },
      });
      ctx.restore();
    }

  }

  /** Only the tumbling fan comment cards (drawn behind the outro panels). */
  drawCards(ctx: CanvasRenderingContext2D): void {
    for (const c of this.cards) {
      if (c.delay > 0) continue;
      const alpha = Math.min(1, c.life / 0.6);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(c.x, c.y);
      ctx.rotate(c.angle);
      // Flutter: slight vertical squash while tumbling.
      const flutter = c.bounced ? 1 : Math.min(1, Math.max(0.7, Math.abs(Math.cos(c.phase)) * 0.35 + 0.72));
      ctx.scale(1, flutter);

      const x0 = -c.w / 2;
      const y0 = -c.h / 2;
      // Hard shadow + stacked thickness.
      roundRectPath(ctx, x0 + 5, y0 + 13, c.w, c.h, 18);
      ctx.fillStyle = paintAlpha(P.DEEP_INK,0.42);
      ctx.fill();
      roundRectPath(ctx, x0 + 2, y0 + 6, c.w, c.h, 18);
      ctx.fillStyle = P.MOON_CREAM;
      ctx.fill();
      ctx.lineWidth = 4;
      ctx.strokeStyle = PALETTE.ink;
      ctx.stroke();
      // Top face.
      roundRectPath(ctx, x0, y0, c.w, c.h, 18);
      ctx.fillStyle = c.fill;
      ctx.fill();
      ctx.lineWidth = 4.5;
      ctx.strokeStyle = PALETTE.ink;
      ctx.stroke();
      // Accent stripe + avatar chip.
      ctx.save();
      roundRectPath(ctx, x0, y0, c.w, c.h, 18);
      ctx.clip();
      ctx.fillStyle = c.accent;
      ctx.fillRect(x0, y0, 14, c.h);
      ctx.fillStyle = paintAlpha(P.DEEP_INK,0.06);
      ctx.fillRect(x0, y0 + c.h - 16, c.w, 16);
      ctx.restore();
      const avX = x0 + 52;
      const avY = 0;
      ctx.beginPath();
      ctx.arc(avX, avY, 25, 0, Math.PI * 2);
      ctx.fillStyle = c.accent;
      ctx.fill();
      ctx.lineWidth = 3.5;
      ctx.strokeStyle = PALETTE.ink;
      ctx.stroke();
      const initial = c.handle.replace(/^@/, '').slice(0, 1).toUpperCase() || '?';
      drawText(ctx, initial, avX, avY + 2, { size: 30, role: 'display', fill: PALETTE.paper, strokeWidth: 0, shadow: null });
      // Handle + comment.
      const tx = x0 + 90;
      drawText(ctx, c.handle, tx, y0 + 27, {
        size: 19,
        role: 'mono',
        weight: 700,
        fill: paintAlpha(P.DEEP_INK,0.62),
        strokeWidth: 0,
        shadow: null,
        align: 'left',
      });
      const size = drawText(ctx, c.text, tx, y0 + 60, {
        size: 27,
        role: 'ui',
        weight: 700,
        fill: PALETTE.ink,
        strokeWidth: 0,
        shadow: null,
        align: 'left',
        maxWidth: c.w - 112,
        minSize: 18,
      });
      void size;
      ctx.restore();
    }
  }
}
