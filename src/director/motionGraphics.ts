import { gsap } from 'gsap';
import { clamp } from '../physics/rng';

/** Scrub, don't play, these timelines: the live canvas and video replay must
 * show exactly the same frame even when the encoder or display is slower. */
export const springEase=gsap.parseEase('back.out(1.45)');
export const climbEase=gsap.parseEase('power3.inOut');
const pose={alpha:0,scale:.68,rotation:-.024};
const stamp=gsap.timeline({paused:true})
  .to(pose,{alpha:1,scale:1,rotation:-.012,duration:.19,ease:'back.out(1.5)'},0)
  .to(pose,{rotation:0,duration:.15,ease:'power2.out'},.2)
  .to(pose,{scale:.63,duration:.28,ease:'power2.inOut'},.92);
export function stampPose(age:number){
  stamp.seek(clamp(age,0,1.2),false);
  return pose;
}
