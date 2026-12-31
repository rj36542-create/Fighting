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
const t=e.territory,chain=zipper(t,200,0,6,Math.PI/2);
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
