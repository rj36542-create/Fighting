import { P, mix, lightness, alpha as paintAlpha } from '../theme/palette';
import {SIGNATURE_COLORS} from '../fighters/colors';
import {ARENA_GRID as G,VIEW} from '../config/layout';
import {CELLS} from '../physics/boardGeometry';
import type {MatchEngine} from '../physics/engine';
import {drawBeveledTile} from './territoryTiles';
import {FLIP_TIME} from '../physics/territory';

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
  const fortress=mix(dark,P.DEEP_INK,.58);
  function box(x:number,y:number,w:number,h:number,r:number,fill:string){
    c.beginPath();c.roundRect(x,y,w,h,r);c.fillStyle=fill;c.fill();
  }
  for(let k=0;k<5;k++){
    c.save();c.translate(k*S,0);
    c.beginPath();c.rect(0,0,S,H);c.clip();
    c.fillStyle=GAP;c.fillRect(0,0,S,H);
    // Preserve the original rounded extruded face and baked specular gradient.
    // The depth is contained inside the shared square footprint.
    const faceColor=k===Face.LOCKED_WALL?fortress:color;
    drawBeveledTile(c,0,0,S,H-4,faceColor,lightness(faceColor,.14),
      {flash:k===Face.FLIP_FLASH?.65:0});

    const template=templates.get(k===Face.FLIP_FLASH?Face.NORMAL:k);
    if(template){
      c.drawImage(makeTinted(template,k===Face.LOCKED_WALL?fortress:color),0,0);
    }
    if(k===Face.ARMORED&&!template){
      c.strokeStyle=P.LIGHT_AQUA;c.lineWidth=1.7;c.strokeRect(6,6,S-12,H-14);
      c.fillStyle=P.DEEP_INK;
      for(const x of [8,S-11])for(const y of [8,H-14])c.fillRect(x,y,3,3);
    }else if(k===Face.LOCKED_WALL&&!template){
      // Recessed dark cardstock plate with a lit bevel and four inset bolts.
      box(4,4,S-8,H-10,3,paintAlpha(P.DEEP_INK,0.5333));
      box(6,6,S-12,H-14,2.5,fortress);
      c.strokeStyle=paintAlpha(P.WARM_PAPER,0.2667);c.lineWidth=1.5;c.beginPath();
      c.moveTo(7,H-10);c.lineTo(7,7);c.lineTo(S-7,7);c.stroke();
      c.strokeStyle=paintAlpha(P.DEEP_INK,0.6667);c.beginPath();
      c.moveTo(S-7,8);c.lineTo(S-7,H-10);c.lineTo(7,H-10);c.stroke();
      for(const x of [10,S-10])for(const y of [10,H-13]){
        c.fillStyle=P.DEEP_INK;c.beginPath();c.arc(x,y,2.7,0,2*Math.PI);c.fill();
        c.fillStyle=paintAlpha(P.WARM_PAPER,0.4196);c.beginPath();c.arc(x-.6,y-.6,1.3,0,2*Math.PI);c.fill();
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
  readonly dirtyCells=new Set<number>();
  private keys=new Int16Array(CELLS.length).fill(-1);
  private frontlinePath=new Path2D();
  frontlineRebuilds=0;
  private flashes=new Uint16Array(24);
  private dirtyRows=new Uint32Array(G.rows);
  private lockAt=new Float32Array(CELLS.length).fill(-1);
  private cutPaths=[new Path2D(),new Path2D()];
  private cutKeys=new Uint8Array(CELLS.length);
  private cutCount=0;
  private layer:C;
  private match?:MatchEngine;
  private tiles:HTMLCanvasElement[]=[];
  blits=0;redraws=0;activePops=0;
  constructor(){
    // Cache coordinates are local (0,0). DPR is applied only by the main
    // canvas transform; the cache is never translated by boardX or boardY.
    this.boardCache.width=G.boardW;this.boardCache.height=G.boardH;
    this.layer=this.boardCache.getContext('2d',{alpha:false})!;
  }
  draw(c:C,e:MatchEngine){
    const t=e.territory;
    // Render at the destination pixel density: no full-size texture reduction
    // on every mobile frame. Resize invalidates the cache exactly once.
    const w=Math.max(1,Math.round(G.boardW*c.canvas.width/VIEW.W));
    const h=Math.max(1,Math.round(G.boardH*c.canvas.height/VIEW.H));
    if(this.boardCache.width!==w||this.boardCache.height!==h){
      this.boardCache.width=w;
      this.boardCache.height=h;
      this.keys.fill(-1);
    }
    const sx=w/G.boardW,sy=h/G.boardH;
    if(this.match!==e){
      this.match=e;this.keys.fill(-1);this.lockAt.fill(-1);
      this.tiles=e.sideColors.map((color,i)=>sheet(color,e.sideTiles[i]));
    }
    let changed=false,cutChanged=false;this.activePops=0;this.cutCount=0;
    for(let i=0;i<t.total;i++){
      const face=t.locked[i]?Face.LOCKED_WALL:t.cutSince[i]>=0?Face.UNSTABLE_CUT:t.armor[i]>1?Face.ARMORED:Face.NORMAL;
      const cut=face===Face.UNSTABLE_CUT?(e.time-t.cutSince[i]>=2.2?2:1):0;
      if(cut)this.cutCount++;
      if(cut!==this.cutKeys[i]){this.cutKeys[i]=cut;cutChanged=true;}
      const key=t.owners[i]*5+face;
      if(key!==this.keys[i]){
        if(this.keys[i]>=0&&face===Face.LOCKED_WALL&&this.keys[i]%5!==Face.LOCKED_WALL)this.lockAt[i]=e.time;
        if(Math.floor(this.keys[i]/5)!==t.owners[i]){
          changed=true;
          // Border ink straddles two tiles. Invalidate both halves of any
          // changed edge, including diagonal cap/join pixels at the corners.
          const col=i%W,row=Math.floor(i/W);
          for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){
            const x=col+dx,y=row+dy;if(x>=0&&x<W&&y>=0&&y<G.rows)this.dirtyCells.add(y*W+x);
          }
        }
        this.dirtyCells.add(i);this.keys[i]=key;
      }
      // Locked faces are permanent: never cover them with a transient
      // capture animation. Reconnection uses the same tile-centered flash.
      if(((!t.locked[i]&&(t.flipTimers[i]>0||t.reconnectTimers[i]>0))||(this.lockAt[i]>=0&&e.time-this.lockAt[i]<.14))&&this.activePops<this.flashes.length)
        this.flashes[this.activePops++]=i;
    }
    this.redraws=this.dirtyCells.size;
    const dirtyPath=this.redraws?new Path2D():null;
    this.dirtyRows.fill(0);
    for(const i of this.dirtyCells){
      const col=i%W,row=Math.floor(i/W);
      const x=Math.round(col*S*sx),y=Math.round(row*H*sy);
      const x2=Math.round((col+1)*S*sx),y2=Math.round((row+1)*H*sy);
      this.layer.drawImage(this.tiles[t.owners[i]],this.keys[i]%5*S,0,S,H,x,y,x2-x,y2-y);
      this.dirtyRows[row]|=1<<col;
    }
    this.dirtyCells.clear();
    if(dirtyPath)for(let row=0;row<G.rows;row++){
      const mask=this.dirtyRows[row];if(!mask)continue;
      const y=Math.round(row*H*sy),y2=Math.round((row+1)*H*sy);
      for(let col=0;col<W;){
        if(!(mask&(1<<col))){col++;continue;}
        const start=col;while(col<W&&(mask&(1<<col)))col++;
        const x=Math.round(start*S*sx),x2=Math.round(col*S*sx);dirtyPath.rect(x,y,x2-x,y2-y);
      }
    }
    if(changed){
      const path=new Path2D();
      // Use the simulation's actual shared edge coordinates, once per edge.
      for(let i=0;i<t.total;i++)for(const edge of CELLS[i].edges){
        if(edge.neighbor>i&&t.owners[i]!==t.owners[edge.neighbor]){
          path.moveTo(edge.a.x,edge.a.y);path.lineTo(edge.b.x,edge.b.y);
        }
      }
      this.frontlinePath=path;this.frontlineRebuilds++;
    }
    if(dirtyPath){
      // Composite edge ink into exactly the refreshed pixels of the opaque
      // board. No second full-size transparent canvas upload/blit per frame.
      const edgeCtx=this.layer;
      edgeCtx.save();edgeCtx.clip(dirtyPath);
      edgeCtx.setTransform(sx,0,0,sy,-G.boardX*sx,-G.boardY*sy);
      edgeCtx.lineJoin='round';edgeCtx.lineCap='round';
      edgeCtx.strokeStyle='rgba(22,12,7,.65)';edgeCtx.lineWidth=9;edgeCtx.stroke(this.frontlinePath);
      edgeCtx.strokeStyle='rgba(255,248,223,.55)';edgeCtx.lineWidth=6;edgeCtx.stroke(this.frontlinePath);
      edgeCtx.strokeStyle='#fff8e7';edgeCtx.lineWidth=3;edgeCtx.stroke(this.frontlinePath);
      edgeCtx.restore();
    }
    c.save();c.beginPath();c.rect(G.boardX,G.boardY,G.boardW,G.boardH);c.clip();
    c.drawImage(this.boardCache,G.boardX,G.boardY,G.boardW,G.boardH);this.blits++;
    // Only two batched cut paths; pulsing does not invalidate the board cache.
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
    for(let k=0;k<this.activePops;k++){
      const i=this.flashes[k],p=CELLS[i].center;
      const locking=t.locked[i]!==0;
      const f=Math.min(1,locking?1-(e.time-this.lockAt[i])/.14:Math.max(t.flipTimers[i]/FLIP_TIME,t.reconnectTimers[i]/.22));
      const scale=1+(locking?.15:.13)*f*f,w=S*scale,h=H*scale,x=p.x-w/2,y=p.y-h/2;
      c.save();c.beginPath();c.rect(p.x-S/2+4,p.y-H/2+4,S-8,H-8);c.clip();
      c.save();c.globalAlpha=f*.5;c.fillStyle=P.DEEP_INK;c.fillRect(x+2,y+2,w,h);c.restore();
      c.drawImage(this.tiles[t.owners[i]],this.keys[i]%5*S,0,S,H,x,y,w,h);
      if(!locking){c.save();c.globalAlpha=.72*f;c.drawImage(this.tiles[t.owners[i]],Face.FLIP_FLASH*S,0,S,H,x,y,w,h);c.restore();}
      c.restore();
    }
    c.restore();
  }
}
