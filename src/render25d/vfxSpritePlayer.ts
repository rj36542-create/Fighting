import {CUT,castShadow} from '../theme/cutoutStyle';
import {P} from '../theme/palette';
export type VfxId='slash'|'swing'|'clash'|'shockwave'|'explosion'|'smoke';
interface Instance {id:VfxId;x:number;y:number;size:number;angle:number;start:number;end:number;color:string}
export const VFX_LIMIT=32;

// Authored vector silhouettes stay sharp at any wave radius. Paths are
// compiled once, independently of the number of factions in the match.
const art = new Map<VfxId,Path2D>();
export async function preloadVfx(){
  if(art.size||typeof Path2D==='undefined')return;
  art.set('slash',new Path2D('M-24 -47 Q66 -9 6 47 Q40 -4 -24 -47Z'));
  art.set('swing',new Path2D('M-31 -43 Q72 0 -21 43 Q47 -2 -31 -43Z'));
  art.set('clash',new Path2D('M-6 -16 L4 -46 10 -14 34 -31 17 -6 48 3 14 10 32 34 5 19 -9 46 -12 14 -39 29 -19 4 -47 -5 -16 -10 -27 -37Z'));
  art.set('explosion',new Path2D('M-8 -18 L1 -49 12 -24 38 -38 25 -8 49 4 19 13 33 43 3 22 -19 47 -19 18 -42 22 -25 1 -48 -20 -18 -14 -23 -40Z'));
  art.set('smoke',new Path2D('M-47 2l15 -6 -2 9Z M-23 -39l11 10 -9 4Z M23 -42l4 16 -10 -3Z M42 -6l-9 14 -5 -9Z M24 37l-11 -6 9 -5Z M-27 38l1 -14 9 6Z'));
  const path=new Path2D();
  for(const radius of [33,46]){path.moveTo(radius,0);path.arc(0,0,radius,0,2*Math.PI);}
  art.set('shockwave',path);
}
const steps=[.35,.86,1.15,.79,.37];
const sweep=[.45,.78,1,1.08,1.12];
const defaults=new Map<string,string>();
export function prepareVfxTints(colors:readonly string[]){
  defaults.clear();
  for(const color of colors)defaults.set(color,color.toLowerCase()===P.DEEP_INK.toLowerCase()?P.GOLD:color);
}
export class SpriteSheetVFXPlayer {
  private pool:Instance[]=Array.from({length:VFX_LIMIT},()=>({id:'clash',x:0,y:0,size:0,angle:0,start:-1,end:-1,color:''}));
  private cursor=0;
  private time=0;
  draws=0;
  beginFrame(time:number){this.time=time;this.draws=0;}
  spawn(id:VfxId,x:number,y:number,size:number,angle:number,start:number,duration:number,color=''){
    const fx=this.pool[this.cursor++%VFX_LIMIT];
    fx.id=id;fx.x=x;fx.y=y;fx.size=size;fx.angle=angle;fx.start=start;fx.end=start+duration;fx.color=color;
  }
  draw(c:CanvasRenderingContext2D,id:VfxId,x:number,y:number,size:number,angle:number,progress:number,color=''){
    if(this.draws>=VFX_LIMIT||progress<0||progress>=1||size<=0)return;
    const path=art.get(id);if(!path)return;
    const frame=Math.floor(progress*5);
    const arc=id==='slash'||id==='swing', ring=id==='shockwave';
    const end=progress>=.95?.25:progress>=.9?.55:1;
    const scale=size*(arc||ring||id==='smoke'?sweep:steps)[frame]*end/100;
    const paint=defaults.get(color)||color||P.GOLD;
    const turn=angle+(arc?(frame-2)*.29:id==='smoke'?frame*.31:0);
    const stroke=(ring?3.5+2*CUT.line:2*CUT.line)/scale;
    c.save();c.translate(x,y);c.rotate(turn);
    c.globalAlpha=1;c.lineJoin='round';
    c.save();castShadow(c,turn);c.scale(scale,scale);
    c.lineWidth=stroke;c.stroke(path);if(!ring)c.fill(path);c.restore();
    c.scale(scale,scale);c.strokeStyle=CUT.ink;c.lineWidth=stroke;c.stroke(path);
    if(ring){
      c.strokeStyle=paint;c.lineWidth=3.5/scale;c.stroke(path);
    }else{
      c.fillStyle=paint;c.fill(path);
      if(id!=='smoke'){
        c.scale(.67,.74);c.fillStyle=arc?P.WARM_PAPER:P.MOON_CREAM;c.fill(path);
      }
    }
    c.restore();this.draws++;
  }
  drawPool(c:CanvasRenderingContext2D){
    for(const f of this.pool)if(this.time>=f.start&&this.time<f.end)this.draw(c,f.id,f.x,f.y,f.size,f.angle,(this.time-f.start)/(f.end-f.start),f.color);
  }
}
