import { gsap } from 'gsap';
import { clamp } from '../physics/rng';

/** Scrub, don't play, these timelines: the live canvas and video replay must
 * show exactly the same frame even when the encoder or display is slower. */
export const springEase=gsap.parseEase('back.out(1.45)');
export const climbEase=gsap.parseEase('power3.inOut');
const pose={alpha:0,scale:.82,offset:-70,edge:0,sweep:0};
const showcase=gsap.timeline({paused:true})
  .to(pose,{alpha:1,scale:1,offset:0,edge:1,duration:.23,ease:'back.out(1.8)'},0)
  .to(pose,{sweep:1,duration:.65,ease:'power2.out'},0)
  .to(pose,{edge:.32,duration:.46,ease:'power2.out'},.23)
  .to(pose,{alpha:0,scale:1.04,offset:45,edge:0,duration:.25,ease:'power2.in'},.8);
export function showcasePose(age:number,duration=1.05){
  showcase.seek(clamp(age/duration,0,1)*1.05,false);
  return pose;
}
