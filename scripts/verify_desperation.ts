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
  assert(b.baseSpeed>=250&&b.baseSpeed<=270,'launch speed in 250-270 band');
  e.time=5;setShare(e,57);assert.equal(e.powerFactor(0),1);
  setShare(e,56);assert.equal(e.desperationRemaining(0),6);assert.equal(e.powerFactor(0),2);
  assert.equal(e.movementSpeed(b),b.baseSpeed*2*b.arenaBoost);
  e.time=8;setShare(e,150);assert.equal(e.desperationRemaining(0),3);
  e.time=10;setShare(e,56);assert.equal(e.desperationRemaining(0),1);
  e.time=10.999;assert(e.desperationActive(0));e.time=11;assert(!e.desperationActive(0));
  // Once per fighter: recovering and dropping low again never re-arms the clutch.
  x.updateDesperation(0);assert.equal(e.desperationRemaining(0),0);
  e.time=40;setShare(e,150);setShare(e,56);assert(!e.desperationActive(0));
  const ev=e.drainEvents();assert.equal(ev.filter(v=>v.type==='last_stand').length,1);assert.equal(ev.filter(v=>v.type==='clutch').length,1);
  console.log('PASS exactly 6s clutch, <=12% threshold, 2x movement/power, once per fighter');
}
// Compare actual attack geometry/weighted summon production, not match results.
const archs:Archetype[]=['sword','hammer','vampire','laser','clone','shield','poison','bow','boomerang','dagger','magnet','wildcard'];
for(const arch of archs){
  const attack=(buff:boolean)=>{
    const e=make(arch),b=e.getPrimary(0)!,t=e.territory,x=intern(e);
    // Set only the isolated test counter; retain the same board, direction,
    // RNG and hit level for both attack calls.
    if(buff)setShare(e,56);
    b.kit.hitCount=arch==="clone"||arch==="shield"?1:3;
    const idx=13*t.cols+8,p=CELLS[idx].center;
    let measure=0;
    x.dispatchAttack(b,p.x,p.y,Math.PI/2,idx%t.cols,Math.floor(idx/t.cols));
    switch(arch){
      case 'hammer':case 'sword':case 'poison':measure=e.chains.waves[0].reach;break;
      case 'shield':e.chains.queue.drain(Infinity,f=>measure=Math.max(measure,f.chainStep));break;
      case 'vampire':measure=e.summons.reduce((sum,s)=>sum+s.mega,0);break;
      case 'clone':measure=e.bodies.filter(v=>v.isMini).length;break;
      case 'wildcard':measure=b.kit.wildRoll;break;
      case 'magnet':measure=b.kit.magnetRadius;break;
      default:measure=e.chains.rays.reduce((sum,r)=>sum+r.weight,0);
    }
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
  assert.equal(b.baseSpeed,5000);assert.equal(e.impactMultiplier(b),2);
  assert(e.movementSpeed(b)>=10000);console.log('PASS swept rebounds at 10,000 px/s with no speed ceiling or stacking');
}
