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

/** Big physical overhead rubber stamp (first surge only, t=30s): drops from
 * high above (y -80 -> 0, scale 2.3 -> 1.0, back.out(1.4)) in 160ms at a
 * fixed -6deg tilt, holds crisp for 1.0s, then lifts cleanly off. */
export interface StampPose { alpha: number; scale: number; rotation: number; y: number }
const STAMP_TILT = -5 * Math.PI / 180;
const pose: StampPose = { alpha: 0, scale: 2.3, rotation: STAMP_TILT, y: -80 };
const stamp = gsap.timeline({ paused: true })
  .to(pose, { alpha: 1, duration: .08, ease: 'power1.out' }, 0)
  .to(pose, { scale: 1, y: 0, duration: .15, ease: "back.out(1.5)" }, 0)
  .to(pose, { y: -46, alpha: 0, scale: 1.05, duration: .22, ease: 'power2.in' }, 1.25);
export function stampPose(age: number): StampPose {
  stamp.seek(clamp(age, 0, 1.6), false);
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
