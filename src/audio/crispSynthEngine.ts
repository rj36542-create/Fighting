import type {SfxEvent} from './sfxSynth';
const pentatonic=[0,3,5,7,10];
export function chainPitch(step:number){
  return 2**((pentatonic[step%5]+12*Math.floor(step/5))/12);
}
export function dominoFrequency(baseFreq:number,chainStep:number){
  return baseFreq*Math.pow(2,Math.min(chainStep,20)/24);
}
export const CLARITY_COMPRESSOR = Object.freeze({threshold:-8,knee:12,ratio:10,attack:.002,release:.08});
export const CLARITY_LIMITER = Object.freeze({threshold:-2,knee:0,ratio:20,attack:.001,release:.055});
export function clarityBus(ctx:BaseAudioContext,input:AudioNode){
  const eq=(freq:number,gain:number)=>{
    const node=ctx.createBiquadFilter();node.type='peaking';node.Q.value=.82;node.frequency.value=freq;node.gain.value=gain;return node;
  };
  const comp=ctx.createDynamicsCompressor();comp.threshold.value=CLARITY_COMPRESSOR.threshold;comp.ratio.value=CLARITY_COMPRESSOR.ratio;comp.knee.value=CLARITY_COMPRESSOR.knee;comp.attack.value=CLARITY_COMPRESSOR.attack;comp.release.value=CLARITY_COMPRESSOR.release;
  input.connect(eq(250,-3)).connect(eq(3500,2.5)).connect(comp);
  const limiter=ctx.createDynamicsCompressor();
  limiter.threshold.value=CLARITY_LIMITER.threshold;limiter.knee.value=CLARITY_LIMITER.knee;limiter.ratio.value=CLARITY_LIMITER.ratio;limiter.attack.value=CLARITY_LIMITER.attack;limiter.release.value=CLARITY_LIMITER.release;
  const safety=ctx.createWaveShaper();
  safety.curve=Float32Array.from({length:4097},(_,i)=>{const x=i/2048-1;return Math.sign(x)*(Math.abs(x)<.8?Math.abs(x):.8+.17*Math.tanh((Math.abs(x)-.8)/.17));});
  return comp.connect(limiter).connect(safety);
}
export function crispLayers(ctx:BaseAudioContext,out:AudioNode,ev:SfxEvent,start:number,noise:AudioBuffer|null){
  const gain=ev.gain,p=ev.pitch;
  function env(d:number,level:number){
    const g=ctx.createGain();g.gain.setValueAtTime(0,start);g.gain.linearRampToValueAtTime(level*gain,start+.002);
    g.gain.exponentialRampToValueAtTime(.0001,start+d);g.connect(out);return g;
  }
  function tone(from:number,to:number,d:number,level:number,type:OscillatorType='sine',low=false){
    const o=ctx.createOscillator();o.type=type;o.frequency.setValueAtTime(from,start);o.frequency.exponentialRampToValueAtTime(to,start+d);
    const g=env(d,level);
    if(low){const filter=ctx.createBiquadFilter();filter.type='lowpass';filter.frequency.value=165;o.connect(filter).connect(g);}else o.connect(g);
    o.start(start);o.stop(start+d);return o;
  }
  function snap(d:number,hz:number,level:number){
    if(!noise)return;
    const n=ctx.createBufferSource(),filter=ctx.createBiquadFilter();n.buffer=noise;filter.type='highpass';filter.frequency.value=hz;
    n.connect(filter).connect(env(d,level));n.start(start);n.stop(start+d);
  }
  switch(ev.type){
    case 'ambient_pulse':tone(55*p,55*p,.42,1,'triangle',true);break;
    case 'border_pop':tone(180,65,.045,1);snap(.018,2400,.62);break;
    case 'tile_pop':{
      tone(1250*p,560*p,.042,.56,'triangle');
      snap(.013,3100,.44);break;
    }
    case 'tile_tick':{
      const freq=261.625565*p;
      tone(freq,freq,.06,.85,'triangle');tone(freq*2,freq*2,.06,.55);
      tone(dominoFrequency(790,ev.chainStep??0),790,.02,.22);break;
    }
    case 'hammer_slam':tone(80,48,.18,.86);snap(.065,1750,.55);break;
    case 'sword_slash':case 'dagger_flurry':{
      const carrier=tone(2050*p,390,.105,.47),mod=ctx.createOscillator(),index=ctx.createGain();
      mod.frequency.value=630;index.gain.setValueAtTime(650,start);index.gain.exponentialRampToValueAtTime(1,start+.09);
      mod.connect(index).connect(carrier.frequency);mod.start(start);mod.stop(start+.11);break;
    }
    case 'laser_zap':case 'magnet_pull':tone(2700*p,220,.107,.42);tone(420,1750,.055,.24);break;
    case 'arrow_shot':case 'bat_screech':case 'glaive_throw':tone(690*p,220,.095,.48,'triangle');snap(.14,1350,.36);break;
  }
}
