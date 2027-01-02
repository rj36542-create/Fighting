// node --import tsx scripts/verify_audio_pairs.mjs
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {TileBatch} from '../src/audio/tileBatch.ts';
import {SfxEngine} from '../src/audio/sfxEngine.ts';
import {SAMPLE_LAYERS,decodeSample} from '../src/audio/sfxSynth.ts';
import {SAMPLE_BANK_B64} from '../src/audio/sampleBank.ts';
import {armorReach,laserWidth,laserBounces,laserCount,pullRadius} from '../src/sim/pairGrowth.ts';
import {cardStart} from '../src/director/introTiming.ts';

const dir='public/assets/sfx/';
const manifest=JSON.parse(readFileSync(dir+'manifest.json','utf8'));
assert.deepEqual(readdirSync(dir).filter(f=>f!=='manifest.json').sort(),manifest.map(m=>m.src).sort());
assert.deepEqual(Object.keys(SAMPLE_BANK_B64).sort(),manifest.map(m=>m.id).sort());
for(const m of manifest){
  assert.equal(m.license,'CC0-1.0');
  assert.equal(readFileSync(dir+m.src).toString('base64'),SAMPLE_BANK_B64[m.id]);
  const clip=decodeSample(m.id);
  assert(Math.abs(clip.data[0])>.001);
  assert(clip.data.every(v=>Number.isFinite(v)&&Math.abs(v)<1));
}
for(const layers of Object.values(SAMPLE_LAYERS))for(const [id] of layers)assert(decodeSample(id),id);
assert(decodeSample('tick').data.length/48000/.93<.065);
const batch=new TileBatch(), audio=new SfxEngine();
[1,0,1,1,2,4,6,1,100].forEach((n,i)=>batch.tick(i/60,n,1/60,audio,i===8));
assert.deepEqual(audio.events.map(e=>e.type),['tile_pop','tile_crack','tile_crack','tile_burst','tile_burst']);
assert.equal(audio.events[0].t,.025);
for(const fn of [armorReach,h=>laserWidth(h,5),laserBounces,laserCount,pullRadius]){
 for(let h=0;h<100;h+=2){
   assert.equal(fn(h),fn(h+1));
   assert(fn(h+2)>=fn(h));
 }
 assert(fn(10000)>fn(100));
}
assert.deepEqual([0,1,2,3,4].map(armorReach),[3,3,5,5,7]);
for(const n of [3,4])for(let i=2;i<n;i++)assert(cardStart(n,i)<cardStart(n,i-2));
console.log('PASS bank, onset, tiers, paired growth and multiplayer landing order');
