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
  boardX: number; boardY: number;
  boardW: number; boardH: number;
  cols: number; rows: number;
  cellSize: number;
  cellW: number; cellH: number;
}
// One shared cell size for every player count; 3p/4p boards grow by cols/rows.
export const ARENA_CELL = 57;
export const ARENA_GRID: ArenaGridLayout = {
  boardX: (VIEW.W - 18 * ARENA_CELL) / 2, boardY: 225,
  boardW: 18 * ARENA_CELL, boardH: 26 * ARENA_CELL,
  cols: 18, rows: 26, cellSize: ARENA_CELL, cellW: ARENA_CELL, cellH: ARENA_CELL,
};
/** Compatibility bounds, derived from the grid (never an independent rect). */
export const ARENA = {
  x: ARENA_GRID.boardX, y: ARENA_GRID.boardY,
  w: ARENA_GRID.boardW, h: ARENA_GRID.boardH,
};

/** Shorts / Reels safe zone: keep captions above bottom 22% and left of right 14%. */
export const SAFE = {
  left: 56,
  right: 902,
  top: 64,
  bottom: 1480,
  safeBottom: 1920 * 0.78,
  safeRight: 1080 * 0.86,
} as const;

/** Director timings: 5.0s animated intro, upgraded 3.8s Knockout finale,
 * dynamic 3.8s leaderboard with live rank climb + comment-bait callout. */
export const DIRECTOR = {
  INTRO_SECONDS: 5.0,
  KO_SLOWMO_SECONDS: 3.8,
  OUTRO_SECONDS: 3.8,
  LEADERBOARD_ENTER_SECONDS: 0.42,
  COMMENT_BAIT_SECONDS: 1.45,
  /** Lock-In begins at t=80s (1:20); Final Count begins at t=145s (2:25). */
  OVERTIME_SECONDS: 80,
  SUDDEN_DEATH_SECONDS: 145,
} as const;

export const ARENA_SURGE = { INTERVAL:30, DURATION:5, WARNING:1.5, FADE:0.25 } as const;
