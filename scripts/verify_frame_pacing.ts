import assert from 'node:assert/strict';
import {FramePacer} from '../src/app/framePacer';
for(const hz of [60,90,120,144]){
  const p=new FramePacer();let draws=0,steps=0;
  for(let f=0;f<=hz*10;f++){const n=p.advance(f*1000/hz);if(n)draws++;steps+=n;assert(n<=3);}
  assert.equal(steps,600);assert.equal(draws,600);
  console.log('PASS',hz+' Hz panel:',draws,'draws in 10s;',steps,'physics steps');
}
const p=new FramePacer();p.advance(0);assert.equal(p.advance(1000),3);p.reset();assert.equal(p.advance(2000),0);
console.log('PASS stalls max 3 steps; visibility reset discards backlog');
