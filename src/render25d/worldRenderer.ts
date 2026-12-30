import { VIEW } from '../config/layout';
import type { ArenaTheme } from '../fighters/types';
import type { MatchEngine } from '../physics/engine';
import { clamp } from '../physics/rng';
import { ArenaArt } from './arenas';
import { CAMERA_CENTER, Camera } from './camera';
import { JuiceSystem } from './juice';
import { drawBeam, drawCrate, drawFighter, drawPillar, drawProjectile } from './spriteStack';

export interface CameraFocus {
  /** Centered intro push (1.03x → 1.05x) behind the intro cards. */
  intro?: boolean;
  /** Seconds into the intro; drives the slow centered push-in. */
  introT?: number;
  /** Extra zoom from clutch / power-drop / Last Stand micro zooms (clamped to +0.08). */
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

  updateCamera(engine: MatchEngine, _dt: number, focus: CameraFocus = {}): void {
    // V2: camera is locked to the arena center (540, 895) and only micro-zooms 1.00 → 1.08.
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
    // Pass dt via the parameter name shadow (kept for API compatibility).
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
