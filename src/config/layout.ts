/**
 * Logical design space is always 1080 x 1920 (9:16). The canvas backing store
 * uses this resolution for both the interactive app and the MP4 exporter, so
 * every coordinate in the engine, camera and overlays is deterministic.
 */
export const VIEW = { W: 1080, H: 1920, FPS: 60, DT: 1 / 60 } as const;
/** Fixed physics timestep (1/60 s). */
export const DT = 1 / 60;

/**
 * Single logical grid for the simulation, board cache and world projection.
 * Resizing the viewport changes only the canvas transform; the match's
 * collision coordinates and cell identities remain invariant.
 */
export interface ArenaGridLayout {
  readonly boardX: number; readonly boardY: number;
  readonly boardW: number; readonly boardH: number;
  readonly cols: number; readonly rows: number;
  readonly cellSize: number;
  readonly cellW: number; readonly cellH: number;
}
const cols = 18, rows = 26;
const cell = Math.min(1026 / cols, 1482 / rows);
export const ARENA_GRID: ArenaGridLayout = Object.freeze({
  boardX: (VIEW.W - cols * cell) / 2, boardY: 225,
  boardW: cols * cell, boardH: rows * cell,
  cols, rows, cellSize:cell, cellW: cell, cellH: cell,
});
/** Compatibility bounds, derived from the grid (never an independent rect). */
export const ARENA = Object.freeze({
  x: ARENA_GRID.boardX, y: ARENA_GRID.boardY,
  w: ARENA_GRID.boardW, h: ARENA_GRID.boardH,
});

/** Shorts / Reels safe zone: keep captions above bottom 22% and left of right 14%. */
export const SAFE = {
  left: 56,
  right: 902,
  top: 64,
  bottom: 1480,
  safeBottom: 1920 * 0.78,
  safeRight: 1080 * 0.86,
} as const;

/** Intro / outro timings from the V3 Shorts director spec (9.5s total Phase C). */
export const DIRECTOR = {
  INTRO_SECONDS: 2.5,
  KO_SLOWMO_SECONDS: 2.2,
  OUTRO_SECONDS: 7.3,
  LEADERBOARD_ENTER_SECONDS: 0.4,
  COMMENT_BAIT_SECONDS: 4.3,
  /** Lock-In begins at t=75s; Final Count begins at t=110s. */
  OVERTIME_SECONDS: 75,
  SUDDEN_DEATH_SECONDS: 110,
} as const;

export const ARENA_SURGE = { INTERVAL:30, DURATION:5, WARNING:1.5, FADE:0.25 } as const;
