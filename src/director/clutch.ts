import type {MatchEngine} from '../physics/engine';

export const STOP_SECONDS=.8;
export class TimeStop {
  at:number|null=null;
  side=-1;
  elapsed=0;
  get active(){return this.at!==null && this.elapsed<STOP_SECONDS-1e-8;}
  pause(e:MatchEngine,dt:number,test=false){
    if(this.active)this.elapsed+=dt;
    if(this.at===null && !e.finished && !e.finalRushActive() && (test||e.time>15+1e-7)){
      for(let i=0;i<e.sideCount;i++){
        if(!e.getPrimary(i)?.alive || (!test && e.territory.frac(i)>=.18))continue;
        this.at=e.time;this.side=i;break;
      }
    }
    return this.active;
  }
}
export const tally=(cells:number,t:number)=>Math.floor(cells*Math.max(0,Math.min(1,(t-.25)/.8))+1e-7);
export const SHARDS=9;
