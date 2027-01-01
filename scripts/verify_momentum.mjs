// One deterministic timing fixture. No ranking or balance assertions.
import assert from 'node:assert/strict';
import {MatchEngine} from '../src/physics/engine.ts';
import {getFighter} from '../src/fighters/registry.ts';
import {ARENA} from '../src/config/layout.ts';
const e=new MatchEngine(getFighter('sword'),getFighter('dagger'),'standard',Number(process.argv[2]??25),{collectEvents:false});
let walls=0;
const bounce=e.onWallBounce.bind(e);
e.onWallBounce=(b,normal)=>{
 bounce(b,normal);
 if(b.role==="primary"){
  const angle=Math.acos(Math.cos(b.heading-normal))*180/Math.PI;
  assert(angle>=37.99&&angle<=58.01,String(angle));walls++;
 }
};
let total=0,n=0,distance=0,checks=0;
const sample=[5,30,60,90,120];
for(let frame=1;frame<=7200&&!e.finished;frame++){
 const prev=e.bodies.map(b=>[b.x,b.y]);e.step();
 for(const [i,b] of e.bodies.entries()){
  if(!b.alive||b.isMini)continue;
  assert(Number.isFinite(b.vx+b.vy)&&b.x>=ARENA.x&&b.x<=ARENA.x+ARENA.w&&b.y>=ARENA.y&&b.y<=ARENA.y+ARENA.h);
  checks++;
  if(sample.some(t=>frame>60*(t-5)&&frame<=60*t)){
   total+=Math.hypot(b.vx,b.vy);distance+=60*Math.hypot(b.x-prev[i][0],b.y-prev[i][1]);n++;
  }
 }
 if(sample.includes(frame/60)){
  console.log(frame/60,Math.round(total/n),Math.round(distance/n),e.bodies.map(b=>Math.round(b.baseSpeed)));
  total=distance=n=0;
 }
}
console.log({checks,time:e.time});
assert(walls>0);console.log({walls});
