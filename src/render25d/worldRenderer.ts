import { VIEW } from '../config/layout';
import type { ArenaTheme } from '../fighters/types';
import type { FighterBody, MatchEngine } from '../physics/engine';
import { clamp } from '../physics/rng';
import { ArenaArt } from './arenas';
import { Camera } from './camera';
import { JuiceSystem } from './juice';
import { drawBeam, drawCrate, drawFighter, drawPillar, drawProjectile } from './spriteStack';

export interface CameraFocus {
  /** Tight 1.45x intro push onto the two fighters. */
  intro?: boolean;
  /** Seconds into the intro; drives the slow push-in from 1.45x to 1.54x. */
  introT?: number;
  /** Extra zoom from clutch / power-drop micro zooms (up to +0.12). */
  zoomBias?: number;
  focusX?: number;
  focusY?: number;
  /** Smoothing rate override. */
  lambda?: number;
}

/**
 * Full 2.5D battle pass: cached tabletop arena → hazard / closing walls →
 * pillars → crate → fighters (painter-sorted, 7-layer pucks with grounded
 * shadows and orbiting weapons) → projectiles → beams → world-space juice.
 */
export class WorldRenderer {
  readonly camera = new Camera();
  readonly juice: JuiceSystem;
  readonly arenaArt: ArenaArt;
  readonly theme: ArenaTheme;
  private readonly seed: number;

  constructor(theme: ArenaTheme, seed: number) {
    this.theme = theme;
    this.seed = seed >>> 0;
    this.juice = new JuiceSystem(this.seed);
    this.arenaArt = new ArenaArt(theme, this.seed);
  }

  updateCamera(engine: MatchEngine, dt: number, focus: CameraFocus = {}): void {
    const a = engine.getPrimary(0);
    const b = engine.getPrimary(1);
    const zoomBias = focus.zoomBias ?? 0;
    let fx = VIEW.W / 2;
    let fy = 895;
    let zoom = 1.0 + zoomBias;

    if (focus.intro) {
      const pair = [a, b].filter((x): x is FighterBody => !!x);
      if (pair.length > 0) {
        fx = pair.reduce((s, p) => s + p.x, 0) / pair.length;
        fy = pair.reduce((s, p) => s + p.y, 0) / pair.length;
      }
      // Slow continuous push-in keeps the 4s intro alive while cards read.
      zoom = 1.45 + 0.09 * clamp((focus.introT ?? 0) / 4, 0, 1);
      fy += 14 * clamp((focus.introT ?? 0) / 4, 0, 1);
    } else if (focus.focusX !== undefined && focus.focusY !== undefined) {
      fx = focus.focusX;
      fy = focus.focusY;
    } else if (a && b && a.alive && b.alive) {
      fx = (a.x + b.x) / 2;
      fy = (a.y + b.y) / 2;
      // Pull back slightly when the duel stretches wide (never below 1.0).
      const dist = Math.hypot(a.x - b.x, a.y - b.y);
      zoom = clamp(1.0 + zoomBias - Math.max(0, dist - 640) / 2600, 1.0, 1.3);
    } else {
      const winnerSide = engine.winnerSide;
      const w = winnerSide === null ? null : (winnerSide === 0 ? a : b);
      if (w) {
        fx = w.x;
        fy = w.y;
      }
    }

    this.camera.posLambda = focus.lambda ?? 6.2;
    this.camera.zoomLambda = focus.intro ? 5.5 : focus.lambda ? 9 : 7.5;
    this.camera.setTarget(fx, fy, zoom);
    this.camera.update(dt, this.juice.shake, this.seed + Math.floor(engine.time * 60));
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

    // 2. Chaos hazards + Sudden Death closing walls.
    const outer = engine.arena;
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

    // 3. Pillars (ricochet bumper crystals).
    for (const p of engine.pillars) drawPillar(ctx, p, time);

    // 4. Mystery Power Crate.
    if (engine.crate && engine.crate.active) drawCrate(ctx, engine.crate, time);

    // 5. Fighters, sorted by depth (y) so lower pucks overlap upper ones.
    const bodies = engine.bodies.filter((b) => b.alive).sort((p, q) => p.y - q.y);
    for (const b of bodies) drawFighter(ctx, b, time);

    // 6. Projectiles (arrows, homing boomerangs).
    for (const p of engine.projectiles) drawProjectile(ctx, p, time);

    // 7. Laser beams (additive).
    for (const beam of engine.beams) drawBeam(ctx, beam);

    // 8. World-space juice (rings, shards, sparks, floating numbers).
    this.juice.drawWorld(ctx);

    ctx.restore();

    // 9. Screen-space flash.
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    this.juice.drawScreen(ctx, W, H);
    ctx.restore();
  }
}
