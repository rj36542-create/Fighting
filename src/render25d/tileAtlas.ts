import {ARENA} from '../config/layout';
import {CELL_W as S,GRID_COLS as W,GRID_ROWS as R,CELLS} from '../physics/boardGeometry';
import type {MatchEngine} from '../physics/engine';
import {paperGrainPattern} from './paper';
import {FLIP_TIME} from '../physics/territory';

type C=CanvasRenderingContext2D;
const enum Face { NORMAL, FLIP_FLASH, ARMORED, UNSTABLE_CUT, LOCKED_WALL }
const cream='#F6F1E7', ink='#211820';
/** Hand-cut jitter: every logical vertex moves at most ±2.5px, seeded once per board. */
const JITTER=2.5, JITTER_SEED=0x5eed1a7e;
/** Cardstock bevel: 4.5px dark bottom edge and 2px top-light rim at 1080 virtual px
 * (~1.7px / 0.75px in a 720-high frame), with a thin 0.85px ink seam. */
const LIP=4.5, SEAM=0.85, RIM=2.0;
interface CellShape { quad:Path2D; face:Path2D; cx:number; cy:number; x:number; y:number;
  x00:number;y00:number;x10:number;y10:number;x11:number;y11:number;x01:number;y01:number }
let shapes:CellShape[]|null=null;
let grainKey:C|null=null, grainPattern:CanvasPattern|null=null;

function mulberry(state:number){return()=>{state|=0;state=state+0x6d2b79f5|0;let t=Math.imul(state^state>>>15,1|state);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296;};}

function ensureShapes():CellShape[]{
  if(shapes)return shapes;
  const rnd=mulberry(JITTER_SEED);
  // One shared vertex lattice so neighbouring tiles always meet with no gaps.
  const vx=new Float32Array((W+1)*(R+1)), vy=new Float32Array((W+1)*(R+1));
  for(let r=0;r<=R;r++)for(let c=0;c<=W;c++){
    const k=r*(W+1)+c;
    const jx=(rnd()*2-1)*JITTER, jy=(rnd()*2-1)*JITTER;
    // Boundary vertices only jitter inward so the board stays inside its frame.
    vx[k]=ARENA.x+c*S+(c===0?Math.abs(jx):c===W?-Math.abs(jx):jx);
    vy[k]=ARENA.y+r*S+(r===0?Math.abs(jy):r===R?-Math.abs(jy):jy);
  }
  shapes=[];
  for(let i=0;i<CELLS.length;i++){
    const c=i%W,r=Math.floor(i/W);
    const k00=r*(W+1)+c,k10=k00+1,k01=k00+W+1,k11=k01+1;
    const x00=vx[k00],y00=vy[k00],x10=vx[k10],y10=vy[k10],x11=vx[k11],y11=vy[k11],x01=vx[k01],y01=vy[k01];
    const quad=new Path2D();
    quad.moveTo(x00,y00);quad.lineTo(x10,y10);quad.lineTo(x11,y11);quad.lineTo(x01,y01);quad.closePath();
    // Face sits LIP px above the bottom edge, exposing the dark cardstock edge below it.
    const face=new Path2D();
    face.moveTo(x00,y00);face.lineTo(x10,y10);face.lineTo(x11,y11-LIP);face.lineTo(x01,y01-LIP);face.closePath();
    shapes.push({quad,face,cx:CELLS[i].center.x,cy:CELLS[i].center.y,x:ARENA.x+c*S,y:ARENA.y+r*S,
      x00,y00,x10,y10,x11,y11,x01,y01});
  }
  return shapes;
}
function grain(c:C):CanvasPattern|null{
  if(grainKey!==c){grainKey=c;grainPattern=paperGrainPattern(c);}
  return grainPattern;
}

/** Draw a single hand-cut tile onto any 2D context (boardCache or asset preview). */
export function paintTile(c:C,i:number,face:number,color:string,dark:string):void{
  const s=ensureShapes()[i];
  // Darker bottom cardstock edge: full quad, then the face slab sits LIP px higher.
  c.fillStyle=dark;c.fill(s.quad);
  // Face slab.
  c.fillStyle=face===Face.LOCKED_WALL?dark:color;c.fill(s.face);
  // Matte paper grain at 0.05 inside the face only.
  const g=grain(c);
  if(g){c.save();c.clip(s.face);c.globalAlpha=.05;c.fillStyle=g;c.fillRect(s.x-4,s.y-4,S+8,S+8);c.restore();}
  // Thin dark-ink cut seam (0.85px, much lighter than the old 1.5px grid).
  c.save();c.strokeStyle=ink;c.globalAlpha=.72;c.lineWidth=SEAM;c.lineJoin='round';c.stroke(s.quad);c.restore();
  // Directional bevel: bright top lip and softer left rim on the lit edges.
  c.save();c.lineCap='round';c.lineJoin='round';
  c.strokeStyle='#fff8da';c.globalAlpha=.85;c.lineWidth=RIM;
  c.beginPath();c.moveTo(s.x00+0.9,s.y00+1.15);c.lineTo(s.x10-0.9,s.y10+1.15);c.stroke();
  c.globalAlpha=.45;c.lineWidth=RIM*.6;
  c.beginPath();c.moveTo(s.x00+1.2,s.y00+1.4);c.lineTo(s.x01+1.2,s.y01-LIP-1.2);c.stroke();
  // Darker inner edge just above the bottom lip makes the tile thickness read.
  c.strokeStyle='#160d14';c.globalAlpha=.4;c.lineWidth=1.1;
  c.beginPath();c.moveTo(s.x01+0.9,s.y01-LIP-0.8);c.lineTo(s.x11-0.9,s.y11-LIP-0.8);c.stroke();
  c.restore();
  if(face===Face.ARMORED){
    c.save();c.strokeStyle='#b8ffff';c.lineWidth=2;c.strokeRect(s.x+5,s.y+8,S-10,S-15);
    c.fillStyle='#dfffff';for(const x of [s.x+8,s.x+S-11])for(const y of [s.y+11,s.y+S-16])c.fillRect(x,y,3,3);
    c.restore();
  }else if(face===Face.LOCKED_WALL){
    c.save();c.lineWidth=4;c.strokeStyle=ink;c.strokeRect(s.x+3,s.y+6,S-6,S-10);
    c.beginPath();c.moveTo(s.x+7,s.y+10);c.lineTo(s.x+S-7,s.y+S-11);c.moveTo(s.x+S-7,s.y+10);c.lineTo(s.x+7,s.y+S-11);
    c.strokeStyle=color;c.lineWidth=2;c.stroke();c.restore();
  }else if(face===Face.FLIP_FLASH||face===Face.UNSTABLE_CUT){
    c.save();if(face===Face.UNSTABLE_CUT)c.setLineDash([7,5]);
    c.strokeStyle=cream;c.lineWidth=3;c.beginPath();c.roundRect(s.x+3,s.y+6,S-6,S-11,4);c.stroke();c.restore();
  }
}

/** Kept for boot compatibility: warms the seeded vertex lattice before first paint. */
export function bakeTiles(){ensureShapes();}

export class BoardCache {
  readonly boardCache=document.createElement('canvas');
  readonly dirtyCells=new Set<number>();
  private keys=new Int16Array(CELLS.length).fill(-1);
  private outlines=new Path2D();
  private flashes=new Uint16Array(28);
  private layer:C;
  private match?:MatchEngine;
  private colors:string[]=[];
  private darks:string[]=[];
  blits=0; redraws=0; activePops=0;
  constructor(){
    this.boardCache.width=ARENA.w;this.boardCache.height=ARENA.h;
    this.layer=this.boardCache.getContext('2d',{alpha:false})!;
    this.layer.fillStyle=ink;this.layer.fillRect(0,0,ARENA.w,ARENA.h);
    ensureShapes();
  }
  frontline(c:C){
    c.save();c.lineWidth=3;c.strokeStyle=cream;c.stroke(this.outlines);c.restore();
  }
  draw(c:C,e:MatchEngine){
    const t=e.territory;
    if(this.match!==e){
      this.match=e;this.keys.fill(-1);
      this.colors=e.sideColors.slice();this.darks=e.sideTiles.slice();
    }
    let changed=false;
    this.activePops=0;
    for(let i=0;i<t.total;i++){
      const face=t.locked[i]?Face.LOCKED_WALL:t.cutSince[i]>=0?Face.UNSTABLE_CUT:t.armor[i]>1?Face.ARMORED:Face.NORMAL;
      const key=t.owners[i]*5+face;
      if(key!==this.keys[i]){
        if(Math.floor(this.keys[i]/5)!==t.owners[i])changed=true;
        this.dirtyCells.add(i);this.keys[i]=key;
      }
      if((t.flipTimers[i]>0||t.reconnectTimers[i]>.23)&&this.activePops<28)this.flashes[this.activePops++]=i;
    }
    this.redraws=this.dirtyCells.size;
    for(const i of this.dirtyCells){
      paintTile(this.layer,i,this.keys[i]%5,this.colors[t.owners[i]],this.darks[t.owners[i]]);
    }
    this.dirtyCells.clear();
    if(changed){
      const path=this.outlines=new Path2D();
      for(let i=0;i<t.total;i++){
        const x=ARENA.x+i%W*S,y=ARENA.y+Math.floor(i/W)*S;
        if(i%W<W-1&&t.owners[i]!==t.owners[i+1]){path.moveTo(x+S,y);path.lineTo(x+S,y+S);}
        if(i+W<t.total&&t.owners[i]!==t.owners[i+W]){path.moveTo(x,y+S);path.lineTo(x+S,y+S);}
      }
    }
    // Single board blit per frame; only dirty cells were repainted above.
    c.drawImage(this.boardCache,ARENA.x,ARENA.y);this.blits++;
    c.save();
    // 110ms papercraft slap-pop: scale 1.12 -> 1.0 with a cream flash fading to 0.
    const sh=ensureShapes();
    for(let k=0;k<this.activePops;k++){
      const i=this.flashes[k],s=sh[i];
      const f=Math.min(1,Math.max(t.flipTimers[i]/FLIP_TIME,(t.reconnectTimers[i]-.23)/.11));
      const d=S*(1+.12*f*f);
      c.save();
      c.translate(ARENA.x+s.cx,ARENA.y+s.cy);c.scale(d/S,d/S);c.translate(-s.cx,-s.cy);
      c.fillStyle=this.colors[t.owners[i]];c.fill(s.face);
      c.globalAlpha=.9*f;c.fillStyle=cream;c.fill(s.face);
      c.restore();
    }
    c.save();c.translate(4,6);c.lineWidth=4;c.strokeStyle='#23131865';c.stroke(this.outlines);c.restore();
    this.frontline(c);c.restore();
  }
}
export {Face as TileFace, LIP as TILE_LIP, SEAM as TILE_SEAM, RIM as TILE_RIM};
