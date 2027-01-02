import assert from 'node:assert/strict';
import {getFighter} from '../src/fighters/registry';
import {MatchEngine} from '../src/physics/engine';
import {contact,scoreAt,targets} from '../src/director/finish';

const e=new MatchEngine(getFighter('hammer')!,getFighter('dagger')!,'standard',47,{collectEvents:true});
const windows:number[][]=[];
let active=false;
for(let frame=0;frame<9000&&!e.finished;frame++){
  e.step();
  assert(!e.drainEvents().some(ev=>ev.type==='final_countdown'));
  if(active!==!!e.arenaSurge){
    active=!!e.arenaSurge;
    if(active)windows.push([Math.round(e.time*60)]);
    else windows.at(-1)!.push(Math.round(e.time*60));
  }
}
console.log(e.time,e.finishReason,windows,Array.from(e.territory.counts),targets(e).length);
assert.deepEqual(windows,[30,60,90,120].map(x=>[60*x,60*(x+5)]));
assert.equal(e.finishReason,'count');
assert.equal(targets(e).length,1);
assert(scoreAt(e)>contact(0));
