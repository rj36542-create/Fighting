import {SIGNATURE_COLORS} from '../fighters/colors';
export type VfxId='slash'|'swing'|'clash'|'shockwave'|'explosion'|'smoke';
interface Entry {id:VfxId;src:string;frameW:number;frameH:number;frames:number;fps:number;columns:number}
interface Sheet {entry:Entry;image:CanvasImageSource;w:number;h:number}
interface Instance {id:VfxId;x:number;y:number;size:number;angle:number;start:number;end:number;color:string}
const sheets=new Map<VfxId,Sheet>();
const tinted=new Map<string,Sheet>();
const TINT_IDS:VfxId[]=['slash','swing','clash','shockwave'];
export const VFX_LIMIT=32;
let load:Promise<void>|undefined;
/** Load the six OpenVFX sheets only. Tinting happens lazily per match. */
export function preloadVfx():Promise<void>{
  return load??=(async()=>{
    const base=new URL('assets/vfx/',document.baseURI);
    const response=await fetch(new URL('manifest.json',base));if(!response.ok)throw Error('VFX manifest unavailable');
    const manifest:Entry[]=await response.json();
    await Promise.all(manifest.map(async entry=>{
      const image=new Image();image.src=new URL(entry.src,base).href;await image.decode();
      if(image.naturalWidth!==entry.columns*entry.frameW||image.naturalHeight<Math.ceil(entry.frames/entry.columns)*entry.frameH)throw Error('Invalid sprite sheet: '+entry.src);
      sheets.set(entry.id,{entry,image,w:entry.frameW,h:entry.frameH});
    }));
  })();
}
/** Lazily tint sheets for ONLY the 2-4 active fighters in the current match.
 * Canvases are reused on the next match; tints for inactive colors are evicted. */
export function prepareVfxTints(colors:readonly string[]):void{
  const wanted=new Set(colors.map(c=>c.toUpperCase()));
  for(const key of [...tinted.keys()]){
    const separator=key.lastIndexOf('|');
    const color=separator>=0?key.slice(separator+1):'';
    if(!wanted.has(color))tinted.delete(key);
  }
  for(const id of TINT_IDS){
    const sheet=sheets.get(id);if(!sheet)continue;
    const {entry,image}=sheet;
    for(const color of wanted){
      const key=id+'|'+color;if(tinted.has(key))continue;
      const cell=96,cv=document.createElement('canvas');
      cv.width=entry.columns*cell;cv.height=Math.ceil(entry.frames/entry.columns)*cell;
      const c=cv.getContext('2d')!;c.drawImage(image,0,0,cv.width,cv.height);
      c.globalCompositeOperation='source-atop';c.globalAlpha=.56;c.fillStyle=color;c.fillRect(0,0,cv.width,cv.height);
      tinted.set(key,{entry,image:cv,w:cell,h:cell});
    }
  }
}
/** Number of tinted sheet canvases currently alive (2-4 fighters x 4 sheets). */
export function tintedVfxCount():number{return tinted.size;}
/** All signature colors are still tintable on demand (kept for tooling). */
export function allSignatureColors():string[]{return Object.values(SIGNATURE_COLORS).map(([c])=>c);}
/** Shared 32-instance visual budget; simulation is not consulted or changed.
 * All frame selection is deterministic and each effect is one image blit. */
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
  draw(c:CanvasRenderingContext2D,id:VfxId,x:number,y:number,size:number,angle:number,progress:number,color='',opacity=1){
    if(this.draws>=VFX_LIMIT||progress<0||progress>=1||size<=0)return;
    const key=id+'|'+color.toUpperCase();
    const sheet=tinted.get(key)??sheets.get(id);if(!sheet)return;
    const {entry,image,w,h}=sheet,frame=Math.min(entry.frames-1,Math.floor(progress*entry.frames));
    const sx=frame%entry.columns*w,sy=Math.floor(frame/entry.columns)*h;
    c.save();c.translate(x,y);if(angle)c.rotate(angle);c.globalAlpha*=opacity;
    c.drawImage(image,sx,sy,w,h,-size/2,-size/2,size,size);c.restore();this.draws++;
  }
  drawPool(c:CanvasRenderingContext2D){
    for(const f of this.pool)if(this.time>=f.start&&this.time<f.end)this.draw(c,f.id,f.x,f.y,f.size,f.angle,(this.time-f.start)/(f.end-f.start),f.color);
  }
}
