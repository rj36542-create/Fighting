/**
 * Logical design space is always 1080 x 1920 (9:16). The canvas backing store
 * uses this resolution for both the interactive app and the MP4 exporter, so
 * every coordinate in the engine, camera and overlays is deterministic.
 */
export const VIEW = { W: 1080, H: 1920, FPS: 60, DT: 1 / 60 } as const;
/** Fixed physics timestep (1/60 s). */
export const DT = 1 / 60;

/** Playable arena rectangle in logical pixels. */
export const ARENA = { x: 54, y: 330, w: 972, h: 1130 } as const;

/** Shorts / Reels safe zone: keep captions above bottom 22% and left of right 14%. */
export const SAFE = {
  left: 56,
  right: 902,
  top: 64,
  bottom: 1480,
  safeBottom: 1920 * 0.78,
  safeRight: 1080 * 0.86,
} as const;

/** Intro / outro timings from the Shorts director spec. */
export const DIRECTOR = {
  INTRO_SECONDS: 4,
  OUTRO_SECONDS: 6.5,
  KO_SLOWMO_SECONDS: 1.2,
  LEADERBOARD_ENTER_SECONDS: 1.2,
  COMMENT_BAIT_SECONDS: 4.5,
  OVERTIME_SECONDS: 30,
  SUDDEN_DEATH_SECONDS: 55,
} as const;
