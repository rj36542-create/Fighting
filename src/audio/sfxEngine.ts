import {clarityBus,crispLayers} from './crispSynthEngine';
import { Rng } from '../physics/rng';
import { bytesToBase64, decodeSample, DEFAULT_GAINS, renderSfxToWav, SAMPLE_LAYERS, type SfxEvent, type SfxType } from './sfxSynth';

export type { SfxEvent, SfxType } from './sfxSynth';
/** Live WebAudio burst coalescing window (8–12 ms) and maximum merged boost. */
export const SFX_COALESCE_MS = 10;
export const SFX_BOOST_CAP_DB = 1.5;
export const SFX_PITCH_MIN = 0.93;
export const SFX_PITCH_MAX = 1.08;

interface PlayOptions {
  delay?:number;
  chainStep?:number;
  /** Timeline time (seconds). Required for deterministic logs. */
  t?: number;
  /** Pan in [-1, 1]. */
  pan?: number;
  gain?: number;
  pitch?: number;
}

/**
 * Pitch-varied, low-pass-softened SFX engine.
 *  - Live: synthesizes WebAudio nodes on demand (unlocks on first gesture).
 *  - Logging: every cue is recorded with a deterministic ±12% pitch drawn
 *    from its own seed, so the exporter can render the identical soundtrack.
 */
export class SfxEngine {
  muted = false;
  events: SfxEvent[] = [];
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private compressor: AudioNode | null = null;
  private speaker: GainNode | null = null;
  private noiseBuf: AudioBuffer | null = null;
  private pitchRng: Rng;
  private liveClock = 0;
  private sampleBufs = new Map<string, AudioBuffer>();
  private samplesLoading = false;
  private visibilityBound = false;
  private coalesce = new Map<string,{wall:number,base:number,gain:number,pitch:number}>();

  constructor(seed = 9001) {
    this.pitchRng = new Rng(seed);
  }

  /** Create/resume the AudioContext. Call from a user gesture. */
  unlock(): void {
    if (typeof window === 'undefined') return;
    if (!this.ctx) {
      const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return;
      try {
        this.ctx = new Ctor();
        this.master = this.ctx.createGain();
        this.master.gain.value = this.muted ? 0 : 0.62;
        const limiter=clarityBus(this.ctx,this.master);this.compressor=limiter;
        this.speaker=this.ctx.createGain();limiter.connect(this.speaker);this.speaker.connect(this.ctx.destination);
        const len = Math.floor(this.ctx.sampleRate * 1.2);
        this.noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
        const data = this.noiseBuf.getChannelData(0);
        const r = new Rng(31337);
        for (let i = 0; i < len; i++) data[i] = r.next() * 2 - 1;
      } catch {
        this.ctx = null;
        this.master = null;
      }
    }
    if (!this.visibilityBound && typeof document !== 'undefined') {
      this.visibilityBound = true;
      document.addEventListener('visibilitychange', () => this.background(document.hidden));
    }
    if (this.ctx && this.ctx.state === 'suspended' && typeof document !== 'undefined' && !document.hidden) void this.ctx.resume().catch(() => undefined);
    this.prepareSamples();
  }

  /** Dedicated replay audio mixer; no speaker feedback during video export. */
  recordingStream():MediaStream {
    this.unlock();
    if(!this.ctx||!this.compressor)throw new Error('WebAudio recording is unavailable');
    const dest=this.ctx.createMediaStreamDestination();
    this.compressor.connect(dest);
    if(this.speaker)this.speaker.gain.value=0;
    return dest.stream;
  }

  /** Recorder tap leaves the live speaker path and its volume untouched. */
  liveRecordingTap():{stream:MediaStream;release:()=>void}{
    this.unlock();
    if(!this.ctx||!this.compressor)throw new Error('WebAudio capture unavailable');
    const dest=this.ctx.createMediaStreamDestination(),bus=this.compressor;
    bus.connect(dest);
    return {stream:dest.stream,release:()=>{try{bus.disconnect(dest);}catch{/* Already disconnected. */}dest.stream.getTracks().forEach(t=>t.stop());}};
  }

  async closeRecording():Promise<void>{
    if(this.ctx&&this.ctx.state!=='closed')await this.ctx.close();
  }

  /** Decode the embedded Kenney CC0 impact samples into AudioBuffers once. */
  private prepareSamples(): void {
    if (this.samplesLoading || !this.ctx) return;
    this.samplesLoading = true;
    const names = new Set<string>();
    for (const layers of Object.values(SAMPLE_LAYERS)) for (const [n] of layers ?? []) names.add(n);
    for (const name of names) {
      const dec = decodeSample(name);
      if (!dec) continue;
      const buf = this.ctx.createBuffer(1, dec.data.length, dec.rate);
      buf.getChannelData(0).set(dec.data);
      this.sampleBufs.set(name, buf);
    }
  }

  private duckUntil=0;
  private sampleLayer(dest: AudioNode, when: number, name: string, gain: number, pitch: number): void {
    const ctx = this.ctx;
    const buf = this.sampleBufs.get(name);
    if (!ctx || !buf) return;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = Math.max(0.4, Math.min(2.5, pitch));
    const g = ctx.createGain();
    g.gain.value = Math.max(0.0005, gain * 0.85);
    src.connect(g);
    g.connect(dest);
    src.onended=()=>{src.disconnect();g.disconnect();};
    src.start(when);
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(muted ? 0 : 0.62, this.ctx.currentTime, 0.02);
  }

  resetLog(): void {
    this.events = [];
    this.liveClock = 0;
  }

  getEvents(): SfxEvent[] {
    return this.events;
  }

  /**
   * Play + log one sound cue.
   * @param type cue name
   * @param opts timeline time `t`, pan, gain, optional fixed pitch
   */
  play(type: SfxType, opts: PlayOptions = {}): SfxEvent {
    const pitch = Math.max(SFX_PITCH_MIN, Math.min(SFX_PITCH_MAX, opts.pitch ?? 1 + this.pitchRng.range(-0.07, 0.08)));
    const ev: SfxEvent = {
      t: opts.t ?? this.liveClock,
      type,
      chainStep:opts.chainStep,
      pitch,
      pan: Math.max(-1, Math.min(1, opts.pan ?? 0)),
      gain: opts.gain ?? DEFAULT_GAINS[type],
    };
    this.events.push(ev);
    if (!this.muted) {
      // The tile batch already coalesced. Do not add another timer to impacts.
      if(opts.delay!==undefined || type==='ko_shatter' || type==='blade_slice' || type==='surge_stamp' || type==='card_drop_thud')
        this.emitLive(ev,opts.delay);
      else this.playLive(ev);
    }
    return ev;
  }

  /** Advance the fallback clock for interactive play (when no timeline is given). */
  setClock(t: number): void {
    this.liveClock = t;
  }

  /** Render the logged cues (up to durationSec) into a WAV file. */
  renderWav(durationSec: number): Uint8Array {
    return renderSfxToWav(
      this.events.filter((e) => e.t >= 0 && e.t <= durationSec),
      durationSec,
      48000,
    );
  }

  renderWavBase64(durationSec: number): string {
    return bytesToBase64(this.renderWav(durationSec));
  }

  /* ------------------------- live WebAudio ------------------------- */

  private out(pan: number): AudioNode | null {
    if (!this.ctx || !this.master) return null;
    if (Math.abs(pan) < 0.01) return this.master;
    const p = this.ctx.createStereoPanner();
    p.pan.value = pan;
    p.connect(this.master);
    setTimeout(()=>p.disconnect(),2500);
    return p;
  }

  private tone(
    dest: AudioNode,
    when: number,
    dur: number,
    f0: number,
    f1: number,
    gain: number,
    wave: OscillatorType,
    opts: { lp?: number; attack?: number; decay?: number; glide?: number } = {},
  ): void {
    const ctx = this.ctx!;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = wave;
    o.frequency.setValueAtTime(Math.max(20, f0), when);
    const glide = opts.glide ?? 1;
    o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), when + Math.max(0.01, dur * glide));
    const attack = opts.attack ?? 0.004;
    const peak = gain * 0.8;
    g.gain.setValueAtTime(0.0001, when);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), when + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, when + dur);
    let last: AudioNode = o;
    if (opts.lp) {
      const f = ctx.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.value = opts.lp;
      f.Q.value = 0.7;
      o.connect(f);
      last = f;
    }
    last.connect(g);
    g.connect(dest);
    o.start(when);
    o.stop(when + dur + 0.03);
  }

  private noise(
    dest: AudioNode,
    when: number,
    dur: number,
    gain: number,
    opts: { lp?: number; hp?: number; type?: BiquadFilterType } = {},
  ): void {
    if (!this.noiseBuf) return;
    const ctx = this.ctx!;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    src.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = opts.type ?? 'lowpass';
    f.frequency.value = opts.lp ?? 2400;
    f.Q.value = 0.6;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, when);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain * 0.8), when + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, when + dur);
    src.connect(f);
    if (opts.hp) {
      const hpf = ctx.createBiquadFilter();
      hpf.type = 'highpass';
      hpf.frequency.value = opts.hp;
      f.connect(hpf);
      hpf.connect(g);
    } else {
      f.connect(g);
    }
    g.connect(dest);
    src.start(when, Math.random() * 0.5);
    src.stop(when + dur + 0.03);
  }

  private hidden=false;
  background(hidden:boolean){
    this.hidden=hidden;
    if(this.ctx)void (hidden?this.ctx.suspend():this.ctx.resume()).catch(()=>undefined);
  }
  /** 10ms burst coalescing: same-type cues merge, gain limited to +1.5dB. */
  private playLive(ev: SfxEvent): void {
    if(this.hidden||!this.ctx||!this.master)return;
    const now=performance.now(),cur=this.coalesce.get(ev.type);
    if(cur && now-cur.wall<SFX_COALESCE_MS){
      const cap=cur.base*Math.pow(10,SFX_BOOST_CAP_DB/20);
      cur.gain=Math.min(cap,cur.gain+ev.gain*.5);
      cur.pitch=Math.max(SFX_PITCH_MIN,Math.min(SFX_PITCH_MAX,(cur.pitch+ev.pitch)*.5));
      return;
    }
    const slot={wall:now,base:ev.gain,gain:ev.gain,pitch:ev.pitch};
    this.coalesce.set(ev.type,slot);
    window.setTimeout(()=>{
      if(this.coalesce.get(ev.type)===slot)this.coalesce.delete(ev.type);
      this.emitLive({...ev,gain:slot.gain,pitch:slot.pitch});
    },SFX_COALESCE_MS);
  }

  private emitLive(ev: SfxEvent,delay=0): void {
    if(this.hidden)return;
    if (!this.ctx || !this.master) return;
    if (this.ctx.state !== 'running') {
      void this.ctx.resume().catch(() => undefined);
    }
    const dest = this.out(ev.pan);
    if (!dest) return;
    const ctx = this.ctx;
    const when = ctx.currentTime + Math.max(.004,delay);
    const p = ev.pitch;
    const featured=ev.type==='surge_stamp'||ev.type==='ko_shatter';
    if(featured)this.duckUntil=when+.16;
    if(!featured&&when<this.duckUntil)ev={...ev,gain:ev.gain*.52};
    const g = ev.gain;
    const layers = SAMPLE_LAYERS[ev.type];
    if (layers) for (const [name, lvl] of layers) this.sampleLayer(dest, when, name, lvl * g, p);
    crispLayers(ctx,dest,ev,when,this.noiseBuf);
    switch(ev.type){
      case 'ambient_pulse': case 'border_pop': case 'tile_tick': case 'tile_pop': case 'tile_crack': case 'tile_burst':break;
      case 'surge_warning_stinger':
        this.tone(dest,when,.36,240*p,980*p,.58*g,'triangle');
        this.tone(dest,when+.16,.24,480*p,1260*p,.27*g,'sine');
        break;
      case 'surge_stinger':
        this.tone(dest,when,.36,110*p,42*p,.95*g,'sine');
        this.noise(dest,when,.19,.46*g,{hp:380,lp:4800});
        [440,660,880,1320].forEach((f,i)=>this.tone(dest,when+.04+i*.04,.27,f*p,f*p,.34*g,'triangle'));
        break;
      case 'evolution_stinger':
        this.tone(dest,when,.3,160*p,55*p,.65*g,'sine');
        [392,523.25,659.25,1046.5].forEach((f,i)=>this.tone(dest,when+i*.07,.32,f*p,f*p,.37*g,'triangle'));
        break;
      case 'lock_start_chime':
        [440,660,880,1320].forEach((f,i)=>this.tone(dest,when+i*.065,.26,f*p,f*p,.35*g,'triangle'));
        break;
      case 'lock_click':
        this.tone(dest,when,.075,830*p,310*p,.63*g,'triangle');
        this.noise(dest,when,.04,.24*g,{hp:900,lp:3900});
        break;
      case 'countdown_tick':
        this.tone(dest,when,.16,150*p,55*p,.8*g,'sine');
        this.tone(dest,when,.07,1300*p,600*p,.3*g,'triangle');
        break;
      case 'victory_chord':
        [523.25,659.25,783.99,1046.5].forEach((f,i)=>this.tone(dest,when+i*.025,.46,f*p,f*p,.25*g,'triangle'));
        break;
      case 'card_drop_thud':
        this.tone(dest, when, 0.108, 185 * p, 66 * p, 0.62 * g, 'sine', { decay: 0.1 });
        this.noise(dest, when, 0.024, 0.32 * g, { hp: 1800 });
        break;
      case 'bell_start':
        this.tone(dest, when, 0.9, 700 * p, 700 * p, 0.5 * g, 'sine');
        this.tone(dest, when, 0.7, 1407 * p, 1407 * p, 0.28 * g, 'sine');
        this.tone(dest, when, 0.5, 2086 * p, 2086 * p, 0.14 * g, 'sine');
        this.noise(dest, when, 0.05, 0.3 * g, { lp: 3000, type: 'highpass' });
        break;
      case 'weapon_clash':
        this.noise(dest, when, 0.12, 0.55 * g, { lp: 2200, hp: 500 });
        this.tone(dest, when, 0.12, 1480 * p, 1480 * p, 0.26 * g, 'triangle', { lp: 3200 });
        this.tone(dest, when, 0.1, 2210 * p, 2210 * p, 0.14 * g, 'sine');
        this.tone(dest, when, 0.09, 320 * p, 180 * p, 0.36 * g, 'sine');
        break;
      case 'parry_clang':
        this.tone(dest, when, 0.26, 1180 * p, 1180 * p, 0.34 * g, 'triangle');
        this.tone(dest, when, 0.22, 1760 * p, 1760 * p, 0.24 * g, 'sine');
        this.noise(dest, when, 0.08, 0.35 * g, { lp: 3200, hp: 1200 });
        break;
      case 'flesh_hit_pop':
        this.tone(dest, when, 0.13, 240 * p, 84 * p, 0.75 * g, 'sine');
        this.noise(dest, when, 0.06, 0.4 * g, { lp: 1300 });
        break;
      case 'scale_up_chime':
        [659.25, 830.61, 987.77].forEach((f, i) => this.tone(dest, when + i * 0.055, 0.28, f * p, f * p, 0.32 * g, 'triangle'));
        break;
      case 'mystery_crate_spawn':
        this.tone(dest, when, 0.42, 940 * p, 280 * p, 0.42 * g, 'sine');
        [1046.5, 1318.5, 1568].forEach((f, i) => this.tone(dest, when + 0.32 + i * 0.06, 0.36, f * p, f * p, 0.24 * g, 'triangle'));
        this.noise(dest, when + 0.2, 0.35, 0.3 * g, { lp: 5000, type: 'highpass' });
        break;
      case 'sudden_death_alarm':
        for (let c = 0; c < 2; c++) {
          const base = (c % 2 === 0 ? 466 : 349) * p;
          this.tone(dest, when + c * 0.42, 0.38, base, base, 0.34 * g, 'sawtooth', { lp: 1300 });
        }
        break;
      case 'ko_shatter':
        this.noise(dest, when, 0.14, 0.53 * g, { lp: 5200, hp: 600 });
        this.tone(dest, when, 0.23, 165 * p, 47 * p, 0.7 * g, 'sine');
        for (let i = 0; i < 6; i++) {
          const f = (700 + Math.random() * 1500) * p;
          this.tone(dest, when + 0.012 + Math.random() * 0.085, 0.07, f, f * 0.6, 0.25 * g, 'triangle');
        }
        break;
      case 'blade_slice':
        this.noise(dest, when, 0.09, 0.62 * g, { hp: 2600, lp: 7800 });
        this.tone(dest, when, 0.24, 2900 * p, 760 * p, 0.34 * g, 'triangle', { lp: 5200 });
        this.tone(dest, when + 0.015, 0.28, 4200 * p, 2800 * p, 0.2 * g, 'sine');
        this.tone(dest, when + 0.03, 0.2, 170 * p, 70 * p, 0.34 * g, 'sine');
        break;
      case 'rank_up_fanfare':
        [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => this.tone(dest, when + i * 0.11, 0.26, f * p, f * p, 0.38 * g, 'triangle'));
        [523.25, 659.25, 783.99, 1046.5].forEach((f) => this.tone(dest, when + 0.44, 0.55, f * p, f * p, 0.18 * g, 'triangle'));
        break;
      case 'crowd_roar':
        this.noise(dest, when, 1.8, 0.55 * g, { lp: 800, hp: 140 });
        break;
      case 'arrow_shot':
        this.noise(dest, when, 0.032, 0.4 * g, { lp: 5600, hp: 2100 });
        this.tone(dest, when, 0.047, 620 * p, 1320 * p, 0.2 * g, 'triangle');
        break;
      case 'laser_zap':
        this.tone(dest, when, 0.3, 1500 * p, 280 * p, 0.4 * g, 'sawtooth', { lp: 2200 });
        this.noise(dest, when, 0.18, 0.3 * g, { lp: 4000, type: 'highpass' });
        break;
      case 'lava_sizzle':
        this.noise(dest, when, 0.4, 0.42 * g, { lp: 2200, hp: 600 });
        this.tone(dest, when, 0.28, 90 * p, 60 * p, 0.3 * g, 'sine');
        break;
      case 'buff_power':
        this.tone(dest, when, 0.46, 240 * p, 980 * p, 0.36 * g, 'sawtooth', { lp: 2400 });
        this.tone(dest, when + 0.4, 0.36, 1318.5 * p, 1318.5 * p, 0.26 * g, 'triangle');
        this.tone(dest, when + 0.48, 0.36, 1568 * p, 1568 * p, 0.22 * g, 'triangle');
        break;
      case 'whoosh':
        this.noise(dest, when, 0.22, 0.45 * g, { lp: 1200, hp: 180 });
        break;
      case 'switch_whoosh':
        this.noise(dest, when, 0.2, 0.4 * g, { lp: 1800, hp: 260 });
        this.tone(dest, when + 0.08, 0.13, 420 * p, 840 * p, 0.3 * g, 'triangle');
        break;
      case 'hammer_slam':
        this.tone(dest, when, 0.52, 98 * p, 34 * p, 0.95 * g, 'sine');
        this.tone(dest, when, 0.28, 190 * p, 80 * p, 0.36 * g, 'triangle');
        this.noise(dest, when, 0.46, 0.46 * g, { lp: 520 });
        break;
      case 'vampire_orb':
        [880, 1174.66, 1567.98].forEach((f, i) => this.tone(dest, when + i * 0.035, 0.32, f * p, f * p, (0.34 - i * 0.06) * g, 'sine'));
        this.noise(dest, when, 0.22, 0.2 * g, { lp: 6000, type: 'highpass' });
        break;
      case 'combo_hit':
        this.tone(dest, when, 0.09, 780 * p, 1240 * p, 0.36 * g, 'triangle');
        this.tone(dest, when, 0.09, 220 * p, 90 * p, 0.42 * g, 'sine');
        break;
      case 'last_stand':
        this.noise(dest, when, 0.4, 0.32 * g, { lp: 2400, type: 'highpass' });
        this.tone(dest, when, 1.0, 150 * p, 30 * p, 1.0 * g, 'sine');
        [523.25, 783.99, 1046.5, 1568].forEach((f, i) => this.tone(dest, when + 0.14 + i * 0.045, 0.66, f * p, f * p, 0.18 * g, 'triangle'));
        break;
      case 'tension_pulse':
        this.tone(dest, when, 0.16, 84 * p, 58 * p, 0.62 * g, 'sine');
        break;
      case 'heartbeat':
        this.tone(dest, when, 0.14, 68 * p, 44 * p, 0.74 * g, 'sine');
        this.tone(dest, when + 0.17, 0.16, 58 * p, 38 * p, 0.56 * g, 'sine');
        break;
      case 'sword_slash':
        this.noise(dest, when, 0.16, 0.55 * g, { lp: 7800, hp: 1400 });
        this.tone(dest, when, 0.18, 2300 * p, 1500 * p, 0.2 * g, 'sawtooth', { lp: 5200 });
        break;
      case 'dagger_flurry':
        for (let i = 0; i < 3; i++) {
          this.noise(dest, when + i * 0.05, 0.06, 0.4 * g, { lp: 9000, hp: 2000 });
          this.tone(dest, when + i * 0.05, 0.07, (2600 + i * 260) * p, (2600 + i * 260) * p, 0.16 * g, 'triangle');
        }
        break;
      case 'shield_clang':
        [420, 735, 1120, 1680, 2310].forEach((f, i) => this.tone(dest, when, 0.46 - i * 0.06, f * p, f * p, (0.3 - i * 0.05) * g, 'triangle'));
        this.noise(dest, when, 0.16, 0.3 * g, { lp: 2600, hp: 600 });
        break;
      case 'poison_tick':
        for (let i = 0; i < 3; i++) {
          const f = (260 + i * 90) * p;
          this.tone(dest, when + i * 0.07, 0.11, f, f * 1.7, 0.4 * g, 'sine');
        }
        break;
      case 'bat_screech':
        this.tone(dest, when, 0.14, 1900 * p, 2800 * p, 0.2 * g, 'sawtooth', { lp: 6000 });
        this.tone(dest, when + 0.06, 0.12, 2400 * p, 1500 * p, 0.15 * g, 'triangle');
        break;
      case 'clone_split':
        this.tone(dest, when, 0.055, 340 * p, 880 * p, 0.45 * g, 'sine');
        this.tone(dest, when + 0.012, 0.036, 520 * p, 1180 * p, 0.3 * g, 'sine');
        this.noise(dest, when, 0.022, 0.24 * g, { lp: 6000, type: 'highpass' });
        break;
      case 'glaive_throw':
        this.noise(dest, when, 0.26, 0.4 * g, { lp: 2400, hp: 300 });
        this.tone(dest, when + 0.03, 0.22, 1650 * p, 1150 * p, 0.16 * g, 'triangle');
        break;
      case 'magnet_pull':
        this.tone(dest, when, 0.3, 92 * p, 148 * p, 0.4 * g, 'sawtooth', { lp: 900 });
        for (let i = 0; i < 4; i++) this.noise(dest, when + i * 0.045, 0.04, 0.3 * g, { lp: 9000, type: 'highpass' });
        break;
      case 'morph_roll':
        [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => this.tone(dest, when + i * 0.04, 0.24, f * p, f * p, 0.24 * g, 'triangle'));
        break;
      case 'boomerang_catch':
        this.tone(dest, when, 0.08, 1250 * p, 1900 * p, 0.34 * g, 'triangle');
        this.noise(dest, when, 0.05, 0.28 * g, { lp: 7000, type: 'highpass' });
        break;
    }
  }
}
