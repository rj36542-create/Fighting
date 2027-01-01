// Run with node --import tsx scripts/verify_impact_audio.mjs
import assert from 'node:assert/strict';
import {decodeSample,SAMPLE_LAYERS} from '../src/audio/sfxSynth.ts';
import {chainPitch} from '../src/audio/crispSynthEngine.ts';

const names=new Set(Object.values(SAMPLE_LAYERS).flat().map(([name])=>name));
for(const name of names){
  const sample=decodeSample(name);
  assert(sample && sample.rate>0 && sample.data.some(x=>Math.abs(x)>.01),name);
  assert(sample.data.every(Number.isFinite),name);
}
for(let i=1;i<8;i++)assert(chainPitch(i)>chainPitch(i-1));
console.log(names.size,'non-silent samples, rising capture pitches');
