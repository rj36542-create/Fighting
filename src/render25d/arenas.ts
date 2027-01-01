import {paperGrainPattern} from './paper';
import { ARENA, VIEW } from '../config/layout';
import { P, PALETTE, alpha } from '../theme/palette';
import type { ArenaTheme } from '../fighters/types';
export const BG_MARGIN={x:16,y:16} as const;
type Bounds={left:number;right:number;top:number;bottom:number};
type Rect={x:number;y:number;w:number;h:number};
/** One pre-baked sheet of painted mat and inked cardstock frame. */
export class ArenaArt {
  private bg:HTMLCanvasElement|null=null;
  constructor(readonly theme:ArenaTheme,_seed=1){}
  drawBackground(c:CanvasRenderingContext2D):void {
    if(!this.bg){
      const cv=document.createElement('canvas');cv.width=VIEW.W+32;cv.height=VIEW.H+32;
      const g=cv.getContext('2d')!;g.translate(16,16);
      g.fillStyle=P.NIGHT_TEAL;g.fillRect(-16,-16,cv.width,cv.height);
      const grain=paperGrainPattern(g);
      if(grain){g.save();g.globalAlpha=.05;g.fillStyle=grain;g.fillRect(-16,-16,cv.width,cv.height);g.restore();}
      const {x,y,w,h}=ARENA;
      g.fillStyle=P.DEEP_INK;g.fillRect(x-14+4,y-14+4,w+28,h+28);
      g.fillStyle=P.NIGHT_TEAL_DEEP;g.fillRect(x-14,y-14,w+28,h+28);
      g.strokeStyle=P.DEEP_INK;g.lineWidth=3;g.strokeRect(x-12,y-12,w+24,h+24);
      g.strokeStyle=P.ROOF_RUST;g.lineWidth=3;g.strokeRect(x-7,y-7,w+14,h+14);
      g.strokeStyle=P.WARM_PAPER;g.lineWidth=2;g.beginPath();g.moveTo(x-9,y+h+9);g.lineTo(x-9,y-9);g.lineTo(x+w+9,y-9);g.stroke();
      this.bg=cv;
    }
    c.drawImage(this.bg,-16,-16);
  }
  private band(c:CanvasRenderingContext2D,outer:Rect,inner:Rect,color:string):void {
    c.save();c.beginPath();c.rect(outer.x,outer.y,outer.w,outer.h);
    if(inner.w>0&&inner.h>0)c.rect(inner.x,inner.y,inner.w,inner.h);
    c.fillStyle=color;c.fill('evenodd');
    if(inner.w>0&&inner.h>0){c.lineWidth=5;c.strokeStyle=P.DEEP_INK;c.strokeRect(inner.x,inner.y,inner.w,inner.h);c.lineWidth=2;c.strokeStyle=P.MOON_CREAM;c.strokeRect(inner.x,inner.y,inner.w,inner.h);}
    c.restore();
  }
  drawHazards(c:CanvasRenderingContext2D,b:Bounds,inset:number,time:number):void {
    if(inset<=0)return;
    const outer={x:b.left,y:b.top,w:b.right-b.left,h:b.bottom-b.top};
    this.band(c,outer,{x:outer.x+inset,y:outer.y+inset,w:outer.w-2*inset,h:outer.h-2*inset},alpha(P.ROOF_RUST,.74+.14*Math.sin(time*5)));
  }
  drawClosingWalls(c:CanvasRenderingContext2D,outer:Rect,b:Bounds,_time:number):void {
    if(b.left-outer.x<=.5)return;
    this.band(c,outer,{x:b.left,y:b.top,w:b.right-b.left,h:b.bottom-b.top},P.NIGHT_TEAL_DEEP);
  }
}
export {PALETTE};
