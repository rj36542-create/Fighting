import type { SfxEngine } from './sfxEngine';

export const CAPTURE_WINDOW = .025;
export function tier(count:number){
  return count>=7?'tile_burst':count>=2?'tile_crack':'tile_pop';
}

/** Use the fixed simulation clock. At 60 Hz the third tick is outside 25 ms. */
export class TileBatch {
  private count=0;
  private deadline=0;
  private index=0;
  tick(now:number, flips:number, dt:number, audio:SfxEngine, ending=false){
    if(this.count && now>=this.deadline)this.flush(now,audio);
    if(flips){
      if(!this.count)this.deadline=now+CAPTURE_WINDOW;
      this.count+=flips;
    }
    // Schedule ahead once no further frame can contribute to this window.
    if(this.count && (ending || now+dt>=this.deadline))this.flush(now,audio);
  }
  private flush(now:number,audio:SfxEngine){
    const type=tier(this.count);
    const pitch=(type==='tile_crack'?1.055:type==='tile_burst'?.96:1)+[-.018,.012,0,.021][this.index++%4];
    audio.play(type,{t:this.deadline,pitch,delay:Math.max(0,this.deadline-now)});
    this.count=0;
  }
}
