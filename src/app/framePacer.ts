/** Display-rate-independent fixed-step scheduler. 90/120Hz panels do not
 * produce extra render work. Fractional remainder avoids 45Hz on 90Hz panels. */
export const FRAME_MS=1000/60;
export const MAX_STEPS_PER_FRAME=3;
export class FramePacer {
  private last=-1;
  private acc=0;
  reset(){this.last=-1;this.acc=0;}
  advance(now:number):number {
    if(this.last<0){this.last=now;return 0;}
    const dt=Math.max(0,Math.min(now-this.last,FRAME_MS*MAX_STEPS_PER_FRAME));
    this.last=now;this.acc=Math.min(this.acc+dt,FRAME_MS*MAX_STEPS_PER_FRAME);
    const steps=Math.min(MAX_STEPS_PER_FRAME,Math.floor((this.acc+.0001)/FRAME_MS));
    this.acc=Math.max(0,this.acc-steps*FRAME_MS);
    return steps;
  }
}
export interface FrameSample {simMs:number;boardMs:number;vfxMs:number;recorderMs:number;totalMs:number;fps:number}
export class FrameProfiler {
  readonly latest:FrameSample={simMs:0,boardMs:0,vfxMs:0,recorderMs:0,totalMs:0,fps:0};
  private start=0;private frames=0;
  record(ts:number,simMs:number,boardMs:number,vfxMs:number,recorderMs:number,totalMs:number){
    if(!this.frames)this.start=ts;
    this.frames++;
    const s=this.latest;s.simMs=simMs;s.boardMs=boardMs;s.vfxMs=vfxMs;s.recorderMs=recorderMs;s.totalMs=totalMs;
    s.fps=this.frames>1?(this.frames-1)*1000/Math.max(1,ts-this.start):0;
    if(ts-this.start>=1000){this.start=ts;this.frames=1;}
  }
}
