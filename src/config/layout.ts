/**
 * Logical design space is always 1080 x 1920 (9:16). The canvas backing store
 * uses this resolution for both the interactive app and the MP4 exporter, so
 * every coordinate in the engine, camera and overlays is deterministic.
 */
export const VIEW = { W: 1080, H: 1920, FPS: 60, DT: 1 / 60 } as const;
/** Fixed physics timestep (1/60 s). */
export const DT = 1 / 60;

/** Playable arena rectangle in logical pixels. */
export const ARENA = { x: 27, y: 225, w: 1026, h: 1482 } as const;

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
  /** Lock-In begins at t=55s; Final Count begins at t=85s. */
  OVERTIME_SECONDS: 55,
  SUDDEN_DEATH_SECONDS: 85,
} as const;

export const ARENA_SURGE = { INTERVAL:30, DURATION:5, WARNING:1.5, FADE:0.25 } as const;
