/** Timer/event and collision fixtures only. No balance analysis. */
import assert from 'node:assert/strict';
import {MatchEngine,SURGE_SEQUENCE,type FighterBody,type ArenaSurgeState} from '../src/physics/engine';
import {getFighter} from '../src/fighters/registry';
import {CELLS,cellAt} from '../src/physics/boardGeometry';
const make=(a='sword',b='dagger')=>new MatchEngine(getFighter(a)!,getFighter(b)!,'standard',123,{collectEvents:true});
type Internals={
 updateArenaSurge():void;updateArenaBoost(b:FighterBody,dt:number):void;
 onBorderHit(b:FighterBody,bc:number,br:number,angle:number):void;arenaImpact(b:FighterBody,x:number,y:number):void;
 collectFrontlineOrb(s:number):void;advanceRecoil(b:FighterBody,dt:number):boolean;flushPendingClaims():void;
 updateBody(b:FighterBody,dt:number):void;
};
const cast=(e:MatchEngine)=>e as unknown as Internals;
const at=(e:MatchEngine,time:number)=>{e.time=e.territory.time=time;cast(e).updateArenaSurge();};
const activate=(e:MatchEngine,kind:ArenaSurgeState['kind'])=>{e.time=70;e.arenaSurge={kind,start:70,end:75};};
{
 const e=make(),x=cast(e);
 let previous:string|undefined;
 for(let n=0;n<4;n++){
  const time=(n+1)*35;
  at(e,time-1.51);assert.equal(e.surgeWarning,null);
  at(e,time-1.5);const kind=(e.surgeWarning as ArenaSurgeState|null)!.kind;assert(SURGE_SEQUENCE.includes(kind));assert.equal(e.arenaSurge,null);assert.notEqual(kind,previous);previous=kind;
  at(e,time);assert.equal((e.arenaSurge as ArenaSurgeState|null)?.kind,kind);assert.equal(e.surgeWarning,null);
  if(kind==='hyper_speed'){
   const b=e.getPrimary(0)!;x.updateArenaBoost(b,1/60);assert.equal(b.arenaBoost,1.8);
   // 300 swept frames at hyper speed (without opponent movement).
   for(let k=0;k<300;k++){x.updateBody(b,1/60);x.flushPendingClaims();if(!b.alive)break;assert(e.territory.passable(cellAt(b.x,b.y),b.side));}
  }
  if(kind==='frontline_orb'){
   const orb=e.frontlineOrb!;assert(orb);const [a,b]=orb.cells;
   assert(CELLS[a].neighbors.includes(b));assert.notEqual(e.territory.owners[a],e.territory.owners[b]);
   // No collection -> pops at exact end (no aura).
  }
  at(e,time+4.999);assert.equal((e.arenaSurge as ArenaSurgeState|null)?.kind,kind);
  at(e,time+5);assert.equal(e.arenaSurge,null);assert.equal(e.frontlineOrb,null);
  if(kind==='hyper_speed'){const b=e.getPrimary(0)!;for(let j=0;j<15;j++)x.updateArenaBoost(b,1/60);assert(Math.abs(b.arenaBoost-1)<1e-7);}
 }
 const events=e.drainEvents();assert.deepEqual(events.filter(v=>v.type==='surge_warning').map(v=>v.t),[33.5,68.5,103.5,138.5]);
 assert.deepEqual(events.filter(v=>v.type==='surge_start').map(v=>v.t),[35,70,105,140]);
 assert.deepEqual(events.filter(v=>v.type==='surge_end').map(v=>v.t),[40,75,110,145]);
 console.log('PASS exact 4 warnings/start/end, rotating no-repeat, 1.8x swept speed/fade and orb expiry');
}
for(const arch of ['sword','hammer','vampire','laser','clone','shield','poison','bow','boomerang','dagger','magnet','wildcard']){
 const e=make(arch,'dagger'),x=cast(e),b=e.getPrimary(0)!;
 activate(e,'double_impact');b.kit.hitCount=1;
 const index=e.territory.cols*(e.territory.rows/2)+4;
 const old=b.kit.hitCount;x.onBorderHit(b,index%e.territory.cols,Math.floor(index/e.territory.cols),Math.PI/2);
 assert.equal(b.kit.hitCount,old+2,arch+' double scaling credit');
 if(arch==='bow')assert.equal(b.kit.bounces,2);
 if(arch==='clone')assert(e.bodies.some(v=>v.isMini));
 if(arch==='vampire')assert(b.kit.batCount>0);
 if(arch==='boomerang')assert.equal(e.summons.filter(v=>v.kind==='glaive').reduce((n,v)=>n+(v.returnCredits??0),0),2);
 x.flushPendingClaims();
}
console.log('PASS Double Impact all 12 kits; Clone milestone, Bow volleys and non-recursive return credits');
{
 const e=make(),x=cast(e);activate(e,'frontline_orb');e.time=105;e.arenaSurge={kind:'frontline_orb',start:105,end:110};Object.assign(e,{nextSurge:140});(e as unknown as {spawnFrontlineOrb(t:number):void}).spawnFrontlineOrb(110);
 assert(e.frontlineOrb);at(e,109.5);x.collectFrontlineOrb(0);assert.equal(e.overdriveSide,0);assert.equal(e.overdriveUntil,114.5);
 const a=e.getPrimary(0)!,b=e.getPrimary(1)!;x.updateArenaBoost(a,1/60);x.updateArenaBoost(b,1/60);assert.equal(a.arenaBoost,1.8);assert.equal(b.arenaBoost,1);
 at(e,110);assert.equal(e.arenaSurge,null);assert.equal(e.overdriveSide,0);at(e,114.5);assert.equal(e.overdriveSide,null);
 for(let k=0;k<15;k++)x.updateArenaBoost(a,1/60);assert(Math.abs(a.arenaBoost-1)<1e-7);
 console.log('PASS orb pickup grants exactly 5s personal 1.8x Overdrive; no overlapping arena event');
}
{
 const e=make('sword','clone'),x=cast(e),b=e.getPrimary(0)!,enemy=e.getPrimary(1)!;
 activate(e,'shockwave_bounce');
 const tile=e.territory.cols*(e.territory.rows/2)+7;
 Object.assign(enemy,CELLS[tile].center);
 const mini={...enemy,uid:999,role:'clone' as const,isMini:true,alive:true};e.bodies.push(mini);
 const prior={x:enemy.x,y:enemy.y};x.arenaImpact(b,enemy.x-25,enemy.y);x.flushPendingClaims();
 assert.equal(mini.alive,false);assert(enemy.alive);
 for(let i=0;i<12;i++){x.advanceRecoil(enemy,1/60);x.flushPendingClaims();assert(e.territory.passable(cellAt(enemy.x,enemy.y),enemy.side));}
 assert(Math.hypot(enemy.x-prior.x,enemy.y-prior.y)>1);assert(e.drainEvents().some(v=>v.type==='surge_shockwave'));
 console.log('PASS shockwave secondary ring, mini-clone shatter, swept non-capture knockback');
}
{
 // Hold both territories static to exercise the late lock phase and final
 // tally using the real clock, lock algorithm and swept body physics.
 // This is a timer/collision fixture, not a normal matchup or balance test.
 const e=make('sword','dagger');
 Object.assign(e,{onBorderHit:()=>{}});
 let firstLock:number|null=null,firstActivation:number|null=null;
 for(let k=0;k<11000&&!e.finished;k++){
  e.step();
  for(const b of e.bodies)if(b.alive)assert(e.territory.passable(cellAt(b.x,b.y),b.side),'lock wall leak');
  if(e.territory.lockActive&&firstActivation===null)firstActivation=e.time;
  if(e.territory.locked.some(Boolean)&&firstLock===null)firstLock=e.time;
  if(e.time<100-1e-7)assert(!e.territory.locked.some(Boolean));
  if(e.finalCountStarted!==null)break;
 }
 assert(Math.abs(firstActivation!-100)<1e-6);assert(firstLock!==null&&firstLock>=100-1e-7);
 assert(Math.abs(e.finalCountStarted!-145)<1e-6);
 console.log('PASS full 145s constrained clock fixture: no early locks, swept locked-wall movement, final tally');
}
{
 const found=new Set<string>();
 for(let seed=1;seed<=12;seed++){
  const e=new MatchEngine(getFighter('sword')!,getFighter('dagger')!,'standard',seed,{collectEvents:true});
  let last:string|undefined;
  for(let n=1;n<=4;n++){
   at(e,n*35-1.5);const warned=e.surgeWarning!.kind;assert.notEqual(warned,last);
   at(e,n*35);assert.equal(e.arenaSurge!.kind,warned);found.add(warned);last=warned;
   at(e,n*35+5);assert.equal(e.arenaSurge,null);
  }
 }
 assert.equal(found.size,6);console.log('PASS all six surge kinds across deterministic seeds, no immediate repeats');
}
