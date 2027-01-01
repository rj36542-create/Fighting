import { gsap } from 'gsap';
import { clamp } from '../physics/rng';

/** Scrub, don't play, these timelines: the live canvas and video replay must
 * show exactly the same frame even when the encoder or display is slower.
 * GSAP is used for UI / Intro / Stamp / Finale / Leaderboard easing only and
 * stays 100% idle during normal combat frames. */
export const springEase = gsap.parseEase('back.out(1.7)');
export const climbEase = gsap.parseEase('expo.out');
export const backOut14 = gsap.parseEase('back.out(1.4)');
export const backOut16 = gsap.parseEase('back.out(1.6)');
export const backOut20 = gsap.parseEase('back.out(2.0)');
export const power3In = gsap.parseEase('power3.in');
export const elasticOut = gsap.parseEase('elastic.out(1, 0.5)');

/** Big physical overhead ink stamp (first surge only, t=30s): slams straight
 * down from above (y -120 -> 0, scale 2.5 -> 0.96 -> 1.0) in a fast 150ms hit
 * at a fixed -5deg tilt, triggers a 4px board micro-shake, holds crisp for
 * 1.1s so viewers can read it, then lifts cleanly into the compact pill. */
export interface StampPose { alpha: number; scale: number; rotation: number; y: number; impact: number; shake: number }
const STAMP_TILT = -5 * Math.PI / 180;
const pose: StampPose = { alpha: 0, scale: 2.5, rotation: STAMP_TILT, y: -120, impact: 0, shake: 0 };
const stamp = gsap.timeline({ paused: true })
  .to(pose, { alpha: 1, duration: .05, ease: 'power1.out' }, 0)
  .to(pose, { scale: .96, y: 0, duration: .15, ease: 'power3.in' }, 0)
  .to(pose, { scale: 1, duration: .1, ease: 'back.out(2.4)' }, .15)
  .to(pose, { y: -60, alpha: 0, scale: 1.04, duration: .22, ease: 'power2.in' }, 1.28);
export function stampPose(age: number): StampPose {
  const t = clamp(age, 0, 1.55);
  stamp.seek(t, false);
  // Impact hits exactly on the slam frame (150ms) and rings the tabletop for
  // ~0.22s with a 4px decaying shake. `impact` drives corner dust bursts.
  pose.impact = clamp((t - .15) / .42, 0, 1);
  pose.shake = t >= .15 && t < .37 ? 4 * (1 - (t - .15) / .22) : 0;
  return pose;
}

/** Hanging tag / hanger sign for Chaos Surges after the first one (t=60s, 90s+).
 * Drops from the bottom edge of the top HUD bar with a gentle pendulum sway
 * (rotate +4deg -> -2deg -> 0deg, elastic.out(1, 0.5)), holds for the 5s surge,
 * then retracts smoothly back up behind the top HUD bar. */
export interface TagPose { offsetY: number; rotation: number; alpha: number }
const tagPoseState: TagPose = { offsetY: -120, rotation: 4 * Math.PI / 180, alpha: 0 };
const tag = gsap.timeline({ paused: true })
  .to(tagPoseState, { offsetY: 0, alpha: 1, duration: .34, ease: 'back.out(1.4)' }, 0)
  .to(tagPoseState, { rotation: -2 * Math.PI / 180, duration: .55, ease: 'elastic.out(1, 0.5)' }, .18)
  .to(tagPoseState, { rotation: 0, duration: .3, ease: 'power2.out' }, .73)
  .to(tagPoseState, { offsetY: -120, alpha: 0, duration: .32, ease: 'power2.in' }, 4.68);
export function tagPose(age: number): TagPose {
  tag.seek(clamp(age, 0, 5), false);
  return tagPoseState;
}
