import { P, alpha as paintAlpha } from '../theme/palette';
import { PALETTE } from '../theme/palette';
import type { EngineEvent, FighterBody } from '../physics/engine';
import { Rng } from '../physics/rng';
import { drawText, type TextStyle } from './text';

export interface Ring {
  x: number;
  y: number;
  r0: number;
  r1: number;
  life: number;
  maxLife: number;
  color: string;
  width: number;
  fill: boolean;
}

export interface Spark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  color: string;
  gravity: number;
  shape: 'dot' | 'streak' | 'star';
}

export interface FloatText {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  text: string;
  style: TextStyle;
  pop: number;
}

export interface Fragment {
  x: number;
  y: number;
  vx: number;
  vy: number;
  rot: number;
  vr: number;
  size: number;
  color: string;
  accent: string;
  life: number;
  maxLife: number;
  shape: 'shard' | 'chunk' | 'tri';
  floorY: number;
  bounced: boolean;
  spinPhase: number;
}

export interface Confetti {
  x: number;
  y: number;
  vx: number;
  vy: number;
  rot: number;
  vr: number;
  w: number;
  h: number;
  color: string;
  life: number;
  maxLife: number;
  shape: 'rect' | 'ribbon' | 'star';
}

export interface DrainOrb {
  x: number;
  y: number;
  sx: number;
  sy: number;
  tx: number;
  ty: number;
  life: number;
  maxLife: number;
  color: string;
}

const GRAVITY_SPARK = 520;
const GRAVITY_FRAG = 1750;

function easeOutCubic(t: number): number {
  const u = 1 - Math.max(0, Math.min(1, t));
  return 1 - u * u * u;
}

function easeOutQuad(t: number): number {
  const u = 1 - Math.max(0, Math.min(1, t));
  return 1 - u * u;
}

/**
 * World-space game-feel system: camera trauma, hit sparks, shock rings,
 * floating damage numbers, KO shatter fragments and full-screen flashes.
 */
export class JuiceSystem {
  shake = 0;
  flash = 0;
  flashColor = P.WARM_PAPER;
  rings: Ring[] = [];
  sparks: Spark[] = [];
  private sparkPool:Spark[]=[];
  floats: FloatText[] = [];
  fragments: Fragment[] = [];
  confettiPieces: Confetti[] = [];
  orbs: DrainOrb[] = [];
  /** HUD pulse driven by tier-up / power tile. 0..1, decays in ~0.7 s. No text, no banner. */
  tierPulse = 0;
  tierPulseColor = P.GOLD;
  private rng: Rng;

  constructor(seed: number) {
    this.rng = new Rng((seed ^ 0x9e3779b9) >>> 0);
  }

  reset(): void {
    this.shake = 0;
    this.flash = 0;
    this.rings.length = 0;
    this.sparkPool.push(...this.sparks);this.sparks.length = 0;
    this.floats.length = 0;
    this.fragments.length = 0;
    this.confettiPieces.length = 0;
    this.orbs.length = 0;
    this.tierPulse = 0;
  }

  addShake(v: number): void {
    this.shake = Math.min(1.25, Math.max(this.shake, v));
  }

  addFlash(alpha: number, color = P.WARM_PAPER): void {
    this.flash = Math.max(this.flash, alpha);
    this.flashColor = color;
  }

  addRing(x: number, y: number, r0: number, r1: number, life: number, color: string, width = 8, fill = false): void {
    if(this.rings.length>=18)this.rings.shift();
    this.rings.push({ x, y, r0, r1, life, maxLife: life, color, width, fill });
  }

  sparkBurst(x: number, y: number, color: string, accent: string, count: number, speedMin: number, speedMax: number, baseAngle?: number): void {
    const limit=35-this.fragments.length-this.confettiPieces.length;if(limit<=0)return;
    while(this.sparks.length>limit)this.sparkPool.push(this.sparks.shift()!);
    for (let i = 0; i < count; i++) {
      const a = baseAngle !== undefined ? baseAngle + this.rng.range(-0.9, 0.9) : this.rng.range(0, Math.PI * 2);
      const sp = this.rng.range(speedMin, speedMax);
      const maxLife = this.rng.range(0.22, 0.48);
      const reusable=this.sparks.length>=limit?this.sparks.shift()!:this.sparkPool.pop()??({} as Spark);
      this.sparks.push(Object.assign(reusable,{
        x,
        y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp - this.rng.range(40, 150),
        life: maxLife,
        maxLife,
        size: this.rng.range(4, 9),
        color: i % 3 === 0 ? accent : color,
        gravity: GRAVITY_SPARK,
        shape: i % 4 === 0 ? 'star' : i % 2 === 0 ? 'streak' : 'dot',
      }));
    }
  }

  floatText(x: number, y: number, text: string, color: string, size: number, opts: Partial<TextStyle> = {}, life = 0.85): void {
    if (this.floats.length > 26) this.floats.shift();
    this.floats.push({
      x,
      y,
      vx: this.rng.range(-24, 24),
      vy: -190,
      life,
      maxLife: life,
      text,
      style: {
        size,
        role: 'display',
        fill: color,
        stroke: PALETTE.ink,
        strokeWidth: Math.max(5, size * 0.2),
        shadow: { dx: 0, dy: 3, color: PALETTE.ink },
        ...opts,
      },
      pop: 1,
    });
  }

  /** V2 KO celebration: burst of tumbling tabletop confetti + sparks. */
  confetti(x: number, y: number, count = 56): void {
    const cols = [P.GOLD, P.BURNT_ORANGE, P.DAGGER, P.CLONE, P.LIGHT_AQUA, P.WARM_PAPER];
    for (let i = 0; i < count; i++) {
      const a = this.rng.range(-Math.PI * 0.95, -Math.PI * 0.05);
      const sp = this.rng.range(320, 980);
      const maxLife = this.rng.range(1.2, 2.1);
      if(this.confettiPieces.length+this.fragments.length+this.sparks.length>=35)break;
      this.confettiPieces.push({
        x: x + this.rng.range(-30, 30),
        y: y + this.rng.range(-20, 20),
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp - this.rng.range(140, 420),
        rot: this.rng.range(0, Math.PI * 2),
        vr: this.rng.range(-14, 14),
        w: this.rng.range(10, 22),
        h: this.rng.range(6, 12),
        color: cols[i % cols.length],
        life: maxLife,
        maxLife,
        shape: i % 5 === 0 ? 'star' : i % 3 === 0 ? 'ribbon' : 'rect',
      });
    }
  }

  /** Shatter a defeated fighter's puck into 2.5D fragments. */
  shatter(body: Pick<FighterBody, 'x' | 'y' | 'color' | 'accent' | 'radius'>, count = 11): void {
    const floorY = Math.min(1770, body.y + body.radius + this.rng.range(60, 110));
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + this.rng.range(-0.25, 0.25);
      const sp = this.rng.range(260, 760);
      const maxLife = this.rng.range(1.25, 1.75);
      while(this.sparks.length+this.fragments.length+this.confettiPieces.length>=35&&this.sparks.length)this.sparkPool.push(this.sparks.shift()!);
      if(this.fragments.length+this.confettiPieces.length>=35)this.confettiPieces.pop();
      if(this.fragments.length>=24)this.fragments.shift();
      this.fragments.push({
        x: body.x + Math.cos(a) * body.radius * 0.35,
        y: body.y + Math.sin(a) * body.radius * 0.25,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp - this.rng.range(260, 540),
        rot: this.rng.range(0, Math.PI * 2),
        vr: this.rng.range(-11, 11),
        size: this.rng.range(body.radius * 0.32, body.radius * 0.58),
        color: body.color,
        accent: body.accent,
        life: maxLife,
        maxLife,
        shape: i % 3 === 0 ? 'chunk' : i % 2 === 0 ? 'tri' : 'shard',
        floorY,
        bounced: false,
        spinPhase: this.rng.range(0, Math.PI * 2),
      });
    }
    // Puff ring + colour sparks.
    this.addRing(body.x, body.y, body.radius * 0.4, body.radius * 3.4, 0.5, P.WARM_PAPER, 14);
    this.addRing(body.x, body.y, body.radius * 0.2, body.radius * 2.5, 0.65, body.accent, 10);
    this.sparkBurst(body.x, body.y, body.color, body.accent, 20, 220, 720);
  }

  handleEvents(events: EngineEvent[], time: number): void {
    for (const ev of events) this.handleEvent(ev, time);
  }

  private handleEvent(ev: EngineEvent, _time: number): void {
    const x = ev.x ?? 540;
    const y = ev.y ?? 900;
    switch (ev.type) {
      case 'hit': {
        const tiles = ev.damage ?? 0;
        const kind = ev.kind ?? 'melee';
        const heavy = !!ev.heavy || tiles >= 12;
        const color = kind === 'lava' ? PALETTE.lavaGlow : kind === 'beam' ? PALETTE.cyan : kind === 'venom' ? P.POISON : PALETTE.gold;
        if (kind !== 'lava' && kind !== 'venom' && kind !== 'aura') {
          this.sparkBurst(x, y, color, P.WARM_PAPER, heavy ? 12 : 6, heavy ? 220 : 130, heavy ? 620 : 380);
          this.addRing(x, y, heavy ? 16 : 10, heavy ? 92 : 54, 0.24, P.WARM_PAPER, heavy ? 8 : 5);
        } else if (kind === 'lava') {
          this.sparkBurst(x, y, PALETTE.lavaGlow, P.MOON_CREAM, 4, 70, 220);
        }
        const shake = kind === 'slam' ? 0.56 : heavy ? 0.38 : Math.min(0.24, 0.08 + tiles * 0.008);
        if (kind !== 'lava' && kind !== 'venom' && kind !== 'aura') this.addShake(shake);
        if (heavy) this.addFlash(0.09);

        break;
      }
      case 'wall_slam': {
        this.addShake(0.66);
        this.addFlash(0.16);
        this.addRing(x, y, 20, 190, 0.46, PALETTE.gold, 14);
        this.addRing(x, y, 10, 120, 0.34, P.WARM_PAPER, 8);
        this.sparkBurst(x, y, PALETTE.gold, P.WARM_PAPER, 18, 220, 700);
        break;
      }
      case 'parry': {
        this.addRing(x, y, 12, 118, 0.34, P.WARM_PAPER, 14);
        this.addRing(x, y, 6, 68, 0.26, P.WARM_PAPER, 8);
        this.addRing(x, y, 4, 36, 0.2, PALETTE.gold, 6);
        this.sparkBurst(x, y, P.WARM_PAPER, P.WARM_PAPER, 18, 180, 560);
        this.sparkBurst(x, y, PALETTE.gold, P.WARM_PAPER, 8, 90, 300);
        this.addFlash(0.14, P.WARM_PAPER);
        this.addShake(0.36);
        break;
      }
      case 'reflect': {
        this.addRing(x, y, 10, 80, 0.3, PALETTE.cyan, 8);
        this.sparkBurst(x, y, PALETTE.cyan, P.WARM_PAPER, 6, 130, 340);
        break;
      }
      case 'wall_bounce': {
        const power = ev.damage ?? 0;
        if (power > 140) {
          this.addRing(x, y, 8, 54 + Math.min(70, power * 0.12), 0.26, P.MOON_CREAM, 6);
          if (power > 320) this.addShake(Math.min(0.3, power * 0.0006));
        }
        break;
      }
      case 'clash': {
        this.addShake(0.3);
        this.addRing(x, y, 14, 120, 0.3, PALETTE.gold, 10);
        this.sparkBurst(x, y, PALETTE.gold, P.WARM_PAPER, 12, 180, 480);
        break;
      }
      case 'ricochet': {
        this.addShake(0.3);
        this.addRing(x, y, 10, 110, 0.32, PALETTE.cyan, 9);
        this.sparkBurst(x, y, PALETTE.cyan, P.WARM_PAPER, 10, 200, 520);
        break;
      }
      case 'clone_spawn': {
        this.addRing(x, y, 6, 38, 0.20, P.WARM_PAPER, 3);
        break;
      }
      case 'mini_ko': {
        // Mini eliminations can occur hundreds of times. They must never
        // allocate long-lived purple KO debris; only bounded tiny pops.
        this.sparkBurst(x,y,ev.kind==='bat'?P.MOON_CREAM:P.LIGHT_AQUA,P.WARM_PAPER,3,65,170);
        this.addRing(x,y,3,24,.14,P.WARM_PAPER,2);
        break;
      }
      case 'power_double': {
        // Tier-up: HUD pulse + radial ring on every fighter. No giant banner and no float text.
        this.tierPulse = 1;
        this.tierPulseColor = P.GOLD;
        this.addFlash(0.2, P.GOLD);
        this.addShake(0.58);
        break;
      }
      case 'power_tile_spawn': {
        this.addRing(x, y, 8, 74, 0.36, P.GOLD, 8);
        this.sparkBurst(x, y, P.GOLD, P.WARM_PAPER, 10, 110, 320);
        break;
      }
      case 'power_tile_collect': {
        const isNova = ev.kind === 'nova_cross';
        const isOver = ev.kind === 'overclock';
        const col = isOver ? P.DAGGER : isNova ? P.WARM_PAPER : P.GOLD;
        this.addRing(x, y, 18, 210, 0.48, col, 14);
        this.addRing(x, y, 10, 130, 0.35, P.WARM_PAPER, 8);
        this.sparkBurst(x, y, col, P.WARM_PAPER, 24, 210, 720);
        this.addShake(0.5);
        this.addFlash(0.14, col);
        this.tierPulse = Math.max(this.tierPulse, 0.85);
        this.tierPulseColor = col;
        break;
      }
      case 'crate_collect': {
        this.addRing(x, y, 16, 170, 0.5, PALETTE.gold, 12);
        this.sparkBurst(x, y, PALETTE.gold, P.WARM_PAPER, 20, 200, 640);
        this.addShake(0.4);
        break;
      }
      case 'buff': {
        break;
      }
      case 'sudden_death': {
        this.addFlash(0.28, P.BURNT_ORANGE);
        this.addShake(0.8);
        break;
      }
      case 'damage_scale': {
        this.addFlash(0.2, P.GOLD);
        this.addShake(0.55);
        break;
      }
      case 'lava_spread': {
        this.addShake(0.32);
        break;
      }
      case 'weapon_swap': {
        this.addRing(x, y, 12, 92, 0.36, P.WARM_PAPER, 8);
        break;
      }
      case 'scale': {
        this.addRing(x, y - 10, 12, 70, 0.32, P.MOON_CREAM, 6);
        this.tierPulse = Math.max(this.tierPulse, 0.7);
        this.tierPulseColor = P.MOON_CREAM;
        break;
      }
      case 'repel': {
        this.addRing(x, y, 30, 220, 0.36, P.LIGHT_AQUA, 10);
        this.addShake(0.26);
        break;
      }
      case 'heal': {
        // V3 siphon orbs stream toward the vampire puck during territory drains.
        if (ev.kind === 'lifesteal' && ev.toX !== undefined && ev.toY !== undefined) {
          for (let i = 0; i < 3; i++) {
            this.orbs.push({
              x,
              y,
              sx: x + this.rng.range(-16, 16),
              sy: y + this.rng.range(-16, 16),
              tx: ev.toX + this.rng.range(-14, 14),
              ty: ev.toY + this.rng.range(-14, 14),
              life: 0.42 + i * 0.05,
              maxLife: 0.42 + i * 0.05,
              color: i === 0 ? P.BURNT_ORANGE : P.MOON_CREAM,
            });
          }
        }
        break;
      }
      case 'shockwave': {
        const isCounter = ev.kind === 'counter';
        this.addRing(x, y, isCounter ? 24 : 16, isCounter ? 280 : 185, 0.42, isCounter ? P.LIGHT_AQUA : PALETTE.gold, isCounter ? 14 : 11);
        this.addRing(x, y, 8, isCounter ? 160 : 110, 0.32, P.WARM_PAPER, 6);
        this.sparkBurst(x, y, isCounter ? P.LIGHT_AQUA : PALETTE.gold, P.WARM_PAPER, isCounter ? 16 : 12, 180, 520);
        this.addShake(isCounter ? 0.58 : 0.45);
        break;
      }
      case 'dot': {
        if (ev.kind === 'venom' && this.rng.chance(0.35)) this.sparkBurst(x, y, P.POISON, P.WARM_PAPER, 2, 40, 130);
        break;
      }
      case 'ko': {
        break;
      }
      default:
        break;
    }
  }

  update(dt: number): void {
    this.shake *= Math.exp(-7.5 * dt);
    if (this.shake < 0.002) this.shake = 0;
    this.flash = Math.max(0, this.flash - dt * 2.4);
    if (this.tierPulse > 0) this.tierPulse = Math.max(0, this.tierPulse - dt / 0.7);

    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i];
      r.life -= dt;
      if (r.life <= 0) this.rings.splice(i, 1);
    }
    for (let i = this.sparks.length - 1; i >= 0; i--) {
      const s = this.sparks[i];
      s.life -= dt;
      if (s.life <= 0) {
        this.sparkPool.push(...this.sparks.splice(i, 1));
        continue;
      }
      s.vy += s.gravity * dt;
      s.vx *= Math.exp(-2.4 * dt);
      s.x += s.vx * dt;
      s.y += s.vy * dt;
    }
    for (let i = this.floats.length - 1; i >= 0; i--) {
      const f = this.floats[i];
      f.life -= dt;
      if (f.life <= 0) {
        this.floats.splice(i, 1);
        continue;
      }
      f.vy += 320 * dt;
      f.vy *= Math.exp(-2.2 * dt);
      f.x += f.vx * dt;
      f.y += f.vy * dt;
      f.pop = Math.max(0, f.pop - dt * 6);
    }
    for (let i = this.orbs.length - 1; i >= 0; i--) {
      const o = this.orbs[i];
      o.life -= dt;
      if (o.life <= 0) this.orbs.splice(i, 1);
    }
    for (let i = this.confettiPieces.length - 1; i >= 0; i--) {
      const c = this.confettiPieces[i];
      c.life -= dt;
      if (c.life <= 0) {
        this.confettiPieces.splice(i, 1);
        continue;
      }
      c.vy += 1250 * dt;
      c.vx *= Math.exp(-1.2 * dt);
      c.x += c.vx * dt;
      c.y += c.vy * dt;
      c.rot += c.vr * dt;
    }
    for (let i = this.fragments.length - 1; i >= 0; i--) {
      const f = this.fragments[i];
      f.life -= dt;
      if (f.life <= 0) {
        this.fragments.splice(i, 1);
        continue;
      }
      f.vy += GRAVITY_FRAG * dt;
      f.x += f.vx * dt;
      f.y += f.vy * dt;
      f.rot += f.vr * dt;
      if (f.y > f.floorY && f.vy > 0 && !f.bounced) {
        f.y = f.floorY;
        f.vy = -f.vy * 0.36;
        f.vx *= 0.62;
        f.vr *= 0.6;
        if (Math.abs(f.vy) < 90) {
          f.vy = 0;
          f.bounced = true;
          f.vx *= 0.6;
        }
      } else if (f.bounced) {
        f.vx *= Math.exp(-5 * dt);
        f.vr *= Math.exp(-5 * dt);
        f.y = f.floorY;
        f.vy = 0;
      }
    }
  }

  drawWorld(ctx: CanvasRenderingContext2D): void {
    // V2 confetti (tumbling tabletop paper).
    for (const c of this.confettiPieces) {
      const fade = Math.min(1, c.life / 0.35);
      ctx.save();
      ctx.globalAlpha = fade;
      ctx.translate(c.x, c.y);
      ctx.rotate(c.rot);
      ctx.fillStyle = c.color;
      ctx.strokeStyle = PALETTE.ink;
      ctx.lineWidth = 2.5;
      if (c.shape === 'star') {
        ctx.beginPath();
        for (let k = 0; k < 8; k++) {
          const rad = k % 2 === 0 ? c.w : c.w * 0.45;
          const a = (k / 8) * Math.PI * 2;
          ctx.lineTo(Math.cos(a) * rad, Math.sin(a) * rad);
        }
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      } else {
        const sq = Math.abs(Math.cos(c.rot * 1.7));
        ctx.fillRect(-c.w / 2, (-c.h * (0.25 + 0.75 * sq)) / 2, c.w, c.h * (0.25 + 0.75 * sq));
        ctx.strokeRect(-c.w / 2, (-c.h * (0.25 + 0.75 * sq)) / 2, c.w, c.h * (0.25 + 0.75 * sq));
      }
      ctx.restore();
    }

    // Expanding shock rings.
    ctx.save();
    for (const r of this.rings) {
      const u = easeOutCubic(1 - r.life / r.maxLife);
      const rad = r.r0 + (r.r1 - r.r0) * u;
      const alpha = Math.max(0, r.life / r.maxLife);
      ctx.globalAlpha = alpha * 0.9;
      ctx.beginPath();
      ctx.arc(r.x, r.y, Math.max(1, rad), 0, Math.PI * 2);
      if (r.fill) {
        ctx.fillStyle = r.color;
        ctx.fill();
      } else {
        ctx.strokeStyle = r.color;
        ctx.lineWidth = Math.max(1.5, r.width * alpha);
        ctx.stroke();
      }
    }
    ctx.restore();

    // Shatter fragments (2.5D stacked shards with a grounded shadow).
    for (const f of this.fragments) {
      const fade = Math.min(1, f.life / 0.45);
      const s = f.size;
      ctx.save();
      ctx.globalAlpha = fade;
      // Ground shadow on the arena floor under the fragment.
      if (f.y < f.floorY + 20) {
        const height = Math.max(0, f.floorY - f.y);
        const shAlpha = Math.max(0, 0.3 - height * 0.00035);
        ctx.fillStyle = paintAlpha(P.DEEP_INK,shAlpha);
        ctx.beginPath();
        ctx.ellipse(f.x, f.floorY + 8, s * 0.9, s * 0.34, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.translate(f.x, f.y);
      ctx.rotate(f.rot);
      const trace = (dy: number) => {
        ctx.beginPath();
        if (f.shape === 'tri') {
          ctx.moveTo(0, -s * 1.1 + dy);
          ctx.lineTo(s * 0.95 + dy * 0.3, s * 0.75 + dy);
          ctx.lineTo(-s * 0.95, s * 0.6 + dy);
          ctx.closePath();
        } else if (f.shape === 'chunk') {
          ctx.moveTo(-s + dy * 0.3, -s * 0.8 + dy);
          ctx.lineTo(s * 0.8 + dy * 0.2, -s * 0.9 + dy);
          ctx.lineTo(s * 1.05, s * 0.5 + dy);
          ctx.lineTo(-s * 0.5, s * 0.95 + dy);
          ctx.lineTo(-s * 1.05, s * 0.2 + dy);
          ctx.closePath();
        } else {
          ctx.moveTo(-s * 0.9, -s * 0.55 + dy);
          ctx.lineTo(s * 0.85, -s * 0.8 + dy);
          ctx.lineTo(s * 0.6, s * 0.5 + dy);
          ctx.lineTo(-s * 0.35, s * 0.95 + dy);
          ctx.closePath();
        }
      };
      // Side wall.
      trace(5);
      ctx.fillStyle = f.color;
      ctx.globalAlpha = fade * 0.75;
      ctx.fill();
      trace(2.5);
      ctx.fillStyle = f.color;
      ctx.globalAlpha = fade * 0.9;
      ctx.fill();
      // Top face.
      ctx.globalAlpha = fade;
      trace(0);
      ctx.fillStyle=f.color;
      ctx.fill();
      ctx.lineWidth = 4;
      ctx.strokeStyle = PALETTE.ink;
      ctx.lineJoin = 'round';
      ctx.stroke();
      ctx.restore();
    }

    // Sparks.
    ctx.save();
    ctx.lineCap = 'round';
    for (const s of this.sparks) {
      const alpha = Math.max(0, s.life / s.maxLife);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = s.color;
      ctx.strokeStyle = s.color;
      const r=s.size*(.8+.5*alpha);
      ctx.save();ctx.translate(s.x,s.y);ctx.rotate(s.life*18+s.vx);
      ctx.scale(Math.max(.12,Math.abs(Math.cos(s.life*24))),1);
      ctx.beginPath();ctx.moveTo(-r,r);ctx.lineTo(0,-1.6*r);ctx.lineTo(r,.5*r);ctx.fill();ctx.restore();
    }
    ctx.restore();

    // Floating texts.
    for (const f of this.floats) {
      const remain = f.life / f.maxLife;
      const alpha = remain < 0.3 ? remain / 0.3 : 1;
      const scale = 1 + f.pop * 0.35;
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(f.x, f.y);
      ctx.scale(scale, scale);
      drawText(ctx, f.text, 0, 0, { ...f.style, size: (f.style.size ?? 32) });
      ctx.restore();
    }
  }

  drawScreen(ctx: CanvasRenderingContext2D, w: number, h: number): void {
    if (this.flash > 0.004) {
      ctx.save();
      ctx.globalAlpha = Math.min(0.5, this.flash);
      ctx.fillStyle = this.flashColor;
      ctx.fillRect(0, 0, w, h);
      ctx.restore();
    }
  }
}

export { easeOutQuad };
