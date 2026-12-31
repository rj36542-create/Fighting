import {SIGNATURE_COLORS} from '../fighters/colors';
import {ARENA} from '../config/layout';
import {CELL_W as S,GRID_COLS as W,CELLS} from '../physics/boardGeometry';
import type {MatchEngine} from '../physics/engine';
import {paperGrainPattern} from './paper';
import {FLIP_TIME} from '../physics/territory';

type C=CanvasRenderingContext2D;
const enum Face { NORMAL, FLIP_FLASH, ARMORED, UNSTABLE_CUT, LOCKED_WALL }
const cream='#F6F1E7', ink='#211820';
const atlas=new Map<string,HTMLCanvasElement>();
function sheet(color:string,dark:string){
  const cached=atlas.get(color);if(cached)return cached;
  const cv=document.createElement('canvas');cv.width=S*5;cv.height=S;
  const c=cv.getContext('2d')!;
  function box(x:number,y:number,w:number,h:number,r:number,fill:string){
    c.beginPath();c.roundRect(x,y,w,h,r);c.fillStyle=fill;c.fill();
  }
  for(let k=0;k<5;k++){
    c.save();c.translate(k*S,0);
    c.fillStyle=ink;c.fillRect(0,0,S,S);
    box(.75,.75,S-1.5,S-1.5,5,dark);
    box(.75,.75,S-1.5,S-4,5,'#fff8da80');
    box(1.75,1.75,S-2.5,S-5,4,k===Face.LOCKED_WALL?dark:color);
    c.save();c.clip();c.globalAlpha=.05;c.fillStyle=paperGrainPattern(c)!;c.fillRect(0,0,S,S);c.restore();
    if(k===Face.ARMORED){
      c.strokeStyle='#b8ffff';c.lineWidth=2;c.strokeRect(5,5,S-10,S-12);
      c.fillStyle='#dfffff';for(const x of [8,S-11])for(const y of [8,S-13])c.fillRect(x,y,3,3);
    }else if(k===Face.LOCKED_WALL){
      c.lineWidth=4;c.strokeStyle=ink;c.strokeRect(3,3,S-6,S-7);
      c.beginPath();c.moveTo(7,7);c.lineTo(S-7,S-8);c.moveTo(S-7,7);c.lineTo(7,S-8);
      c.strokeStyle=color;c.lineWidth=2;c.stroke();
    }else if(k===Face.FLIP_FLASH||k===Face.UNSTABLE_CUT){
      if(k===Face.UNSTABLE_CUT)c.setLineDash([7,5]);
      c.strokeStyle=cream;c.lineWidth=3;c.beginPath();c.roundRect(3,3,S-6,S-8,4);c.stroke();
    }
    c.restore();
  }
  atlas.set(color,cv);return cv;
}
export function bakeTiles(){for(const [color,dark] of Object.values(SIGNATURE_COLORS))sheet(color,dark);}
export class BoardCache {
  readonly boardCache=document.createElement('canvas');
  readonly dirtyCells=new Set<number>();
  private keys=new Int16Array(CELLS.length).fill(-1);
  private outlines=new Path2D();
  private flashes=new Uint16Array(28);
  private layer:C;
  private match?:MatchEngine;
  private tiles:HTMLCanvasElement[]=[];
  blits=0; redraws=0; activePops=0;
  constructor(){
    this.boardCache.width=ARENA.w;this.boardCache.height=ARENA.h;
    this.layer=this.boardCache.getContext('2d',{alpha:false})!;
  }
  frontline(c:C){
    c.save();c.lineWidth=3;c.strokeStyle=cream;c.stroke(this.outlines);c.restore();
  }
  draw(c:C,e:MatchEngine){
    const t=e.territory;
    if(this.match!==e){
      this.match=e;this.keys.fill(-1);
      this.tiles=e.sideColors.map((color,i)=>sheet(color,e.sideTiles[i]));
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
      this.layer.drawImage(this.tiles[t.owners[i]],this.keys[i]%5*S,0,S,S,i%W*S,Math.floor(i/W)*S,S,S);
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
    c.drawImage(this.boardCache,ARENA.x,ARENA.y);this.blits++;
    c.save();
    for(let k=0;k<this.activePops;k++){
      const i=this.flashes[k],p=CELLS[i].center;
      const f=Math.min(1,Math.max(t.flipTimers[i]/FLIP_TIME,(t.reconnectTimers[i]-.23)/.11));
      const d=S*(1+.12*f*f),x=p.x-d/2,y=p.y-d/2;
      c.fillStyle='#180e1255';c.fillRect(x,y+2,d,d);
      c.drawImage(this.tiles[t.owners[i]],S,0,S,S,x,y,d,d);
    }
    c.save();c.translate(4,6);c.lineWidth=4;c.strokeStyle='#23131865';c.stroke(this.outlines);c.restore();
    this.frontline(c);c.restore();
  }
}
