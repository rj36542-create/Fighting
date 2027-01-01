import {Rng} from '../physics/rng';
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
  private rng:Rng;
  constructor(readonly theme:ArenaTheme,private readonly seed=1){this.rng=new Rng((seed^0xa11ce)>>>0);}
  drawBackground(c:CanvasRenderingContext2D):void {
    const w=Math.max(1,Math.round(c.canvas.width*BG_W/VIEW.W));
    const h=Math.max(1,Math.round(c.canvas.height*BG_H/VIEW.H));
    if(!this.bg||this.bg.width!==w||this.bg.height!==h){
      const cv=document.createElement('canvas');cv.width=w;cv.height=h;
      const g=cv.getContext('2d',{alpha:false})!;
      g.setTransform(w/BG_W,0,0,h/BG_H,-BG_OFFSET_X*w/BG_W,-BG_OFFSET_Y*h/BG_H);
      this.rng=new Rng((this.seed^0xa11ce)>>>0);
      this.paintTable(g);this.paintBoardFrame(g);this.bg=cv;
    }
    // The opaque arena covers most of the mat. Blit only the visible wood and
    // rim, eliminating a full-screen overdraw beneath every board frame.
    const source=this.bg,dx=source.width/BG_W,dy=source.height/BG_H;
    const cut=(x:number,y:number,rw:number,rh:number)=>{
      c.drawImage(source,(x-BG_OFFSET_X)*dx,(y-BG_OFFSET_Y)*dy,rw*dx,rh*dy,x,y,rw,rh);
    };
    const {x,y,w:aw,h:ah}=ARENA;
    cut(0,0,VIEW.W,y+1);cut(0,y+ah-1,VIEW.W,VIEW.H-y-ah+1);
    cut(0,y,x+1,ah);cut(x+aw-1,y,VIEW.W-x-aw+1,ah);
  }
  private paintTable(ctx: CanvasRenderingContext2D): void {
    const x0 = BG_OFFSET_X;
    const y0 = BG_OFFSET_Y;
    // Base walnut surface.
    const g = ctx.createLinearGradient(x0, y0, x0 + BG_W, y0 + BG_H);
    g.addColorStop(0, '#3a2417');
    g.addColorStop(0.45, '#2c1a11');
    g.addColorStop(1, '#1a0f0a');
    ctx.fillStyle = g;
    ctx.fillRect(x0, y0, BG_W, BG_H);

    // Horizontal planks with soft grain.
    const plankH = 150;
    for (let y = y0; y < y0 + BG_H; y += plankH) {
      const row = Math.floor((y - y0) / plankH);
      const tone = 0.9 + ((row * 37) % 17) / 100;
      ctx.fillStyle = `rgba(${Math.round(70 * tone)}, ${Math.round(42 * tone)}, ${Math.round(26 * tone)}, 0.55)`;
      ctx.fillRect(x0, y, BG_W, plankH - 3);
      ctx.fillStyle = 'rgba(8, 5, 3, 0.5)';
      ctx.fillRect(x0, y + plankH - 3, BG_W, 3);
      // Grain streaks
      ctx.strokeStyle = 'rgba(20, 10, 6, 0.22)';
      for (let s = 0; s < 9; s++) {
        const gy = y + 12 + this.rng.next() * (plankH - 30);
        ctx.lineWidth = 1 + this.rng.next() * 1.5;
        ctx.beginPath();
        const gx0 = x0 + this.rng.next() * BG_W * 0.6;
        const len = 200 + this.rng.next() * 700;
        ctx.moveTo(gx0, gy);
        ctx.bezierCurveTo(gx0 + len * 0.3, gy + this.rng.range(-6, 6), gx0 + len * 0.6, gy + this.rng.range(-6, 6), gx0 + len, gy);
        ctx.stroke();
      }
    }

    // Warm spotlight from the top + vignette.
    const spot = ctx.createRadialGradient(VIEW.W / 2, 620, 120, VIEW.W / 2, 900, 1300);
    spot.addColorStop(0, 'rgba(255, 190, 110, 0.17)');
    spot.addColorStop(0.5, 'rgba(255, 160, 80, 0.05)');
    spot.addColorStop(1, 'rgba(0, 0, 0, 0.5)');
    ctx.fillStyle = spot;
    ctx.fillRect(x0, y0, BG_W, BG_H);

  }

  private paintBoardFrame(ctx: CanvasRenderingContext2D): void {
    const { x, y, w, h } = ARENA;
    ctx.save();
    // Deep drop shadow on the table.
    ctx.fillStyle = 'rgba(0,0,0,0.5)';
    roundRectPath(ctx, x - 8, y + 8, w + 24, h + 17, 25);
    ctx.fill();
    // Outer wooden frame.
    const frame = ctx.createLinearGradient(x, y, x + w, y + h);
    frame.addColorStop(0, '#5a3a24');
    frame.addColorStop(0.5, '#3a2416');
    frame.addColorStop(1, '#24150d');
    ctx.fillStyle = frame;
    roundRectPath(ctx, x - 16, y - 16, w + 32, h + 32, 25);
    ctx.fill();
    ctx.lineWidth = 5;
    ctx.strokeStyle = '#120b07';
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
