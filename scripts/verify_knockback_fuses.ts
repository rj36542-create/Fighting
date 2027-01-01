import assert from 'node:assert/strict';
import { MatchEngine } from '../src/physics/engine';
import { getFighter } from '../src/fighters/registry';
import { CELLS,cellAt } from '../src/physics/boardGeometry';
import { TerritoryGrid } from '../src/physics/territory';
import { DIRECTOR } from '../src/config/layout';
const make=(a='sword',b='dagger')=>new MatchEngine(getFighter(a)!,getFighter(b)!,'standard',123,{collectEvents:true});
const board=(e:MatchEngine,fn:(i:number)=>number)=>{const t=e.territory;t.counts=[0,0,0,0];t.locked.fill(0);t.armor.fill(0);for(let i=0;i<t.total;i++){t.owners[i]=fn(i);t.counts[t.owners[i]]++;t.clearCut(i);}};
const place=(e:MatchEngine,s:number,i:number)=>Object.assign(e.getPrimary(s)!,CELLS[i].center);
type TestEngine={flushPendingClaims():void;updateSupplyCuts():void;advanceRecoil(b:ReturnType<MatchEngine['getPrimary']>,dt:number):boolean;canLock(i:number):boolean;fireVolley(b:ReturnType<MatchEngine['getPrimary']>):void;};
const intern=(e:MatchEngine)=>e as unknown as TestEngine;
for(const n of [2,3,4]){const t=new TerritoryGrid();t.reset(n);assert.equal(t.total,468);assert.deepEqual(t.counts.slice(0,n),Array(n).fill(468/n));for(let s=0;s<n;s++)assert.equal(t.pocket(t.owners.indexOf(s),s).size,468/n);}
{
 const e=make(),t=e.territory,core=e.getPrimary(1)!;
 const start=cellAt(core.x,core.y),before=t.counts[1],hit=[start,...CELLS[start].neighbors];for(const i of hit)t.tryClaim(i,0);
 intern(e).flushPendingClaims();assert(core.alive);assert(t.passable(cellAt(core.x,core.y),1));
 const old={x:core.x,y:core.y};let moved=0;
 for(let i=0;i<90;i++){const x=core.x,y=core.y;intern(e).advanceRecoil(core,1/60);intern(e).flushPendingClaims();assert(core.alive&&t.passable(cellAt(core.x,core.y),1));moved+=Math.hypot(core.x-x,core.y-y);if(cellAt(core.x,core.y)!==start&&!t.passable(start,1))break;}
 assert(moved>0);assert(Math.hypot(core.x-old.x,core.y-old.y)>0);assert(t.counts[1]<before&&t.counts[1]>0);assert.equal(t.owners[start],0);
 console.log('PASS occupied + every neighboring attack -> continuous recoil, surviving core');
}
{
 const e=make(),t=e.territory;const start=200;board(e,i=>i===start||i===467?1:0);place(e,1,start);
 e.time=t.time=25;
 t.tryClaim(start,0);intern(e).flushPendingClaims();assert(e.getPrimary(1)!.alive);assert.equal(cellAt(e.getPrimary(1)!.x,e.getPrimary(1)!.y),start);
 t.tryClaim(467,0);intern(e).flushPendingClaims();assert(!e.getPrimary(1)!.alive);assert.equal(t.counts[1],0);console.log('PASS disconnected friendly territory protects core until total conquest, no remote teleport');
}
{
 const e=make(),t=e.territory;const row=3;
 board(e,i=>Math.floor(i/t.cols)===row?0:1);place(e,0,row*t.cols+13);place(e,1,10*t.cols+5);
 const island=5;const tick=(time:number)=>{e.time=t.time=time;intern(e).updateSupplyCuts();intern(e).flushPendingClaims();};
 tick(1);assert.equal(t.cutKind[island],2);assert.equal(t.owners[island],1);tick(3.99);assert.equal(t.owners[island],1);
 t.tryClaim(row*t.cols+2,1);tick(3.995);assert.equal(t.cutKind[island],0);assert.equal(t.owners[island],1);
 t.tryClaim(row*t.cols+2,0);tick(4);assert.equal(t.cutKind[island],2);tick(6.99);assert.equal(t.owners[island],1);
 for(let i=0;i<=25;i++)tick(7+i/60);assert.equal(t.owners[island],0);
 console.log('PASS wall cut 3s warning, one-cell rescue, restart and domino');
}
{
 const e=make(),t=e.territory;const island=120;board(e,i=>i===island||i>=300?1:0);place(e,1,340);place(e,0,20);
 e.time=t.time=1;intern(e).updateSupplyCuts();assert.equal(t.owners[island],0);
 board(e,i=>i===island||i>=300?1:0);place(e,1,island);intern(e).updateSupplyCuts();assert.equal(t.owners[island],1);
 console.log('PASS enclosed interior capture, core-containing pocket protected');
}
{
 const t=new TerritoryGrid();assert.equal(t.updateLocks(79.99),0);t.enableLock(DIRECTOR.OVERTIME_SECONDS);t.heldSince[0]=79;assert.equal(t.updateLocks(79.99),0);assert(t.updateLocks(80)>0);assert.equal(t.locked[0],0);assert.equal(DIRECTOR.SUDDEN_DEATH_SECONDS,145);for(let i=0;i<t.total;i++)if(t.locked[i])assert(CELLS[i].edges.some(e=>e.neighbor<0));
 // Hold remains 8.0s even after 1:16.
 const t2=new TerritoryGrid();t2.enableLock(DIRECTOR.OVERTIME_SECONDS);t2.heldSince.fill(76.25);assert.equal(t2.updateLocks(80),0);assert.equal(t2.updateLocks(83.99),0);assert.equal(t2.updateLocks(84),0);assert(t2.updateLocks(88)>0);
 console.log('PASS no locks before 80s, constant 8s hold, final 145s');
}
{
 const e=make('bow','clone'),t=e.territory,b=e.getPrimary(0)!;intern(e).fireVolley(b);const a=e.chains.rays[0];
 assert.equal(a.remaining,5*t.tileW);
 const y=a.y;
 e.chains.advance(t,16,1/60,e.sideColors,()=>true,()=>{});
 assert.notEqual(a.y,y);assert(a.remaining<5*t.tileW);
 console.log('PASS piercing arrow travels over time with finite range');

}
{
 const e=make(),t=e.territory;
 e.time=80-2/60;e.step();assert(!t.lockActive);assert.equal(t.lockedCounts.reduce((a,b)=>a+b,0),0);
 e.step();assert(t.lockActive);assert(Math.abs(e.time-80)<1e-6);
 const core=e.getPrimary(0)!;assert(!intern(e).canLock(cellAt(core.x,core.y)));
 e.time=145-1/60;e.step();assert(Math.abs(e.finalCountStarted!-145)<1e-6);assert.equal(e.countdown,3);
 console.log('PASS real engine lock activation at 80s, occupied-cell lock veto, final count at 145s');
}
{
 const e=new MatchEngine(getFighter('sword')!,getFighter('hammer')!,'weapon_swap',123,{collectEvents:true});
 e.time=10-1/60;e.step();assert.equal(e.getPrimary(0)!.kit.archetype,'hammer');
 e.time=20-1/60;e.step();assert.equal(e.getPrimary(0)!.kit.archetype,'sword');
 console.log('PASS actual Weapon Swap at 10s and 20s');
}
