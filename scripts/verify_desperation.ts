/** Bug-only fixtures: exact comeback timing, actual attack multipliers and
 * one-time evolution milestones. No win-rate or matchup balance checks. */
import assert from 'node:assert/strict';
import { MatchEngine, type FighterBody } from '../src/physics/engine';
import { getFighter } from '../src/fighters/registry';
import { CELLS, cellAt } from '../src/physics/boardGeometry';
import type { Archetype } from '../src/fighters/types';
const make=(arch:Archetype)=>new MatchEngine(getFighter(arch)!,getFighter('dagger')!,'standard',123,{collectEvents:true});
type TestEngine={updateDesperation(side:number):void;dispatchAttack(b:FighterBody,x:number,y:number,angle:number,col:number,row:number):void;swapWeapons():void;updateBody(b:FighterBody,dt:number):void;flushPendingClaims():void;};
const intern=(e:MatchEngine)=>e as unknown as TestEngine;
function setShare(e:MatchEngine,n:number){
  const t=e.territory; t.counts[0]=n;t.counts[1]=t.total-n;
  intern(e).updateDesperation(0);
}
{
  const e=make('sword'),b=e.getPrimary(0)!,x=intern(e);
  assert.equal(b.baseSpeed,getFighter('sword')!.baseSpeed*1.35);
  e.time=20;setShare(e,47);assert.equal(e.powerFactor(0),1);
  setShare(e,46);assert.equal(e.desperationRemaining(0),60);assert.equal(e.powerFactor(0),2);
  assert.equal(e.movementSpeed(b),b.baseSpeed*2*b.arenaBoost);
  e.time=30;setShare(e,120);assert.equal(e.desperationRemaining(0),50);
  e.time=35;setShare(e,46);assert.equal(e.desperationRemaining(0),45);
  e.time=79.999;assert(e.desperationActive(0));e.time=80;assert(!e.desperationActive(0));
  x.updateDesperation(0);assert.equal(e.desperationRemaining(0),60);
  e.time=140;x.updateDesperation(0);assert(!e.desperationActive(0));
  assert.equal(e.drainEvents().filter(v=>v.type==='last_stand').length,2);
  console.log('PASS exactly 60s, <=12% threshold, 2x movement, >30% rearm, no stacking or repeated low-episode activation');
}
// Compare actual attack geometry/weighted summon production, not match results.
const archs:Archetype[]=['sword','hammer','vampire','laser','clone','shield','poison','bow','boomerang','dagger','magnet','wildcard'];
for(const arch of archs){
  const attack=(buff:boolean)=>{
    const e=make(arch),b=e.getPrimary(0)!,t=e.territory,x=intern(e);
    // Set only the isolated test counter; retain the same board, direction,
    // RNG and hit level for both attack calls.
    if(buff)setShare(e,46);
    b.kit.hitCount=arch==='clone'?1:3;
    const idx=12*t.cols+8,p=CELLS[idx].center;
    let measure=0;
    const wrap=(obj:object,key:string,arg:number)=>{const r=obj as Record<string,(...args:unknown[])=>unknown>;const fn=r[key].bind(obj);r[key]=(...args:unknown[])=>{measure=Number(args[arg]);return fn(...args);};};
    switch(arch){
      case 'hammer':wrap(t,'claimCircle',2);break;
      case 'sword':case 'shield':break;
      case 'vampire':case 'bow':case 'boomerang':break;
      case 'laser':wrap(e,'fireBeamVolley',4);break;
      case 'clone':wrap(e,'splitColony',1);break;
      case 'poison':wrap(e,'infectArea',2);break;
      case 'dagger':case 'wildcard':wrap(t,'claimNearestEnemy',3);break;
      case 'magnet':wrap(e,'ripNearest',3);break;
    }
    x.dispatchAttack(b,p.x,p.y,Math.PI/2,idx%t.cols,Math.floor(idx/t.cols));
    if(arch==='sword')measure=e.fx.find(f=>f.kind==='cleave')!.value;
    if(arch==='shield')measure=e.fx.find(f=>f.kind==='shieldWave')!.value;
    if(['vampire','bow','boomerang'].includes(arch))measure=e.summons.reduce((sum,s)=>sum+s.mega,0);
    assert(measure>0,arch+' produced no measurable attack');
    return measure;
  };
  const ordinary=attack(false),boosted=attack(true);
  assert(Math.abs(boosted-2*ordinary)<1e-6,arch+': '+ordinary+' -> '+boosted);
  console.log('PASS '+arch+' actual 2x attack output '+ordinary+' → '+boosted);
}
{
  const e=make('sword'),x=intern(e),b=e.getPrimary(0)!,t=e.territory;
  // Same fighter crosses milestones on two different kits. Stub actual tile
  // capture so the fixture is isolated from match outcomes.
  t.tryClaim=()=> 'none';
  const p=CELLS[200].center;
  for(let i=0;i<55;i++){if(i===10||i===30)x.swapWeapons();x.dispatchAttack(b,p.x,p.y,Math.PI/2,8,12);}
  assert.deepEqual(e.drainEvents().filter(v=>v.type==='evolution'&&v.uid===b.uid).map(v=>v.value),['1','2','3','4']);
  assert.equal(b.evolutionHits,55);
  console.log('PASS four evolution stages once per fighter across kit swaps');
}
{
  const e=make('sword'),b=e.getPrimary(0)!,x=intern(e),t=e.territory;
  b.baseSpeed=5000;
  for(let i=0;i<180;i++){x.updateBody(b,1/60);x.flushPendingClaims();if(!b.alive||e.finished)break;assert(t.passable(cellAt(b.x,b.y),b.side));}
  assert(b.baseSpeed>5000);console.log('PASS uncapped high-speed swept rebounds grow beyond the former ceiling');
}
