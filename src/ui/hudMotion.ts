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

/** Angled upper-zone 30s Chaos Surge stamp (first surge only): slams in from 1.85x
 * over 0.18s (back.out(1.8)), holds readable at -2.5deg until 1.20s, then
 * docks into a compact 5s countdown pill. `compact` runs 0 (big stamp) -> 1 (pill). */
export interface StampPose { alpha: number; scale: number; rotation: number; compact: number }
const pose: StampPose = { alpha: 0, scale: 1.85, rotation: -7 * Math.PI / 180, compact: 0 };
const stamp = gsap.timeline({ paused: true })
  .to(pose, { alpha: 1, scale: 1, rotation: -2.5 * Math.PI / 180, duration: .18, ease: 'back.out(1.8)' }, 0)
  .to(pose, { scale: 1, rotation: 0, compact: 1, duration: .25, ease: 'power2.inOut' }, 1.2);
export function stampPose(age: number): StampPose {
  stamp.seek(clamp(age, 0, 6), false);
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
