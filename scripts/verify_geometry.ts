import assert from 'node:assert/strict';
import {TileFlipQueue,bfs,orbit,tangent,fan,zipper} from '../src/sim/geometricMath';
import {CELLS} from '../src/physics/boardGeometry';
import {MatchEngine} from '../src/physics/engine';
import {getFighter} from '../src/fighters/registry';

const queue=new TileFlipQueue(),order:number[]=[];
for(const [i,ms] of [56,0,28,28].entries())queue.push(i,1,ms,i,'#fff');
for(const [time,expected] of [[0,[1]],[27,[1]],[28,[1,2,3]],[56,[1,2,3,0]]] as const){
  queue.drain(time,f=>order.push(f.cellId));
  assert.deepEqual(order,expected);
}
for(const k of [1,4,19,54,114]){
  const cells=bfs(192,id=>id>=192,k);
  assert.equal(new Set(cells.map(c=>c.id)).size,k);
  assert(cells.every(({id,d},i)=>id>=192&&(!i||d>=cells[i-1].d)));
}
const e=new MatchEngine(getFighter('shield')!,getFighter('wildcard')!,'standard',123);
const t=e.territory,chain=zipper(t,242,0,6,Math.PI/2);
assert(chain.length>=10);
for(const {id,d} of chain){
  assert(CELLS[id].neighbors.some(n=>t.owners[n]===0));
  if(d)assert(chain.some(c=>c.d===d-1&&CELLS[id].neighbors.includes(c.id)));
}
for(let i=0;i<101;i++){
  const phi=orbit(i,101,1.2),v=tangent(phi);
  assert(Math.abs(v.x*Math.cos(phi)+v.y*Math.sin(phi))<1e-10);
  assert(Math.abs(fan(0,i,101)+fan(0,100-i,101))<1e-10);
}
console.log('PASS queue deadlines and stable order, exact BFS, connected zipper, tangents and symmetric fan');

// Inspect dispatch deadlines independently of fight outcomes.
import {attack,volley} from '../src/sim/attacks';
import {chainPitch,dominoFrequency} from '../src/audio/crispSynthEngine';
import {ARENA} from '../src/config/layout';
const make=(name:string)=>new MatchEngine(getFighter(name)!,getFighter('dagger')!,'standard',123);
for(const name of ['shield','wildcard','poison','hammer','sword','boomerang','laser','dagger','magnet','clone']){
  const game=make(name),core=game.getPrimary(0)!,chains=game.chains;
  core.kit.hitCount=4;
  attack(game,core,242,Math.PI/2);
  const hits:{id:number,ms:number,d:number,tag:string}[]=[];
  chains.queue.drain(Infinity,f=>hits.push({id:f.cellId,ms:f.triggerAtMs,d:f.chainStep,tag:f.kind}));
  if(name==='wildcard'){
    assert.equal(hits.length,core.kit.wildRoll);
    assert.equal(new Set(hits.map(f=>f.id)).size,hits.length);
  }
  if(name==='hammer')assert(hits.some(f=>f.tag==='pulsar'&&f.ms===120));
  if(name==='sword')assert(hits.some(f=>f.ms>60));
  if(name==='shield'||name==='poison'||name==='wildcard'||name==='magnet'){
    assert(hits.length>1);
    assert(hits.every(f=>f.ms===(name==='poison'?350:0)+f.d*(name==='shield'?24:28)));
  }
  if(name==='boomerang')for(const r of chains.rays)assert(Math.abs((r.x-core.x)*r.vx+(r.y-core.y)*r.vy)<1e-6);
  if(name==='laser'){
    const ray=chains.rays[0];ray.x=ARENA.x+ARENA.w-2;ray.vx=980;ray.vy=0;
    chains.advance(game.territory,17,1/60,game.sideColors,()=>true,()=>{});
    assert(ray.vx<0&&ray.vertices.length===2);
  }
  if(name==='dagger'){
    core.kit.hitCount=2000;chains.rays.length=0;attack(game,core,242,Math.PI/2);
    assert.equal(chains.rays.reduce((n,r)=>n+r.weight,0),1001);
  }
}
const bow=make('bow'),archer=bow.getPrimary(0)!;
archer.kit.bounces=300;volley(bow,archer);
assert.equal(bow.chains.rays.reduce((n,r)=>n+r.weight,0),101);
assert.equal(archer.weaponAngle,Math.PI/2);
for(let i=1;i<10;i++)assert(chainPitch(i)>chainPitch(i-1)&&dominoFrequency(790,i)>dominoFrequency(790,i-1));
console.log('PASS staggered dispatch, exact rolls, pulsar, reflection, weighted fans and pitch');
