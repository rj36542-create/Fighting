import { gsap } from 'gsap';
import { clamp } from '../physics/rng';

/** Scrub, don't play, these timelines: the live canvas and video replay must
 * show exactly the same frame even when the encoder or display is slower. */
export const springEase=gsap.parseEase('back.out(1.7)');
export const climbEase=gsap.parseEase('expo.out');

/** Angled upper-zone 30s Chaos Surge stamp: slams in from 1.12x over 0.18s
 * (back.out(1.8)), holds readable at -1.2deg until 1.20s, then shrinks into a
 * compact 5s pill. `compact` runs 0 (big stamp) -> 1 (pill). */
export interface StampPose { alpha: number; scale: number; rotation: number; compact: number }
const pose: StampPose = { alpha: 0, scale: 1.85, rotation: -7 * Math.PI / 180, compact: 0 };
const stamp = gsap.timeline({ paused: true })
  .to(pose, { alpha: 1, scale: 1, rotation:-2.5*Math.PI/180, duration: .18, ease: 'back.out(1.8)' }, 0)
  .to(pose, { scale: 1, rotation: 0, compact: 1, duration: .25, ease: 'power2.inOut' }, 1.25);
export function stampPose(age: number): StampPose {
  stamp.seek(clamp(age, 0, 6), false);
  return pose;
}
