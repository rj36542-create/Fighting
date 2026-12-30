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
      this.arenaArt.drawClosingWalls(ctx, outer, engine.bounds, time);
    }

    // 4. Pillars (ricochet bumper crystals).
    for (const p of engine.pillars) drawPillar(ctx, p, time);

    // 5. Legacy crate compatibility (unused in V3 but safe if spawned).
    if (engine.crate && engine.crate.active) drawCrate(ctx, engine.crate, time);

    // 6. Directional telegraph lines & fighter bodies, sorted by y depth.
    const bodies = engine.bodies.filter((b) => b.alive).sort((p, q) => p.y - q.y);
    for (const b of bodies) this.drawTelegraph(ctx, b, time);
    for (const b of bodies) drawFighter(ctx, b, time);

    // 7. Projectiles (arrows, homing boomerangs).
    for (const p of engine.projectiles) drawProjectile(ctx, p, time);

    // 8. Laser beams (additive).
    for (const beam of engine.beams) drawBeam(ctx, beam);

    // 9. World-space juice (rings, shards, sparks, floating numbers).
    this.juice.drawWorld(ctx);

    ctx.restore();

    // 10. Screen-space flash.
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    this.juice.drawScreen(ctx, W, H);
    ctx.restore();
  }

  private drawTerritoryGrid(ctx: CanvasRenderingContext2D, engine: MatchEngine, time: number): void {
    const t = engine.territory;
    const a = engine.arena;
    const tw = t.tileW;
    const th = t.tileH;
    const cols = t.cols;
    const rows = t.rows;
    const s0Color = engine.sideColors[0];
    const s1Color = engine.sideColors[1];
    const s0Acc = engine.sideAccents[0];
    const s1Acc = engine.sideAccents[1];

    const sp0 = this.tileCache.getSprite(tw, th, s0Color, s0Acc);
    const sp1 = this.tileCache.getSprite(tw, th, s1Color, s1Acc);

    ctx.save();
    roundRectPath(ctx, a.x, a.y, a.w, a.h, 24);
    ctx.clip();

    // Base pass: steady cached 2.5D tiles.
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
        const owner = t.owners[idx];
        const tx = a.x + c * tw;
        const sp = owner === 0 ? sp0 : sp1;
        if (sp) {
          ctx.drawImage(sp, tx, ty, tw, th);
        } else {
          drawBeveledTile(ctx, tx, ty, tw, th, owner === 0 ? s0Color : s1Color, owner === 0 ? s0Acc : s1Acc);
        }
      }
    }

    // Pop pass: mid-flip beveled tiles scaling 1.0 -> 1.16 with white flash over neighbors.
    for (let i = 0; i < animated.length; i++) {
      const idx = animated[i];
      const r = (idx / cols) | 0;
      const c = idx % cols;
      const tx = a.x + c * tw;
      const ty = a.y + r * th;
      const owner = t.owners[idx];
      const u = Math.min(1, t.flipTimers[idx] / 0.24);
      const scale = 1 + 0.16 * Math.sin(u * Math.PI);
      drawBeveledTile(
        ctx,
        tx,
        ty,
        tw,
        th,
        owner === 0 ? s0Color : s1Color,
        owner === 0 ? s0Acc : s1Acc,
        { scale, flash: u },
      );
    }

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
      // Rising acid bubbles.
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

    // In-grid Power-Up Tiles (SURGE BOMB / NOVA CROSS / OVERCLOCK).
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
