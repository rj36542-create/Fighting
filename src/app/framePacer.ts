/** Display-rate-independent fixed-step scheduler. 90/120Hz panels do not
 * produce extra render work. Fractional remainder avoids 45Hz on 90Hz panels.
 *
 * Real-time rule: every millisecond of wall time up to MAX_FRAME_GAP_MS is
 * turned into simulation steps (up to MAX_STEPS_PER_FRAME). The pacer never
 * throws away game time at low FPS, so slow devices stay at 1.00× speed.
 * Only a true suspension gap (tab hidden / app backgrounded) is discarded. */
export const FRAME_MS=1000/60;
/** 250ms of wall time = 15 fixed 1/60s steps. */
export const MAX_FRAME_GAP_MS=250;
export const MAX_STEPS_PER_FRAME=Math.floor(MAX_FRAME_GAP_MS/FRAME_MS);
export class FramePacer {
  private last=-1;
  private acc=0;
  reset(){this.last=-1;this.acc=0;}
  advance(now:number):number {
    if(this.last<0){this.last=now;return 0;}
    const gap=Math.max(0,now-this.last);
    this.last=now;
    // Backgrounded tabs / paused WebViews report huge gaps; drop only those.
    this.acc+=Math.min(gap,MAX_FRAME_GAP_MS);
    const steps=Math.min(MAX_STEPS_PER_FRAME,Math.floor((this.acc+.0001)/FRAME_MS));
    this.acc=Math.max(0,this.acc-steps*FRAME_MS);
    return steps;
  }
}
export interface FrameSample {simMs:number;boardMs:number;vfxMs:number;totalMs:number;fps:number;simSpeed:number}
export class FrameProfiler {
  readonly latest:FrameSample={simMs:0,boardMs:0,vfxMs:0,totalMs:0,fps:0,simSpeed:1};
  private start=0;private frames=0;
  record(ts:number,simMs:number,boardMs:number,vfxMs:number,totalMs:number,simSpeed=1){
    if(!this.frames)this.start=ts;
    this.frames++;
    const s=this.latest;s.simMs=simMs;s.boardMs=boardMs;s.vfxMs=vfxMs;s.totalMs=totalMs;s.simSpeed=simSpeed;
    s.fps=this.frames>1?(this.frames-1)*1000/Math.max(1,ts-this.start):0;
    if(ts-this.start>=1000){this.start=ts;this.frames=1;}
  }
}
