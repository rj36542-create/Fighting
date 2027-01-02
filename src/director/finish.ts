import type { MatchEngine } from '../physics/engine';
import { ARENA } from '../config/layout';

// Shared by the camera-space performance, shatter particles and sound cues.
export function targets(e:MatchEngine){
  return e.countLosers.length ? e.countLosers : e.loserBody ? [e.loserBody] : [];
}
export const contact = (i:number) => .48 + .24*i;
export const scoreAt = (e:MatchEngine) => contact(targets(e).length-1)+.48;
export function impact(e:MatchEngine,i:number){
  const n=targets(e).length;
  return {x:ARENA.x+ARENA.w/2+180*(i-(n-1)/2),y:ARENA.y+ARENA.h/2+(i%2?95:-65)};
}
export function between(a:{x:number,y:number},b:{x:number,y:number},progress:number){
  const p=Math.max(0,Math.min(1,progress));
  return {x:a.x+(b.x-a.x)*p,y:a.y+(b.y-a.y)*p};
}
