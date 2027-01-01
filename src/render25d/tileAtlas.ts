import { P, mix, lightness, alpha as paintAlpha } from '../theme/palette';
import {SIGNATURE_COLORS} from '../fighters/colors';
import {ARENA_GRID as G,VIEW} from '../config/layout';
import {CELLS} from '../physics/boardGeometry';
import type {MatchEngine} from '../physics/engine';
import {drawBeveledTile} from './territoryTiles';
import type {ArenaArt} from './arenas';

type C=CanvasRenderingContext2D;
export const enum TileFace { NORMAL, FLIP_FLASH, ARMORED, UNSTABLE_CUT, LOCKED_WALL }
const Face= {
  NORMAL:TileFace.NORMAL, FLIP_FLASH:TileFace.FLIP_FLASH,
  ARMORED:TileFace.ARMORED, UNSTABLE_CUT:TileFace.UNSTABLE_CUT,
  LOCKED_WALL:TileFace.LOCKED_WALL,
};
const cream=P.WARM_PAPER;
const S=G.cellSize,H=G.cellSize,W=G.cols;
const GAP = "#24150d"; // historical recessed walnut board
const atlas=new Map<string,HTMLCanvasElement>();
const templates=new Map<TileFace,HTMLImageElement>();
let boot:Promise<void>|undefined;

/** Optional templates are local, neutral-color, square die-cut PNGs.
 * Missing or invalid assets are deliberately nonfatal. Relative URLs
 * work with the Pages base path and Capacitor's local asset server.
 */
async function loadTemplate(face:TileFace,file:string){
  try{
    const response=await fetch(new URL('assets/tiles/'+file,document.baseURI));
    if(!response.ok)return;
    const blob=await response.blob();
    if(blob.type!=='image/png')return;
    const url=URL.createObjectURL(blob);
    try{
      const img=new Image();img.src=url;await img.decode();
      if(img.naturalWidth>0&&img.naturalHeight>0)templates.set(face,img);
    }finally{URL.revokeObjectURL(url);}
  }catch{/* Always retain the procedural fallback. */}
}

function makeTinted(img:HTMLImageElement,color:string):HTMLCanvasElement{
  const cv=document.createElement('canvas');cv.width=S;cv.height=H;
  const c=cv.getContext('2d')!;
  c.drawImage(img,0,0,S,H);
  // Preserve the supplied template's luminance and alpha, adding the
  // permanent faction tint to its surface instead of flattening its relief.
  c.globalCompositeOperation='multiply';c.fillStyle=color;c.fillRect(0,0,S,H);
  c.globalCompositeOperation='destination-in';c.drawImage(img,0,0,S,H);
  return cv;
}

function sheet(color:string,dark:string){
  const key=color+'|'+dark,cached=atlas.get(key);if(cached)return cached;
  const cv=document.createElement('canvas');cv.width=S*5;cv.height=H;
  const c=cv.getContext('2d')!;
  // Sleek deep ink-steel for locked outer tiles: dark-beveled, never muddy brown.
  const fortress=mix(dark,'#0B1119',.78);
  function box(x:number,y:number,w:number,h:number,r:number,fill:string){
    c.beginPath();c.roundRect(x,y,w,h,r);c.fillStyle=fill;c.fill();
  }
  for(let k=0;k<5;k++){
    c.save();c.translate(k*S,0);
    c.beginPath();c.rect(0,0,S,H);c.clip();
    c.fillStyle=k===Face.LOCKED_WALL?'#0E141D':GAP;c.fillRect(0,0,S,H);
    // Preserve the original rounded extruded face and baked specular gradient.
    // The depth is contained inside the shared square footprint.
    const faceColor=k===Face.LOCKED_WALL?fortress:color;
    drawBeveledTile(c,0,0,S,H-4,faceColor,k===Face.LOCKED_WALL?lightness(faceColor,.28):lightness(faceColor,.20),
      {flash:k===Face.FLIP_FLASH?.65:0});

    const template=templates.get(k===Face.FLIP_FLASH?Face.NORMAL:k);
    if(template&&k!==Face.LOCKED_WALL){
      c.drawImage(makeTinted(template,color),0,0);
    }
    if(k===Face.ARMORED&&!template){
      c.strokeStyle=P.LIGHT_AQUA;c.lineWidth=1.7;c.strokeRect(6,6,S-12,H-14);
      c.fillStyle=P.DEEP_INK;
      for(const x of [8,S-11])for(const y of [8,H-14])c.fillRect(x,y,3,3);
    }else if(k===Face.LOCKED_WALL){
      // Steel-recessed plate with a cool lit bevel and four inset rivets.
      box(4,4,S-8,H-10,3,paintAlpha(P.DEEP_INK,0.85));
      box(6,6,S-11,H-13,2.5,fortress);
      const plate=c.createLinearGradient(6,6,S-6,H-12);
      plate.addColorStop(0,'rgba(120,152,190,0.30)');
      plate.addColorStop(.5,'rgba(30,44,62,0.05)');
      plate.addColorStop(1,'rgba(0,0,0,0.35)');
      c.save();c.beginPath();c.roundRect(6,6,S-12,H-14,2.5);c.clip();
      c.fillStyle=plate;c.fillRect(6,6,S,H);
      c.fillStyle='rgba(160,196,235,0.30)';c.fillRect(7,7,S-14,2);
      c.fillStyle='rgba(0,0,0,0.40)';c.fillRect(7,H-13,S-14,3);
      c.restore();
      c.strokeStyle='rgba(140,178,220,0.34)';c.lineWidth=1.4;c.beginPath();
      c.moveTo(7.5,H-10);c.lineTo(7.5,7.5);c.lineTo(S-7.5,7.5);c.stroke();
      c.strokeStyle=paintAlpha(P.DEEP_INK,0.8);c.beginPath();
      c.moveTo(S-7.5,8);c.lineTo(S-7.5,H-10);c.lineTo(7.5,H-10);c.stroke();
      for(const x of [12,S-12])for(const y of [12,H-15]){
        c.fillStyle='#060A10';c.beginPath();c.arc(x,y,2.5,0,2*Math.PI);c.fill();
        c.fillStyle='rgba(176,208,240,0.55)';c.beginPath();c.arc(x-.6,y-.6,1.1,0,2*Math.PI);c.fill();
      }
    }else if(k===Face.UNSTABLE_CUT&&!template){
      c.setLineDash([5,4]);c.strokeStyle=cream;c.lineWidth=2;
      c.beginPath();c.roundRect(3,3,S-6,H-8,3);c.stroke();
    }

    c.restore();
  }
  atlas.set(key,cv);return cv;
}

/** Resolve optional assets, then bake all five faces for each signature color. */
export function bakeTiles():Promise<void>{
  return boot??=(async()=>{
    await Promise.all([
      loadTemplate(Face.NORMAL,'tile_base.png'),
      loadTemplate(Face.LOCKED_WALL,'tile_locked.png'),
      loadTemplate(Face.ARMORED,'tile_armored.png'),
      loadTemplate(Face.UNSTABLE_CUT,'tile_cut.png'),
    ]);
    atlas.clear();
    for(const [color,dark] of Object.values(SIGNATURE_COLORS))sheet(color,dark);
  })();
}

export class BoardCache {
  readonly boardCache=document.createElement('canvas');
  /** Single composite: wood frame + board + frontline. One blit per frame. */
  readonly sceneCache=document.createElement('canvas');
  readonly dirtyCells=new Set<number>();
  private keys=new Int16Array(CELLS.length).fill(-1);
  private readonly borderCache=document.createElement('canvas');
  private readonly borderLayer:C;
  frontlineRebuilds=0;
  private cutPaths=[new Path2D(),new Path2D()];
  private cutKeys=new Uint8Array(CELLS.length);
  private cutCount=0;
  private layer:C;
  private sceneLayer:C;
  private sceneDirty=true;
  private match?:MatchEngine;
  private arena?:ArenaArt;
  private tiles:HTMLCanvasElement[]=[];
  blits=0;redraws=0;
  sceneRebuilds=0;sceneBlits=0;
  constructor(){
    // Cache coordinates are local (0,0). DPR is applied only by the main
    // canvas transform; the cache is never translated by boardX or boardY.
    this.boardCache.width=G.boardW;this.boardCache.height=G.boardH;
    this.layer=this.boardCache.getContext('2d',{alpha:false})!;
    this.borderCache.width=G.boardW;this.borderCache.height=G.boardH;
    this.borderLayer=this.borderCache.getContext('2d')!;
    this.sceneCache.width=VIEW.W;this.sceneCache.height=VIEW.H;
    this.sceneLayer=this.sceneCache.getContext('2d',{alpha:false})!;
  }
  /** Compose wood frame + board + frontline into the one sceneCache. */
  private composeScene(w:number,h:number){
    const sc=this.sceneLayer;
    sc.setTransform(1,0,0,1,0,0);
    sc.fillStyle='#1a1109';sc.fillRect(0,0,w,h);
    sc.setTransform(w/VIEW.W,0,0,h/VIEW.H,0,0);
    this.arena?.drawBackground(sc);
    sc.setTransform(1,0,0,1,0,0);
    const bx=G.boardX*w/VIEW.W,by=G.boardY*h/VIEW.H,bw=G.boardW*w/VIEW.W,bh=G.boardH*h/VIEW.H;
    sc.save();sc.beginPath();sc.rect(bx,by,bw,bh);sc.clip();
    sc.drawImage(this.boardCache,bx,by,bw,bh);
    sc.drawImage(this.borderCache,bx,by,bw,bh);
    sc.restore();
    this.sceneRebuilds++;
  }
  drawScene(c:C,e:MatchEngine,arena:ArenaArt){
    const t=e.territory;
    // Render at the destination pixel density: no full-size texture reduction
    // on every mobile frame. Resize invalidates the caches exactly once.
    const sw=Math.max(1,c.canvas.width);
    const sh=Math.max(1,c.canvas.height);
    const w=Math.max(1,Math.round(G.boardW*c.canvas.width/VIEW.W));
    const h=Math.max(1,Math.round(G.boardH*c.canvas.height/VIEW.H));
    if(this.boardCache.width!==w||this.boardCache.height!==h){
      this.boardCache.width=this.borderCache.width=w;
      this.boardCache.height=this.borderCache.height=h;
      this.keys.fill(-1);this.sceneDirty=true;
    }
    if(this.sceneCache.width!==sw||this.sceneCache.height!==sh){
      this.sceneCache.width=sw;this.sceneCache.height=sh;
      this.sceneDirty=true;
    }
    if(this.arena!==arena){this.arena=arena;this.sceneDirty=true;}
    const sx=w/G.boardW,sy=h/G.boardH;
    if(this.match!==e){
      this.match=e;this.keys.fill(-1);this.sceneDirty=true;
      this.tiles=e.sideColors.map((color,i)=>sheet(color,e.sideTiles[i]));
    }
    let changed=false,cutChanged=false;this.cutCount=0;
    for(let i=0;i<t.total;i++){
      const face=t.locked[i]?Face.LOCKED_WALL:t.cutSince[i]>=0?Face.UNSTABLE_CUT:t.armor[i]>1?Face.ARMORED:Face.NORMAL;
      const cut=face===Face.UNSTABLE_CUT?(e.time-t.cutSince[i]>=2.2?2:1):0;
      if(cut)this.cutCount++;
      if(cut!==this.cutKeys[i]){this.cutKeys[i]=cut;cutChanged=true;}
      const key=t.owners[i]*5+face;
      if(key!==this.keys[i]){
        if(Math.floor(this.keys[i]/5)!==t.owners[i])changed=true;
        this.dirtyCells.add(i);this.keys[i]=key;
      }
    }
    this.redraws=this.dirtyCells.size;
    for(const i of this.dirtyCells){
      const col=i%W,row=Math.floor(i/W);
      const x=Math.round(col*S*sx),y=Math.round(row*H*sy);
      const x2=Math.round((col+1)*S*sx),y2=Math.round((row+1)*H*sy);
      this.layer.drawImage(this.tiles[t.owners[i]],this.keys[i]%5*S,0,S,H,x,y,x2-x,y2-y);
    }
    if(this.redraws>0)this.sceneDirty=true;
    this.dirtyCells.clear();
    // The glowing white frontline is rebuilt ONLY when ownership changed.
    if(changed&&this.redraws>0){
      const path=new Path2D();
      // Use the simulation's actual shared edge coordinates, once per edge.
      for(let i=0;i<t.total;i++)for(const edge of CELLS[i].edges){
        if(edge.neighbor>i&&t.owners[i]!==t.owners[edge.neighbor]){
          path.moveTo(edge.a.x,edge.a.y);path.lineTo(edge.b.x,edge.b.y);
        }
      }
      const edgeCtx=this.borderLayer;
      edgeCtx.clearRect(0,0,w,h);
      edgeCtx.save();edgeCtx.setTransform(sx,0,0,sy,-G.boardX*sx,-G.boardY*sy);
      edgeCtx.lineJoin='round';edgeCtx.lineCap='round';
      // Three smooth solid passes (zero blur, zero corner beads):
      // 1) 8px cream-white outer glow, 2) 4.5px bright white mid, 3) 2.2px #FFFFFF core.
      edgeCtx.strokeStyle='rgba(255,246,214,0.28)';edgeCtx.lineWidth=8;edgeCtx.stroke(path);
      edgeCtx.strokeStyle='rgba(255,255,255,0.60)';edgeCtx.lineWidth=4.5;edgeCtx.stroke(path);
      edgeCtx.strokeStyle='#FFFFFF';edgeCtx.lineWidth=2.2;edgeCtx.stroke(path);
      edgeCtx.restore();this.frontlineRebuilds++;this.sceneDirty=true;
    }
    if(this.sceneDirty){this.composeScene(sw,sh);this.sceneDirty=false;}
    // Full-screen single blit of the static composite.
    c.drawImage(this.sceneCache,0,0,VIEW.W,VIEW.H);this.sceneBlits++;this.blits++;
    // Only two batched cut paths; pulsing does not invalidate the scene cache.
    if(cutChanged){
      this.cutPaths[0]=new Path2D();this.cutPaths[1]=new Path2D();
      for(let i=0;i<t.total;i++)if(this.cutKeys[i]){
        const p=CELLS[i].center;
        this.cutPaths[this.cutKeys[i]-1].rect(p.x-S/2+3,p.y-H/2+3,S-6,H-6);
      }
    }
    if(this.cutCount){
      c.save();c.setLineDash([5,4]);c.lineWidth=2.5;
      for(let k=0;k<2;k++){c.strokeStyle=P.BADGE_RED;c.globalAlpha=.4+.6*(.5+.5*Math.sin(e.time*Math.PI*2*(k?8:4)));c.stroke(this.cutPaths[k]);}
      c.restore();
    }
  }
}
