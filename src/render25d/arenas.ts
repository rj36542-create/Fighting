import {CUT} from '../theme/cutoutStyle';
import {roundRectPath} from './text';
import { ARENA, VIEW } from '../config/layout';
import { P, PALETTE, alpha } from '../theme/palette';
import type { ArenaTheme } from '../fighters/types';
export const BG_MARGIN={x:16,y:16} as const;
type Bounds={left:number;right:number;top:number;bottom:number};
type Rect={x:number;y:number;w:number;h:number};
const BG_OFFSET_X=-BG_MARGIN.x,BG_OFFSET_Y=-BG_MARGIN.y;
const BG_W=VIEW.W+BG_MARGIN.x*2,BG_H=VIEW.H+BG_MARGIN.y*2;
/** Historical V1 walnut scene (61ba1d1), baked once at the actual display
 * density. The modern arena rect is the only layout authority. */
export class ArenaArt {
  private bg:HTMLCanvasElement|null=null;
  constructor(readonly theme:ArenaTheme,_seed=1){}
  drawBackground(c:CanvasRenderingContext2D):void {
    const w=Math.max(1,Math.round(c.canvas.width*BG_W/VIEW.W));
    const h=Math.max(1,Math.round(c.canvas.height*BG_H/VIEW.H));
    if(!this.bg||this.bg.width!==w||this.bg.height!==h){
      const cv=document.createElement('canvas');cv.width=w;cv.height=h;
      const g=cv.getContext('2d',{alpha:false})!;
      g.setTransform(w/BG_W,0,0,h/BG_H,-BG_OFFSET_X*w/BG_W,-BG_OFFSET_Y*h/BG_H);
      this.paintTable(g);this.paintBoardFrame(g);this.bg=cv;
    }
    c.drawImage(this.bg,BG_OFFSET_X,BG_OFFSET_Y,BG_W,BG_H);
  }
  private paintTable(ctx: CanvasRenderingContext2D): void {
    const x0 = BG_OFFSET_X;
    const y0 = BG_OFFSET_Y;
    for(let i=0;i<14;i++){
      const y=y0+i*160;
      ctx.fillStyle=i%2?"#A85D35":"#B86B3E";ctx.fillRect(x0,y,BG_W,160);
      ctx.fillStyle="#713D2B";ctx.fillRect(x0,y,BG_W,4);
      ctx.fillStyle="#DB9158";ctx.fillRect(x0,y+4,BG_W,3);
    }

  }

  private paintBoardFrame(ctx: CanvasRenderingContext2D): void {
    const { x, y, w, h } = ARENA;
    ctx.save();
    // Deep drop shadow on the table.
    ctx.fillStyle = '#1C1C18';
    roundRectPath(ctx, x - 16 + CUT.dx, y - 16 + CUT.dy, w + 32, h + 32, 25);
    ctx.fill();
    // Outer wooden frame.
    ctx.fillStyle="#DC8342";
    roundRectPath(ctx, x - 16, y - 16, w + 32, h + 32, 25);
    ctx.fill();
    ctx.lineWidth = CUT.line;
    ctx.strokeStyle = CUT.ink;
    ctx.stroke();
    // Top bevel highlight.
    ctx.lineWidth = 4;
    ctx.strokeStyle = 'rgba(255, 205, 140, 0.35)';
    roundRectPath(ctx, x - 12, y - 12, w + 24, h + 24, 20);
    ctx.stroke();
    // Inner lip.
    ctx.fillStyle = '#0f0a07';
    roundRectPath(ctx, x - 4, y - 4, w + 8, h + 8, 8);
    ctx.fill();
    ctx.restore();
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
