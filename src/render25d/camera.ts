import { VIEW } from '../config/layout';
import { clamp, damp } from '../physics/rng';

/**
 * V2 director camera: always centered on the arena (x=540, y=895) with a
 * clamped 1.00 → 1.08 micro-zoom, so the arena, walls and HUD stay centered
 * on every phone aspect ratio. Shake is added around the centered frame.
 */
export const CAMERA_CENTER = { x: 540, y: 960 } as const;
export const CAMERA_ZOOM_MIN = 0.5;
export const CAMERA_ZOOM_MAX = 1.012;

export class Camera {
  x: number = CAMERA_CENTER.x;
  y: number = CAMERA_CENTER.y;
  zoom = 1.0;
  targetX: number = CAMERA_CENTER.x;
  targetY: number = CAMERA_CENTER.y;
  targetZoom = 1.0;
  /** Smoothing rate per second (higher = snappier). */
  posLambda = 6.5;
  zoomLambda = 8.0;

  shakeX = 0;
  shakeY = 0;
  private shakeSeed = 1;

  setTarget(x: number, y: number, zoom: number): void {
    // The dynamic board can be larger than the viewport; pan to its center and
    // allow zooming out to fit all fighters.
    this.targetX = x;
    this.targetY = y;
    this.targetZoom = clamp(zoom, CAMERA_ZOOM_MIN, CAMERA_ZOOM_MAX);
  }

  snap(x: number, y: number, zoom: number): void {
    this.setTarget(x, y, zoom);
    this.x = this.targetX;
    this.y = this.targetY;
    this.zoom = this.targetZoom;
  }

  update(dt: number, shakeTrauma: number, seed: number): void {
    this.x = damp(this.x, this.targetX, this.posLambda, dt);
    this.y = damp(this.y, this.targetY, this.posLambda, dt);
    this.zoom = damp(this.zoom, this.targetZoom, this.zoomLambda, dt);
    if (shakeTrauma > 0.001) {
      this.shakeSeed = (seed + Math.floor(shakeTrauma * 100000)) | 0;
      const t = Math.min(1.4, shakeTrauma);
      const amp = 4 * t * t;
      this.shakeX = Math.sin(this.shakeSeed * 12.9898) * amp;
      this.shakeY = Math.cos(this.shakeSeed * 78.233) * amp;
    } else {
      this.shakeX = 0;
      this.shakeY = 0;
    }
  }

  /** Apply the world transform. Caller must ctx.save() before and restore() after. */
  apply(ctx: CanvasRenderingContext2D): void {
    ctx.translate(VIEW.W / 2 + this.shakeX, VIEW.H / 2 + this.shakeY);
    ctx.scale(this.zoom, this.zoom);
    ctx.translate(-this.x, -this.y);
  }

  worldToScreen(wx: number, wy: number): { x: number; y: number } {
    return {
      x: VIEW.W / 2 + this.shakeX + (wx - this.x) * this.zoom,
      y: VIEW.H / 2 + this.shakeY + (wy - this.y) * this.zoom,
    };
  }
}
