import { VIEW } from '../config/layout';
import type { ArenaTheme } from '../fighters/types';
import type { MatchEngine } from '../physics/engine';
import { clamp } from '../physics/rng';
import { ArenaArt } from './arenas';
import { CAMERA_CENTER, Camera } from './camera';
import { JuiceSystem } from './juice';
import { drawBeam, drawCrate, drawFighter, drawPillar, drawProjectile } from './spriteStack';
import { TileSpriteCache, drawBeveledTile, drawPowerTile, rgbaHex } from './territoryTiles';
import { roundRectPath } from './text';

export interface CameraFocus {
  /** Centered intro push (1.03x → 1.05x) behind the intro cards. */
  intro?: boolean;
  /** Seconds into the intro; drives the slow centered push-in. */
  introT?: number;
  /** Extra zoom from clutch / power-drop / doubling micro zooms (clamped to +0.08). */
  zoomBias?: number;
  focusX?: number;
  focusY?: number;
  /** Smoothing rate override. */
  lambda?: number;
}

/**
 * Full 2.5D battle pass: cached tabletop arena → 24x28 territory grid →
 * power tiles & hazards → pillars → fighters & telegraphs → projectiles → beams → juice.
 */
export class WorldRenderer {
  readonly camera = new Camera();
  readonly juice: JuiceSystem;
  readonly arenaArt: ArenaArt;
  readonly theme: ArenaTheme;
  private readonly seed: number;
  private readonly tileCache = new TileSpriteCache();

  constructor(theme: ArenaTheme, seed: number) {
    this.theme = theme;
    this.seed = seed >>> 0;
    this.juice = new JuiceSystem(this.seed);
    this.arenaArt = new ArenaArt(theme, this.seed);
  }

  updateCamera(engine: MatchEngine, _dt: number, focus: CameraFocus = {}): void {
    // Camera is locked to the arena center (540, 895) and micro-zooms 1.00 → 1.08.
    const zoomBias = clamp(focus.zoomBias ?? 0, 0, 0.08);
    let zoom = 1.0 + zoomBias;
    if (focus.intro) {
      zoom = 1.03 + 0.02 * clamp((focus.introT ?? 0) / 4, 0, 1);
    } else if (!engine.finished && engine.escalation.suddenDeath) {
      zoom = 1.0 + Math.max(zoomBias, 0.04);
    }

    this.camera.posLambda = focus.lambda ?? 6.2;
    this.camera.zoomLambda = focus.intro ? 4.5 : focus.lambda ? 8 : 6.5;
    this.camera.setTarget(CAMERA_CENTER.x, CAMERA_CENTER.y, zoom);
    this.camera.update(_dt, this.juice.shake, this.seed + Math.floor(engine.time * 60));
  }

  render(ctx: CanvasRenderingContext2D, engine: MatchEngine, time: number): void {
    const W = VIEW.W;
    const H = VIEW.H;

    // Reset to a clean logical transform and clear.
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#140d0a';
    ctx.fillRect(0, 0, W, H);
    ctx.restore();

    ctx.save();
    this.camera.apply(ctx);

    // 1. Cached table + arena floor.
    this.arenaArt.drawBackground(ctx);

    const outer = engine.arena;

    // 2. V3 24x28 Territory Grid clipped to the arena floor.
    this.drawTerritoryGrid(ctx, engine, time);
    this.drawTrails(ctx, engine, time);

    // 3. Chaos hazards + Sudden Death closing walls.
    if (engine.hazardInsetPx > 0) {
      this.arenaArt.drawHazards(
        ctx,
        { left: outer.x, right: outer.x + outer.w, top: outer.y, bottom: outer.y + outer.h },
        engine.hazardInsetPx,
        time,
      );
    }
    if (engine.escalation.wallInset > 0) {
      this.arenaArt.drawClosingWalls(ctx, outer, { left: outer.x, right: outer.x + outer.w, top: outer.y, bottom: outer.y + outer.h }, time);
    }

    // 4. Pillars (ricochet bumper crystals).
    for (const p of engine.pillars) drawPillar(ctx, p, time);

    // 5. Legacy crate compatibility (unused in V3 but safe if spawned).
    if (engine.crate && engine.crate.active) drawCrate(ctx, engine.crate, time);

    // 6. Directional telegraph lines & fighter bodies, sorted by y depth.
    const bodies = engine.bodies.filter((b) => b.alive).sort((p, q) => p.y - q.y);
    for (const b of bodies) this.drawTelegraph(ctx, b, time);
    // Tier-up radial ring on each fighter (replaces the giant POWER DOUBLED banner).
    for (const b of bodies) {
      if (b.tierPulse <= 0) continue;
      const u = 1 - b.tierPulse / 0.5;
      const r = b.radius * b.sizeMult * (1.1 + u * 1.9);
      ctx.save();
      ctx.globalAlpha = Math.max(0, 1 - u) * 0.9;
      ctx.strokeStyle = '#ffcf3f';
      ctx.lineWidth = 10 * (1 - u * 0.6);
      ctx.beginPath();
      ctx.arc(b.x, b.y, r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(b.x, b.y, r * 0.82, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
    for (const b of bodies) drawFighter(ctx, b, time);

    // 7. Projectiles (arrows, homing boomerangs).
    for (const p of engine.projectiles) drawProjectile(ctx, p, time);

    // 8. Laser beams (additive).
    for (const beam of engine.beams) drawBeam(ctx, beam);

    // 8a. Summons: blood bats, arrows, return glaives, blood orbs.
    this.drawSummons(ctx, engine, time);

    // 8b. 60 FPS weapon motion FX: slash smears, muzzle flashes, beam sparks, shield arcs.
    this.drawWeaponFx(ctx, engine, time);

    // 9. World-space juice (rings, shards, sparks, floating numbers).
    this.juice.drawWorld(ctx);

    ctx.restore();

    // 10. Screen-space flash.
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    this.juice.drawScreen(ctx, W, H);
    ctx.restore();
  }

  /** Clean geometric neon bounce trail behind each fighter (own tiles are never painted). */
  private drawTrails(ctx: CanvasRenderingContext2D, engine: MatchEngine, time: number): void {
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const b of engine.bodies) {
      if (!b.alive || b.trail.length < 2) continue;
      ctx.strokeStyle = b.accent;
      ctx.shadowColor = b.accent;
      for (let i = 1; i < b.trail.length; i++) {
        const p0 = b.trail[i - 1];
        const p1 = b.trail[i];
        const age = time - p1.t;
        const a = Math.max(0, 1 - age / 0.34) * (i / b.trail.length);
        if (a <= 0.02) continue;
        ctx.globalAlpha = a * 0.55;
        ctx.shadowBlur = 0;
        ctx.lineWidth = 3 + 10 * a * (b.kit.behavior === 'melee' ? 1.25 : 1);
        ctx.beginPath();
        ctx.moveTo(p0.x, p0.y);
        ctx.lineTo(p1.x, p1.y);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  /** Animated summons: flapping blood bats, streaking arrows, ribbon-trailed glaives, blood orbs. */
  private drawSummons(ctx: CanvasRenderingContext2D, engine: MatchEngine, time: number): void {
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const s of engine.summons) {
      if (s.kind === 'bat') {
        const flap = Math.sin(time * 26 + s.uid * 1.3);
        const dir = Math.atan2(s.vy, s.vx);
        ctx.save();
        ctx.translate(s.x, s.y);
        ctx.rotate(dir);
        const sc = (s.hijacked ? 1.08 : 1) * Math.min(3.2, 1 + (s.mega - 1) * 0.05);
        ctx.scale(sc, sc);
        if (s.mega > 1) {
          ctx.beginPath(); ctx.arc(0, 0, 20, 0, 6.283);
          ctx.strokeStyle = 'rgba(255,120,120,0.75)'; ctx.lineWidth = 2.5 / sc; ctx.stroke();
        }
        // Wings
        ctx.fillStyle = s.color;
        ctx.strokeStyle = s.accent;
        ctx.lineWidth = 1.6;
        for (const sideW of [-1, 1]) {
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.quadraticCurveTo(-4, sideW * (16 + flap * 11), 16, sideW * (9 + flap * 7));
          ctx.quadraticCurveTo(6, sideW * 3, 0, 0);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        }
        // Body + ears
        ctx.fillStyle = '#1f0707';
        ctx.beginPath();
        ctx.ellipse(0, 0, 8, 5, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(6, -3); ctx.lineTo(11, -5); ctx.lineTo(7, 0); ctx.lineTo(11, 4); ctx.lineTo(6, 3);
        ctx.closePath();
        ctx.fill();
        // Eyes
        ctx.fillStyle = s.hijacked ? '#38bdf8' : '#ff3b3b';
        ctx.beginPath(); ctx.arc(4, -2, 1.6, 0, 6.283); ctx.arc(4, 2, 1.6, 0, 6.283); ctx.fill();
        ctx.restore();
      } else if (s.kind === 'arrow') {
        const dir = Math.atan2(s.vy, s.vx);
        const len = 30;
        ctx.save();
        ctx.translate(s.x, s.y);
        ctx.rotate(dir);
        const msc = Math.min(2.8, 1 + (s.mega - 1) * 0.07);
        ctx.scale(msc, msc);
        const g = ctx.createLinearGradient(-len * 2.2, 0, len, 0);
        g.addColorStop(0, 'rgba(251,191,36,0)');
        g.addColorStop(1, s.color);
        ctx.globalAlpha = 0.85;
        ctx.strokeStyle = g;
        ctx.lineWidth = 5;
        ctx.beginPath(); ctx.moveTo(-len * 2.2, 0); ctx.lineTo(len * 0.5, 0); ctx.stroke();
        ctx.globalAlpha = 1;
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 3;
        ctx.beginPath(); ctx.moveTo(-len * 0.4, 0); ctx.lineTo(len * 0.7, 0); ctx.stroke();
        ctx.fillStyle = '#fff7cc';
        ctx.beginPath(); ctx.moveTo(len, 0); ctx.lineTo(len - 9, -5); ctx.lineTo(len - 9, 5); ctx.closePath(); ctx.fill();
        ctx.strokeStyle = s.accent;
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(-len * 0.4, 0); ctx.lineTo(-len * 0.4 - 6, -5); ctx.moveTo(-len * 0.4, 0); ctx.lineTo(-len * 0.4 - 6, 5); ctx.stroke();
        ctx.restore();
      } else if (s.kind === 'glaive') {
        // Ribbon trail along the quadratic path from origin via control point.
        const cxp = s.cpx, cyp = s.cpy;
        const steps = 14;
        ctx.save();
        ctx.globalAlpha = 0.75;
        for (let pass = 0; pass < 2; pass++) {
          ctx.strokeStyle = pass === 0 ? s.color : '#ffffff';
          ctx.lineWidth = pass === 0 ? 7 : 2;
          ctx.beginPath();
          for (let k = 0; k <= steps; k++) {
            const tt = Math.max(0, (s.state === 'out' ? s.t / Math.max(0.01, s.dur) : 1) - (steps - k) * 0.035);
            if (tt < 0 || s.state === 'back') {
              // On the return leg the visible ribbon is recomputed from the current position.
              continue;
            }
            const inv = 1 - tt;
            const px = inv * inv * s.sx + 2 * inv * tt * cxp + tt * tt * s.tx;
            const py = inv * inv * s.sy + 2 * inv * tt * cyp + tt * tt * s.ty;
            if (k === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
          }
          if (s.state === 'back') {
            ctx.moveTo(s.x, s.y);
            ctx.lineTo(s.x - s.vx * 0.09, s.y - s.vy * 0.09);
          }
          ctx.stroke();
        }
        ctx.restore();
        // Spinning golden crescent.
        ctx.save();
        ctx.translate(s.x, s.y);
        ctx.rotate(s.angle);
        const gsc = Math.min(2.8, 1 + (s.mega - 1) * 0.07);
        ctx.scale(gsc, gsc);
        ctx.shadowColor = s.color;
        ctx.shadowBlur = 0;
        ctx.fillStyle = s.color;
        ctx.strokeStyle = '#fff7cc';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(0, 0, 19, -1.15, 1.15);
        ctx.quadraticCurveTo(-4, 0, Math.cos(-1.15) * 19, Math.sin(-1.15) * 19);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(4, 0); ctx.lineTo(17, 0); ctx.strokeStyle = s.accent; ctx.lineWidth = 3; ctx.stroke();
        ctx.restore();
      } else if (s.kind === 'orb') {
        const inv = 1 - clamp(s.t / Math.max(0.01, s.dur), 0, 1);
        const px = inv * inv * s.sx + 2 * inv * (1 - inv) * s.cpx + (1 - inv) * (1 - inv) * s.tx;
        const py = inv * inv * s.sy + 2 * inv * (1 - inv) * s.cpy + (1 - inv) * (1 - inv) * s.ty;
        ctx.save();
        ctx.globalAlpha = 0.9;
        const g = ctx.createRadialGradient(px, py, 1, px, py, 13);
        g.addColorStop(0, '#ffffff');
        g.addColorStop(0.45, s.color);
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.arc(px, py, 13, 0, 6.283); ctx.fill();
        ctx.restore();
      }
    }
    ctx.restore();
  }

  /** 60 FPS weapon action FX driven by engine.fx (wind-ups, slams, slashes, waves, arcs). */
  private drawWeaponFx(ctx: CanvasRenderingContext2D, engine: MatchEngine, time: number): void {
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const f of engine.fx) {
      const pre = f.t < f.delay;
      const u = clamp((f.t - f.delay) / Math.max(0.001, f.life - f.delay), 0, 1);
      const fade = Math.max(0, 1 - u);
      const S = f.size;
      switch (f.kind) {
        case 'slam': {
          if (pre) {
            // Wind-up: warhammer rises high above the impact point, tilting back, glowing hotter.
            const wu = clamp(f.t / Math.max(0.001, f.delay), 0, 1);
            ctx.save();
            ctx.translate(f.x - Math.cos(f.angle) * 18 * wu, f.y - (12 + 58 * wu) * S);
            ctx.rotate(f.angle - 1.05 * (1 - wu));
            ctx.shadowColor = '#ffb020';
            ctx.shadowBlur = 0;
            ctx.fillStyle = '#4a2c17';
            ctx.strokeStyle = '#2a160b';
            ctx.lineWidth = 3;
            ctx.beginPath(); ctx.roundRect(-5 * S, -16 * S, 10 * S, 64 * S, 4 * S); ctx.fill(); ctx.stroke();
            const hg = ctx.createLinearGradient(-24 * S, -48 * S, 24 * S, -12 * S);
            hg.addColorStop(0, '#fff3c4');
            hg.addColorStop(0.45, '#f59e0b');
            hg.addColorStop(1, '#7c2d12');
            ctx.fillStyle = hg;
            ctx.beginPath(); ctx.roundRect(-24 * S, -50 * S, 48 * S, 32 * S, 8 * S); ctx.fill(); ctx.stroke();
            ctx.fillStyle = `rgba(255,236,179,${0.5 + 0.5 * wu})`;
            ctx.beginPath(); ctx.roundRect(-18 * S, -46 * S, 14 * S, 8 * S, 4 * S); ctx.fill();
            ctx.restore();
            // Growing bullseye on the impact point.
            ctx.globalAlpha = 0.35 + 0.55 * wu;
            ctx.strokeStyle = '#ffb020';
            ctx.lineWidth = 3;
            ctx.beginPath(); ctx.arc(f.x, f.y, 14 + 20 * (1 - wu), 0, 6.283); ctx.stroke();
          } else {
            const e = 1 - fade * fade;
            const R = (26 + 130 * e) * Math.max(0.8, S);
            // Molten flash core.
            const g = ctx.createRadialGradient(f.x, f.y, 2, f.x, f.y, R * 0.7);
            g.addColorStop(0, `rgba(255,255,255,${0.95 * fade})`);
            g.addColorStop(0.35, `rgba(255,176,32,${0.8 * fade})`);
            g.addColorStop(1, 'rgba(255,90,0,0)');
            ctx.globalAlpha = 1;
            ctx.fillStyle = g;
            ctx.beginPath(); ctx.arc(f.x, f.y, R * 0.7, 0, 6.283); ctx.fill();
            // Expanding shockwave ring (double).
            ctx.globalAlpha = 0.9 * fade;
            ctx.strokeStyle = f.accent;
            ctx.lineWidth = 11 * fade * Math.max(0.8, S);
            ctx.beginPath(); ctx.arc(f.x, f.y, R, 0, 6.283); ctx.stroke();
            ctx.globalAlpha = fade;
            ctx.strokeStyle = '#ffffff';
            ctx.lineWidth = 3.5;
            ctx.beginPath(); ctx.arc(f.x, f.y, R * 0.86, 0, 6.283); ctx.stroke();
            // Impact spikes.
            ctx.strokeStyle = '#ffe08a';
            ctx.lineWidth = 4;
            for (let k = 0; k < 8; k++) {
              const a = f.angle + (k * Math.PI) / 4;
              const r0 = R * 0.55;
              const r1 = R * (0.95 + (k % 2) * 0.2);
              ctx.beginPath();
              ctx.moveTo(f.x + Math.cos(a) * r0, f.y + Math.sin(a) * r0);
              ctx.lineTo(f.x + Math.cos(a) * r1, f.y + Math.sin(a) * r1);
              ctx.stroke();
            }
          }
          break;
        }
        case 'crack': {
          // Molten orange-gold ground cracks radiating from the impact.
          const grow = Math.min(1, f.t / Math.max(0.001, f.life * 0.55));
          ctx.globalAlpha = fade;
          ctx.shadowColor = '#ff8a00';
          ctx.shadowBlur = 0;
          const R = 26 * S * grow;
          for (let k = 0; k < 9; k++) {
            const a = f.angle + (k * Math.PI * 2) / 9 + Math.sin(k * 7.3) * 0.22;
            ctx.strokeStyle = k % 2 === 0 ? '#ffd166' : '#ff8a00';
            ctx.lineWidth = 4.2 - k * 0.22;
            ctx.beginPath();
            ctx.moveTo(f.x, f.y);
            let px = f.x, py = f.y;
            for (let seg = 1; seg <= 3; seg++) {
              const rr = (R * seg) / 3;
              const wob = ((k * 13 + seg * 29) % 9 - 4) * 3.2 * grow;
              px = f.x + Math.cos(a) * rr + Math.cos(a + 1.57) * wob;
              py = f.y + Math.sin(a) * rr + Math.sin(a + 1.57) * wob;
              ctx.lineTo(px, py);
            }
            ctx.stroke();
          }
          ctx.globalAlpha = fade * 0.9;
          ctx.strokeStyle = '#fff7cc';
          ctx.lineWidth = 2;
          ctx.beginPath(); ctx.arc(f.x, f.y, 10 + 8 * grow, 0, 6.283); ctx.stroke();
          break;
        }
        case 'ring': {
          const e = 1 - fade * fade;
          const R = (10 + 74 * S * e);
          ctx.globalAlpha = 0.85 * fade;
          ctx.strokeStyle = f.color;
          ctx.lineWidth = 8 * fade * Math.min(1.4, S) + 1.5;
          ctx.beginPath(); ctx.arc(f.x, f.y, R, 0, 6.283); ctx.stroke();
          ctx.globalAlpha = fade;
          ctx.strokeStyle = f.accent;
          ctx.lineWidth = 2.6;
          ctx.beginPath(); ctx.arc(f.x, f.y, R * 0.82, 0, 6.283); ctx.stroke();
          break;
        }
        case 'scythe': {
          // Curved crimson scythe smear across the border.
          const e = Math.min(1, f.t / Math.max(0.001, f.life * 0.5));
          const R = 44 * S;
          const a0 = f.angle - 1.75;
          const a1 = f.angle + 0.85;
          const head = a0 + (a1 - a0) * e;
          const tail = a0 + (a1 - a0) * Math.max(0, e - 0.55);
          ctx.globalAlpha = 0.9 * fade;
          const lg = ctx.createLinearGradient(f.x + Math.cos(tail) * R, f.y + Math.sin(tail) * R, f.x + Math.cos(head) * R, f.y + Math.sin(head) * R);
          lg.addColorStop(0, 'rgba(255,60,60,0)');
          lg.addColorStop(1, f.accent);
          ctx.strokeStyle = lg;
          ctx.lineWidth = 15 * S;
          ctx.beginPath(); ctx.arc(f.x, f.y, R, tail, head); ctx.stroke();
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 3;
          ctx.beginPath(); ctx.arc(f.x, f.y, R * 0.9, tail, head); ctx.stroke();
          // Blood droplets flung off the tip.
          ctx.fillStyle = f.color;
          for (let k = 0; k < 4; k++) {
            const aa = head + 0.25 + k * 0.16;
            const rr = R * (1.05 + k * 0.12) * (0.7 + 0.3 * e);
            ctx.globalAlpha = fade * (0.8 - k * 0.12);
            ctx.beginPath(); ctx.arc(f.x + Math.cos(aa) * rr, f.y + Math.sin(aa) * rr, 4.5 - k * 0.7, 0, 6.283); ctx.fill();
          }
          break;
        }
        case 'cleave': {
          // Straight glowing trench smear sliced deep along the attack direction.
          const e = Math.min(1, f.t / Math.max(0.001, f.life * 0.45));
          const len = 75 * S * e;
          const dx = Math.cos(f.angle), dy = Math.sin(f.angle);
          const nx = -dy, ny = dx;
          ctx.globalAlpha = 0.85 * fade;
          const lg = ctx.createLinearGradient(f.x, f.y, f.x + dx * len, f.y + dy * len);
          lg.addColorStop(0, '#ffffff');
          lg.addColorStop(0.4, f.color);
          lg.addColorStop(1, f.accent);
          ctx.strokeStyle = lg;
          ctx.lineWidth = 26 * fade + 5;
          ctx.beginPath(); ctx.moveTo(f.x - dx * 12, f.y - dy * 12); ctx.lineTo(f.x + dx * len, f.y + dy * len); ctx.stroke();
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 4;
          ctx.beginPath(); ctx.moveTo(f.x, f.y); ctx.lineTo(f.x + dx * len * 0.95, f.y + dy * len * 0.95); ctx.stroke();
          // Crescent edge sparks along the trench.
          ctx.strokeStyle = f.accent;
          ctx.lineWidth = 2.4;
          for (let k = 1; k <= 4; k++) {
            const tpos = (k / 5) * len;
            const sideK = k % 2 === 0 ? 1 : -1;
            ctx.beginPath();
            ctx.moveTo(f.x + dx * tpos + nx * sideK * 6, f.y + dy * tpos + ny * sideK * 6);
            ctx.lineTo(f.x + dx * tpos + nx * sideK * 24 * fade, f.y + dy * tpos + ny * sideK * 24 * fade);
            ctx.stroke();
          }
          break;
        }
        case 'beamCharge': {
          // Converging charge rings on the emitter, then a flash.
          const e = clamp(f.t / Math.max(0.001, f.life), 0, 1);
          const R = 42 * (1 - e) + 8;
          ctx.globalAlpha = 0.9;
          for (let k = 0; k < 3; k++) {
            ctx.strokeStyle = k === 1 ? '#ffffff' : f.color;
            ctx.lineWidth = 4;
            ctx.beginPath(); ctx.arc(f.x, f.y, Math.max(2, R - k * 9), 0, 6.283); ctx.stroke();
          }
          ctx.fillStyle = `rgba(255,255,255,${0.35 + 0.6 * e})`;
          ctx.beginPath(); ctx.arc(f.x, f.y, 4 + 7 * e, 0, 6.283); ctx.fill();
          break;
        }
        case 'muzzle': {
          const e = 1 - fade;
          const R = (16 + 34 * e) * S;
          const a = f.angle;
          ctx.globalAlpha = fade;
          const g = ctx.createRadialGradient(f.x, f.y, 1, f.x, f.y, R);
          g.addColorStop(0, '#ffffff'); g.addColorStop(0.45, f.color); g.addColorStop(1, 'rgba(255,255,255,0)');
          ctx.fillStyle = g;
          ctx.beginPath(); ctx.arc(f.x, f.y, R, 0, 6.283); ctx.fill();
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 3.5;
          for (let k = -2; k <= 2; k++) {
            const aa = a + k * 0.3;
            ctx.beginPath();
            ctx.moveTo(f.x + Math.cos(aa) * 8, f.y + Math.sin(aa) * 8);
            ctx.lineTo(f.x + Math.cos(aa) * R * (1.25 - Math.abs(k) * 0.15), f.y + Math.sin(aa) * R * (1.25 - Math.abs(k) * 0.15));
            ctx.stroke();
          }
          break;
        }
        case 'split': {
          const e = 1 - fade;
          const R = (8 + 46 * e) * S;
          ctx.globalAlpha = 0.9 * fade;
          ctx.fillStyle = f.color;
          ctx.globalAlpha = 0.35 * fade;
          ctx.beginPath(); ctx.arc(f.x, f.y, R * 0.7, 0, 6.283); ctx.fill();
          ctx.globalAlpha = 0.95 * fade;
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 5;
          ctx.beginPath(); ctx.arc(f.x, f.y, R, 0, 6.283); ctx.stroke();
          ctx.strokeStyle = f.color;
          ctx.lineWidth = 10 * fade;
          ctx.beginPath(); ctx.arc(f.x, f.y, R * 1.15, 0, 6.283); ctx.stroke();
          // Two daughter cells pinching apart.
          const sep = 14 * e * S;
          for (const sgn of [-1, 1]) {
            ctx.fillStyle = f.color;
            ctx.globalAlpha = 0.85 * fade;
            ctx.beginPath(); ctx.ellipse(f.x + sgn * sep, f.y - sep * 0.4, 11 * e, 9 * e, sgn * 0.4, 0, 6.283); ctx.fill();
            ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2.5;
            ctx.beginPath(); ctx.arc(f.x + sgn * sep - 3 * sgn, f.y - sep * 0.4 - 3, 2.6, 0, 6.283); ctx.stroke();
          }
          break;
        }
        case 'gong': {
          const e = 1 - fade;
          const R = 24 + 72 * e;
          ctx.save();
          ctx.translate(f.x, f.y);
          ctx.rotate(f.angle);
          ctx.globalAlpha = fade;
          ctx.strokeStyle = f.color;
          ctx.shadowColor = f.color;
          ctx.shadowBlur = 0;
          ctx.lineWidth = 6;
          ctx.beginPath();
          for (let k = 0; k <= 6; k++) {
            const a = (k * Math.PI) / 3;
            const px = Math.cos(a) * R, py = Math.sin(a) * R * 0.8;
            if (k === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
          }
          ctx.closePath(); ctx.stroke();
          ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2.5;
          ctx.beginPath();
          for (let k = 0; k <= 6; k++) {
            const a = (k * Math.PI) / 3;
            const px = Math.cos(a) * R * 0.55, py = Math.sin(a) * R * 0.55 * 0.8;
            if (k === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
          }
          ctx.closePath(); ctx.stroke();
          ctx.restore();
          break;
        }
        case 'shieldWave': {
          // Wide glowing cyan hex energy wall shoved across the frontline.
          const e = 1 - fade;
          const reach = 28 + 78 * e;
          const dx = Math.cos(f.angle), dy = Math.sin(f.angle);
          const nx = -dy, ny = dx;
          const span = 4.2; // half-width in tiles
          const tw = engine.territory.tileW;
          const half = tw * span;
          const segs = 9;
          ctx.save();
          ctx.globalAlpha = 0.9 * fade;
          ctx.strokeStyle = f.color;
          ctx.shadowColor = f.color;
          ctx.shadowBlur = 0;
          ctx.lineWidth = 10 * fade + 3;
          ctx.beginPath();
          for (let k = 0; k <= segs; k++) {
            const off = -half + (2 * half * k) / segs;
            const bulge = (1 - Math.pow((off / half), 2)) * reach * 0.4;
            const px = f.x + nx * off + dx * (reach + bulge);
            const py = f.y + ny * off + dy * (reach + bulge);
            if (k === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
          }
          ctx.stroke();
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 3;
          ctx.stroke();
          // Hexagon cells along the wall.
          ctx.fillStyle = 'rgba(103,232,249,0.28)';
          ctx.lineWidth = 2;
          for (let k = 0; k < segs; k++) {
            const off = -half + (2 * half * (k + 0.5)) / segs;
            const bulge = (1 - Math.pow((off / half), 2)) * reach * 0.4;
            const px = f.x + nx * off + dx * (reach + bulge);
            const py = f.y + ny * off + dy * (reach + bulge);
            ctx.beginPath();
            for (let h = 0; h <= 6; h++) {
              const a = f.angle + (h * Math.PI) / 3;
              const hx = px + Math.cos(a) * 13, hy = py + Math.sin(a) * 13;
              if (h === 0) ctx.moveTo(hx, hy); else ctx.lineTo(hx, hy);
            }
            ctx.closePath(); ctx.fill(); ctx.stroke();
          }
          ctx.restore();
          break;
        }
        case 'venom': {
          // Emerald acid splash: droplets arc outward + bubbling pool.
          const e = 1 - fade;
          const R = (28 + 16 * S) * e;
          ctx.globalAlpha = 0.55 * fade;
          const g = ctx.createRadialGradient(f.x, f.y, 2, f.x, f.y, R);
          g.addColorStop(0, 'rgba(190,242,100,0.8)');
          g.addColorStop(1, 'rgba(132,204,22,0)');
          ctx.fillStyle = g;
          ctx.beginPath(); ctx.arc(f.x, f.y, R, 0, 6.283); ctx.fill();
          for (let k = 0; k < 9; k++) {
            const a = f.angle + (k - 4) * 0.35 + Math.sin(k * 9.1) * 0.1;
            const rr = (14 + 46 * e) * S * (0.7 + (k % 3) * 0.18);
            const px = f.x + Math.cos(a) * rr;
            const py = f.y + Math.sin(a) * rr - Math.sin(e * Math.PI) * 14;
            ctx.globalAlpha = fade * 0.95;
            ctx.fillStyle = k % 2 === 0 ? '#bef264' : '#65a30d';
            ctx.beginPath(); ctx.arc(px, py, 5.5 - (k % 3) * 1.1, 0, 6.283); ctx.fill();
          }
          // Bubble rings.
          ctx.strokeStyle = '#ecfccb'; ctx.lineWidth = 2;
          ctx.globalAlpha = 0.7 * fade;
          for (let k = 0; k < 3; k++) {
            const rr = 10 + ((k + e * 2) % 3) * 12;
            ctx.beginPath(); ctx.arc(f.x + (k - 1) * 10, f.y + (k - 1) * 5, rr, 0, 6.283); ctx.stroke();
          }
          break;
        }
        case 'flurry': {
          // Blistering 0.2 s crisscross of twin-blade mini-slashes.
          const count = Math.max(2, Math.min(10, f.value || 4));
          const e = 1 - fade;
          ctx.globalAlpha = 0.95 * fade;
          for (let k = 0; k < count; k++) {
            const ang = f.angle + (k % 2 === 0 ? 1 : -1) * (0.5 + (k % 3) * 0.3) + k * 0.12;
            const len = 30 + (k % 3) * 15;
            const ox = f.x + Math.cos(k * 2.3) * 20 * f.size * (0.5 + e);
            const oy = f.y + Math.sin(k * 2.3) * 20 * f.size * (0.5 + e);
            const dx = Math.cos(ang) * len, dy = Math.sin(ang) * len;
            ctx.strokeStyle = k % 3 === 0 ? '#ffffff' : '#67e8f9';
            ctx.lineWidth = k % 3 === 0 ? 3 : 6.5 * fade + 1;
            ctx.shadowColor = '#22d3ee';
            ctx.shadowBlur = 0;
            ctx.beginPath(); ctx.moveTo(ox - dx, oy - dy); ctx.lineTo(ox + dx, oy + dy); ctx.stroke();
          }
          ctx.restore();
          ctx.save();
          break;
        }
        case 'lightning': {
          // Jagged blue-and-red lightning arc from fighter to impact (or radial rip).
          ctx.globalAlpha = 0.95 * fade;
          const bolts = 2;
          const fromX = f.x, fromY = f.y;
          const rip = Math.hypot(f.tx - f.x, f.ty - f.y) < 2;
          for (let b = 0; b < bolts; b++) {
            ctx.strokeStyle = b === 0 ? f.color : f.accent;
            ctx.shadowColor = b === 0 ? f.color : f.accent;
            ctx.shadowBlur = 0;
            ctx.lineWidth = b === 0 ? 6.5 : 3;
            const segs = rip ? 8 : 7;
            ctx.beginPath();
            for (let k = 0; k <= segs; k++) {
              const tt = k / segs;
              let px: number, py: number;
              if (rip) {
                const a = (k / segs) * Math.PI * 2 + f.uid * 0.7 + b * 0.5;
                const rr = 26 + 12 * Math.max(1, f.value) * (0.75 + (k % 2) * 0.3);
                px = fromX + Math.cos(a) * rr;
                py = fromY + Math.sin(a) * rr;
              } else {
                const jitter = k === 0 || k === segs ? 0 : (Math.sin(k * 19.7 + f.uid * 3.1 + b * 5.3 + time * 40) * 22 * (0.4 + 0.6 * (1 - fade)));
                px = fromX + (f.tx - fromX) * tt - (f.ty - fromY) * 0.001 * jitter + (f.tx - fromX) * 0.0 + jitter * -(f.ty - fromY) / (Math.hypot(f.tx - fromX, f.ty - fromY) || 1);
                py = fromY + (f.ty - fromY) * tt + jitter * (f.tx - fromX) / (Math.hypot(f.tx - fromX, f.ty - fromY) || 1);
              }
              if (k === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
            }
            ctx.stroke();
          }
          ctx.fillStyle = '#ffffff';
          ctx.beginPath(); ctx.arc(f.tx, f.ty, 6 * fade + 2, 0, 6.283); ctx.fill();
          break;
        }
        case 'hijack': {
          const e = 1 - fade;
          const R = 20 + 44 * e;
          ctx.globalAlpha = 0.9 * fade;
          ctx.strokeStyle = f.color;
          ctx.shadowColor = f.color;
          ctx.shadowBlur = 0;
          ctx.lineWidth = 6 * fade + 2;
          ctx.beginPath(); ctx.arc(f.x, f.y, R, 0, 6.283); ctx.stroke();
          ctx.strokeStyle = f.accent; ctx.lineWidth = 2.5;
          for (let k = 0; k < 3; k++) {
            const a = k * 2.1 + e * 2.4;
            ctx.beginPath();
            ctx.moveTo(f.x + Math.cos(a) * 8, f.y + Math.sin(a) * 8);
            ctx.lineTo(f.x + Math.cos(a + 0.5) * R * 0.6, f.y + Math.sin(a + 0.5) * R * 0.6);
            ctx.lineTo(f.x + Math.cos(a + 0.35) * R, f.y + Math.sin(a + 0.35) * R);
            ctx.stroke();
          }
          break;
        }
        case 'arrowFire': {
          const count = Math.max(1, Math.min(12, f.value || 1));
          const spread = Math.min(1.5, 0.22 * count);
          ctx.globalAlpha = 0.95 * fade;
          for (let k = 0; k < count; k++) {
            const off = count === 1 ? 0 : -spread + (2 * spread * k) / (count - 1);
            const a = f.angle + off;
            const r0 = 10, r1 = (20 + 26 * (1 - fade) + (k % 2) * 4) * S;
            ctx.strokeStyle = k % 2 === 0 ? '#fff7cc' : f.color;
            ctx.lineWidth = 4;
            ctx.shadowColor = f.color;
            ctx.shadowBlur = 0;
            ctx.beginPath();
            ctx.moveTo(f.x + Math.cos(a) * r0, f.y + Math.sin(a) * r0);
            ctx.lineTo(f.x + Math.cos(a) * r1, f.y + Math.sin(a) * r1);
            ctx.stroke();
          }
          break;
        }
        case 'glaiveCatch': {
          const e = 1 - fade;
          const R = 14 + 38 * e;
          ctx.globalAlpha = 0.95 * fade;
          ctx.strokeStyle = f.color;
          ctx.lineWidth = 5 * fade + 1.5;
          ctx.beginPath(); ctx.arc(f.x, f.y, R, 0, 6.283); ctx.stroke();
          ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2;
          ctx.beginPath(); ctx.arc(f.x, f.y, R * 0.6, 0, 6.283); ctx.stroke();
          ctx.fillStyle = `rgba(255,247,204,${0.8 * fade})`;
          ctx.beginPath(); ctx.arc(f.x, f.y, 5 + 6 * e, 0, 6.283); ctx.fill();
          break;
        }
        case 'morph': {
          // Iridescent prism star-dice + holographic morph ring.
          const e = 1 - fade;
          const R = 30 + 46 * e;
          ctx.save();
          ctx.translate(f.x, f.y - 30 * e);
          ctx.globalAlpha = fade;
          const hues = ['#ff4d8d', '#ffd23f', '#3df5ff', '#9b5cff', '#4dff88'];
          ctx.strokeStyle = hues[Math.floor(f.t * 20) % hues.length];
          ctx.shadowColor = ctx.strokeStyle as string;
          ctx.shadowBlur = 0;
          ctx.lineWidth = 5;
          // Morph ring.
          ctx.beginPath(); ctx.arc(0, 0, R, 0, 6.283); ctx.stroke();
          ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2;
          ctx.beginPath(); ctx.arc(0, 0, R * 0.8, 0, 6.283); ctx.stroke();
          // Star-dice (two rotating triangles).
          const rot = f.t * 9 + f.uid;
          for (const sgn of [1, -1]) {
            ctx.strokeStyle = hues[(Math.floor(f.t * 24) + (sgn > 0 ? 0 : 2)) % hues.length];
            ctx.lineWidth = 4;
            ctx.beginPath();
            for (let k = 0; k <= 3; k++) {
              const a = rot * sgn + (k * Math.PI * 2) / 3;
              const rr = 20 * S;
              if (k === 0) ctx.moveTo(Math.cos(a) * rr, Math.sin(a) * rr);
              else ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
            }
            ctx.closePath(); ctx.stroke();
          }
          ctx.fillStyle = '#ffffff';
          ctx.beginPath(); ctx.arc(0, 0, 4, 0, 6.283); ctx.fill();
          ctx.restore();
          break;
        }
        case 'batBite': {
          const e = 1 - fade;
          const R = 12 + 34 * e;
          ctx.globalAlpha = 0.85 * fade;
          const g = ctx.createRadialGradient(f.x, f.y, 1, f.x, f.y, R);
          g.addColorStop(0, f.accent);
          g.addColorStop(0.4, f.color);
          g.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.fillStyle = g;
          ctx.beginPath(); ctx.arc(f.x, f.y, R, 0, 6.283); ctx.fill();
          ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2.5; ctx.globalAlpha = 0.85 * fade;
          for (let k = 0; k < 3; k++) {
            const a = f.angle + (k * 2.094);
            ctx.beginPath();
            ctx.moveTo(f.x, f.y);
            ctx.lineTo(f.x + Math.cos(a) * R, f.y + Math.sin(a) * R);
            ctx.stroke();
          }
          break;
        }
        case 'spark':
        default: {
          const e = 1 - fade;
          const R = 10 + 28 * e * S;
          ctx.globalAlpha = fade;
          ctx.fillStyle = '#ffffff';
          ctx.beginPath(); ctx.arc(f.x, f.y, 5 * fade + 1.5, 0, 6.283); ctx.fill();
          ctx.strokeStyle = f.accent;
          ctx.lineWidth = 3;
          for (let k = 0; k < 4; k++) {
            const a = f.angle + (k * Math.PI) / 2 + 0.4;
            ctx.beginPath();
            ctx.moveTo(f.x + Math.cos(a) * R * 0.3, f.y + Math.sin(a) * R * 0.3);
            ctx.lineTo(f.x + Math.cos(a) * R, f.y + Math.sin(a) * R);
            ctx.stroke();
          }
          ctx.fillStyle = f.color;
          ctx.globalAlpha = fade * 0.6;
          ctx.beginPath(); ctx.arc(f.x, f.y, R * 0.5, 0, 6.283); ctx.fill();
          break;
        }
      }
    }
    ctx.restore();
  }

  private drawTerritoryGrid(ctx: CanvasRenderingContext2D, engine: MatchEngine, time: number): void {
    const t = engine.territory;
    const a = engine.arena;
    const tw = t.tileW;
    const th = t.tileH;
    const cols = t.cols;
    const rows = t.rows;
    const colors = engine.sideColors;
    const accents = engine.sideAccents;
    const sprites: Array<CanvasImageSource | null> = [];
    for (let i = 0; i < 3; i++) {
      sprites.push(this.tileCache.getSprite(tw, th, colors[i] ?? '#333333', accents[i] ?? '#ffffff'));
    }
    const col = (o: number) => colors[o] ?? '#333333';
    const acc = (o: number) => accents[o] ?? '#ffffff';

    ctx.save();
    roundRectPath(ctx, a.x, a.y, a.w, a.h, 24);
    ctx.clip();

    // Base pass: steady cached 2.5D tiles for every side.
    const animated: number[] = [];
    for (let r = 0; r < rows; r++) {
      const ty = a.y + r * th;
      for (let c = 0; c < cols; c++) {
        const idx = r * cols + c;
        const flip = t.flipTimers[idx];
        if (flip > 0.002) {
          animated.push(idx);
          continue;
        }
        const owner = Math.min(2, t.owners[idx]);
        const tx = a.x + c * tw;
        const sp = sprites[owner];
        if (sp) ctx.drawImage(sp, tx, ty, tw, th);
        else drawBeveledTile(ctx, tx, ty, tw, th, col(owner), acc(owner));

        // Poison contagion: pulsing neon-green overlay + rising bubbles.
        if (t.infected[idx]) {
          const pulse = 0.5 + 0.5 * Math.sin(time * 7 + idx * 0.73);
          ctx.fillStyle = `rgba(132, 204, 22, ${0.22 + 0.32 * pulse})`;
          ctx.fillRect(tx + 1, ty + 1, tw - 2, th - 2);
          ctx.strokeStyle = `rgba(236, 252, 203, ${0.35 + 0.5 * pulse})`;
          ctx.lineWidth = 1.6;
          ctx.strokeRect(tx + 2.5, ty + 2.5, tw - 5, th - 5);
          const bx = tx + tw * (0.3 + 0.4 * ((idx * 37 + Math.floor(time * 2)) % 10) / 10);
          const by = ty + th * (0.65 - 0.35 * ((time * 0.9 + idx * 0.17) % 1));
          ctx.fillStyle = `rgba(236, 252, 203, ${0.55 + 0.35 * pulse})`;
          ctx.beginPath(); ctx.arc(bx, by, 2.2 + pulse * 1.2, 0, 6.283); ctx.fill();
        }

        // Shield armor: glowing blue hex-rune rim (brighter with 2 armor points).
        const arm = t.armor[idx];
        if (arm > 0) {
          const pulse = 0.6 + 0.4 * Math.sin(time * 5 + idx * 0.5);
          const cx = tx + tw / 2;
          const cy = ty + th / 2;
          const hr = Math.min(tw, th) * (arm >= 2 ? 0.4 : 0.31);
          ctx.save();
          ctx.globalAlpha = (arm >= 2 ? 0.95 : 0.65) * pulse;
          ctx.strokeStyle = '#67e8f9';
          ctx.shadowColor = '#22d3ee';
          ctx.shadowBlur = 0;
          ctx.lineWidth = arm >= 2 ? 2.6 : 1.8;
          ctx.beginPath();
          for (let k = 0; k <= 6; k++) {
            const ang = (k * Math.PI) / 3 + Math.PI / 6;
            const hx = cx + Math.cos(ang) * hr;
            const hy = cy + Math.sin(ang) * hr;
            if (k === 0) ctx.moveTo(hx, hy); else ctx.lineTo(hx, hy);
          }
          ctx.closePath();
          ctx.stroke();
          if (arm >= 2) {
            ctx.beginPath();
            ctx.moveTo(cx, cy - hr * 0.5);
            ctx.lineTo(cx, cy + hr * 0.5);
            ctx.moveTo(cx - hr * 0.42, cy);
            ctx.lineTo(cx + hr * 0.42, cy);
            ctx.stroke();
          }
          ctx.restore();
        }
      }
    }

    // Pop pass: mid-flip tiles pop 0.35 → 1.12 → 1.0 with a white flash + ripple (130 ms).
    for (let i = 0; i < animated.length; i++) {
      const idx = animated[i];
      const r = (idx / cols) | 0;
      const c = idx % cols;
      const tx = a.x + c * tw;
      const ty = a.y + r * th;
      const owner = Math.min(2, t.owners[idx]);
      const u = Math.min(1, Math.max(0, 1 - t.flipTimers[idx] / 0.13));
      const scale = u < 0.4 ? 1 - (u / 0.4) * 0.65 : u < 0.75 ? 0.35 + ((u - 0.4) / 0.35) * 0.77 : 1.12 - ((u - 0.75) / 0.25) * 0.12;
      const flash = 1 - u;
      // Shockwave ripple ring expanding past the tile footprint.
      const cx = tx + tw / 2;
      const cy = ty + th / 2;
      ctx.save();
      ctx.globalAlpha = flash * 0.85;
      ctx.strokeStyle = acc(owner);
      ctx.lineWidth = 3.5 * flash + 1;
      ctx.beginPath();
      ctx.arc(cx, cy, 8 + 34 * u, 0, 6.283);
      ctx.stroke();
      ctx.restore();
      const sp = sprites[owner];
      if (sp) {
        ctx.save();
        ctx.translate(cx, cy);
        ctx.scale(scale, scale);
        ctx.globalAlpha = 1;
        ctx.drawImage(sp, -tw / 2, -th / 2, tw, th);
        if (flash > 0.02) {
          ctx.fillStyle = `rgba(255,255,255,${flash * 0.8})`;
          ctx.fillRect(-tw / 2 + 2, -th / 2 + 2, tw - 4, th - 4);
        }
        ctx.restore();
      } else {
        drawBeveledTile(ctx, tx, ty, tw, th, col(owner), acc(owner), { scale, flash: Math.min(1, flash) });
      }
    }

    // Frontline: sharp glowing white contour tracing every boundary between opposing territories.
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (let pass = 0; pass < 2; pass++) {
      ctx.beginPath();
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const idx = r * cols + c;
          const o = t.owners[idx];
          const x = a.x + c * tw;
          const y = a.y + r * th;
          // Right neighbor differs → vertical segment.
          if (c < cols - 1) {
            const ro = t.owners[idx + 1];
            if (ro !== o) {
              // Split boundary between the two tiles for a crisp seam.
              const sx = x + tw;
              ctx.moveTo(sx, y);
              ctx.lineTo(sx, y + th);
            }
          }
          // Bottom neighbor differs → horizontal segment.
          if (r < rows - 1) {
            const bo = t.owners[idx + cols];
            if (bo !== o) {
              const sy = y + th;
              ctx.moveTo(x, sy);
              ctx.lineTo(x + tw, sy);
            }
          }
        }
      }
      if (pass === 0) {
        ctx.strokeStyle = 'rgba(255,255,255,0.22)';
        ctx.lineWidth = 16;
        ctx.shadowColor = '#ffffff';
        ctx.shadowBlur = 26;
      } else {
        ctx.strokeStyle = 'rgba(255,255,255,0.45)';
        ctx.lineWidth = 8;
        ctx.shadowColor = '#ffffff';
        ctx.shadowBlur = 0;
      }
      ctx.stroke();
    }
    // Crisp pure-white core line with gentle energy pulse.
    ctx.shadowColor = '#ffffff';
    ctx.shadowBlur = 8;
    ctx.strokeStyle = `rgba(255,255,255,${0.9 + 0.1 * Math.sin(time * 6)})`;
    ctx.lineWidth = 3.4;
    ctx.stroke();
    ctx.restore();

    // Bubbling Toxic/Acid Pools left by Poison & Overclocked trails.
    for (const pool of t.toxicPools) {
      const fade = Math.min(1, pool.life / 0.6);
      const pulse = 0.85 + 0.15 * Math.sin(time * 8 + pool.id);
      ctx.save();
      ctx.globalAlpha = fade * 0.72;
      const rg = ctx.createRadialGradient(pool.x, pool.y, 4, pool.x, pool.y, pool.radius * pulse);
      rg.addColorStop(0, 'rgba(190, 242, 100, 0.88)');
      rg.addColorStop(0.65, 'rgba(132, 204, 22, 0.5)');
      rg.addColorStop(1, 'rgba(132, 204, 22, 0)');
      ctx.fillStyle = rg;
      ctx.beginPath();
      ctx.arc(pool.x, pool.y, pool.radius * pulse, 0, Math.PI * 2);
      ctx.fill();
      for (let k = 0; k < 3; k++) {
        const ba = pool.id * 1.7 + k * 2.1 + time * 1.8;
        const br = pool.radius * (0.25 + ((k * 0.23 + time * 0.4) % 0.5));
        ctx.fillStyle = '#ecfccb';
        ctx.beginPath();
        ctx.arc(pool.x + Math.cos(ba) * br, pool.y + Math.sin(ba) * br, 3.5, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // In-grid Power-Up Tiles (unused in V3 but safe if present).
    for (const pt of t.powerTiles) {
      const tx = a.x + pt.col * tw;
      const ty = a.y + pt.row * th;
      drawPowerTile(ctx, tx, ty, tw, th, pt.kind, time);
    }

    ctx.restore();
  }

  private drawTelegraph(
    ctx: CanvasRenderingContext2D,
    b: MatchEngine['bodies'][number],
    time: number,
  ): void {
    if (!b.alive) return;
    if (b.telegraphRatio <= 0.02 && !b.aiLocked && b.overclockTimer <= 0) return;

    ctx.save();
    if (b.overclockTimer > 0) {
      const pulse = 0.55 + 0.45 * Math.sin(time * 16);
      ctx.strokeStyle = rgbaHex('#38bdf8', 0.42 + pulse * 0.35);
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.radius + 13 + pulse * 4, 0, Math.PI * 2);
      ctx.stroke();
    }

    const strength = Math.max(b.telegraphRatio, b.aiLocked ? 0.85 : 0);
    if (strength > 0.02) {
      const dir = b.angle;
      const len = b.radius + 54 + strength * 76;
      const x1 = b.x + Math.cos(dir) * (b.radius + 6);
      const y1 = b.y + Math.sin(dir) * (b.radius + 6);
      const x2 = b.x + Math.cos(dir) * len;
      const y2 = b.y + Math.sin(dir) * len;

      ctx.globalAlpha = Math.min(0.85, 0.28 + strength * 0.55);
      ctx.strokeStyle = b.aiLocked ? '#38bdf8' : b.accent;
      ctx.lineWidth = 4.5;
      ctx.lineCap = 'round';
      ctx.setLineDash([12, 9]);
      ctx.lineDashOffset = -time * 140;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();

      // Aim chevron tip.
      ctx.setLineDash([]);
      ctx.fillStyle = b.aiLocked ? '#38bdf8' : '#ffcf3f';
      ctx.beginPath();
      const head = 11;
      ctx.moveTo(x2 + Math.cos(dir) * head, y2 + Math.sin(dir) * head);
      ctx.lineTo(x2 + Math.cos(dir + 2.4) * head, y2 + Math.sin(dir + 2.4) * head);
      ctx.lineTo(x2 + Math.cos(dir - 2.4) * head, y2 + Math.sin(dir - 2.4) * head);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }
}
