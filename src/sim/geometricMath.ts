import {ARENA} from '../config/layout';
import {CELLS,cellAt,traceCells,type Point} from '../physics/boardGeometry';
import type {TerritoryGrid} from '../physics/territory';

export interface TileFlip {
  cellId:number;newOwner:number;triggerAtMs:number;chainStep:number;glowColor:string;
  kind:string;order:number;
}
/** Stable min-heap. Entries are borrowed only during the drain callback. */
export class TileFlipQueue {
  private heap:TileFlip[]=[];
  private pool:TileFlip[]=[];
  private seq=0;
  get length(){return this.heap.length;}
  private earlier(a:TileFlip,b:TileFlip){return a.triggerAtMs<b.triggerAtMs||a.triggerAtMs===b.triggerAtMs&&a.order<b.order;}
  push(cellId:number,newOwner:number,triggerAtMs:number,chainStep:number,glowColor:string,kind='wave'){
    const node=Object.assign(this.pool.pop()??{} as TileFlip,{cellId,newOwner,triggerAtMs,chainStep,glowColor,kind,order:this.seq++});
    let i=this.heap.length;
    while(i&&this.earlier(node,this.heap[(i-1)>>1])){this.heap[i]=this.heap[(i-1)>>1];i=(i-1)>>1;}
    this.heap[i]=node;
  }
  drain(now:number,apply:(f:TileFlip)=>void){
    const h=this.heap;
    while(h.length&&h[0].triggerAtMs<=now+1e-6){
      const node=h[0],last=h.pop()!;
      if(h.length){
        let i=0;
        while(i*2+1<h.length){
          let child=i*2+1;
          if(child+1<h.length&&this.earlier(h[child+1],h[child]))child++;
          if(!this.earlier(h[child],last))break;
          h[i]=h[child];i=child;
        }
        h[i]=last;
      }
      apply(node);this.pool.push(node);
    }
  }
}
export function bfs(start:number,eligible:(i:number)=>boolean,count=Infinity,rings=Infinity,walk:(i:number)=>boolean=()=>true){
  const ids=[start],depth=new Int32Array(CELLS.length).fill(-1),out:{id:number;d:number}[]=[];
  depth[start]=0;
  for(let k=0;k<ids.length&&out.length<count;k++){
    const id=ids[k],d=depth[id];
    if(eligible(id))out.push({id,d});
    if(d<rings)for(const n of CELLS[id].neighbors)if(depth[n]<0&&walk(n)){depth[n]=d+1;ids.push(n);}
  }
  return out;
}
export function zipper(t:TerritoryGrid,start:number,side:number,reach:number,angle:number){
  const front=(i:number)=>!t.locked[i]&&t.owners[i]!==side&&CELLS[i].neighbors.some(n=>t.owners[n]===side);
  if(!front(start))return [];
  const seen=new Set([start]),out=[{id:start,d:0}],ends=[start,start];
  for(let d=1;d<=reach;d++){
    let advanced=false;
    for(let arm=0;arm<2;arm++){
      const cur=ends[arm];if(cur<0)continue;
      const p=CELLS[cur].center;
      const score=(i:number)=>((CELLS[i].center.y-p.y)*Math.cos(angle)-(CELLS[i].center.x-p.x)*Math.sin(angle))*(arm?-1:1);
      const next=CELLS[cur].neighbors.filter(n=>front(n)&&!seen.has(n)).sort((a,b)=>score(b)-score(a))[0];
      ends[arm]=next??-1;
      if(next!==undefined){seen.add(next);out.push({id:next,d});advanced=true;}
    }
    if(!advanced)break;
  }
  return out;
}
export const orbit=(i:number,n:number,time:number)=>time*6+2*Math.PI*i/n;
export const tangent=(phi:number)=>({x:-Math.sin(phi),y:Math.cos(phi)});
export const fan=(a:number,i:number,n:number)=>a+(i-(n-1)/2)*Math.PI/20;
export function nearestFront(t:TerritoryGrid,p:Point,side:number,toward=false){
  let best=Infinity,normal=0;
  for(let i=0;i<t.total;i++)if(!t.locked[i]&&t.owners[i]===side)for(const e of CELLS[i].edges){
    if(e.neighbor<0||t.owners[e.neighbor]===side||t.locked[e.neighbor])continue;
    const dist=((e.a.x+e.b.x)/2-p.x)**2+((e.a.y+e.b.y)/2-p.y)**2;
    if(dist<best){best=dist;normal=toward?Math.atan2((e.a.y+e.b.y)/2-p.y,(e.a.x+e.b.x)/2-p.x):Math.atan2(e.ny,e.nx);}
  }
  return normal;
}
export type RayKind='laser'|'arrow'|'glaive'|'shard'|'reversed';
export interface Ray extends Point {
  speed:number;weight:number;kind:RayKind;side:number;vx:number;vy:number;remaining:number;bounces:number;
  width:number;vertices:Point[];points:Point[];step:number;last:number;flash:number;age:number;
}
export const RAY_POOL_SIZE=4096;
const VERTEX_CAP=3;
export interface Wave extends Point {kind:string;side:number;start:number;angle:number;reach:number;width:number;duration:number;cells?:number[]}
export function crescentPoint(w:Wave,dist:number,q:number){
  // Quadratic Bezier in local coordinates, with a forward control point.
  const lateral=(2*q-1)*w.width;
  const along=dist-w.width*.55*(2*q-1)**2;
  return {x:w.x+along*Math.cos(w.angle)-lateral*Math.sin(w.angle),y:w.y+along*Math.sin(w.angle)+lateral*Math.cos(w.angle)};
}
export function crescent(t:TerritoryGrid,w:Wave,enqueue:(id:number,dist:number)=>void){
  // Sweep the curved front from its origin to the tip. Intersect polygon
  // edges as well as centers so thin glancing contact is registered.
  const visited=new Map<number,number>();
  const samples=Math.ceil(w.width/5);
  for(let j=0;j<=samples;j++){
    const q=j/samples,a=crescentPoint(w,0,q),b=crescentPoint(w,w.reach,q);
    const clip=(v:number,d:number,lo:number,hi:number)=>d>0?(lo-v)/d:d<0?(hi-v)/d:0;
    const u=Math.max(0,clip(a.x,b.x-a.x,ARENA.x+.001,ARENA.x+ARENA.w-.001),clip(a.y,b.y-a.y,ARENA.y+.001,ARENA.y+ARENA.h-.001));
    if(u>1)continue;
    const x=a.x+(b.x-a.x)*u,y=a.y+(b.y-a.y)*u;
    if(cellAt(x,y)<0)continue;
    traceCells(x,y,b.x,b.y,(id,_edge,f)=>{
      if(id<0||t.locked[id])return false;
      if(t.owners[id]!==w.side)visited.set(id,Math.min(visited.get(id)??Infinity,(u+f*(1-u))*w.reach));
      return true;
    });
  }
  for(const [id,d] of visited)enqueue(id,d);
}

export class Chains {
  readonly queue=new TileFlipQueue();
  readonly rays:Ray[]=[];
  readonly waves:Wave[]=[];
  readonly poolSize=RAY_POOL_SIZE;
  private free:Ray[]=[];
  private previous:Point={x:0,y:0};
  constructor(){
    // Fixed pre-allocated pool: every ray and its trail points are reused.
    for(let i=0;i<RAY_POOL_SIZE;i++){
      const vertices=Array.from({length:VERTEX_CAP},()=>({x:0,y:0}));
      this.free.push({points:vertices,vertices:vertices.slice()} as unknown as Ray);
    }
  }
  launch(kind:RayKind,side:number,p:Point,angle:number,speed:number,bounces:number,range=Infinity,weight=1,width=5){
    const left=ARENA.x+.001,top=ARENA.y+.001,right=ARENA.x+ARENA.w-.001,bottom=ARENA.y+ARENA.h-.001;
    const x=Math.min(right,Math.max(left,p.x)),y=Math.min(bottom,Math.max(top,p.y));
    const ray=this.free.pop()??{points:Array.from({length:VERTEX_CAP},()=>({x:0,y:0})),vertices:[]} as unknown as Ray;
    ray.speed=speed;ray.weight=weight;ray.kind=kind;ray.side=side;
    ray.x=x;ray.y=y;ray.vx=Math.cos(angle)*speed;ray.vy=Math.sin(angle)*speed;
    ray.bounces=bounces;ray.remaining=range;ray.width=width;ray.step=0;
    ray.last=-1;ray.flash=0;ray.age=0;ray.vertices.length=1;ray.vertices[0]=ray.points[0];
    const v0=ray.vertices[0];v0.x=x;v0.y=y;this.rays.push(ray);
  }
  /** Return all live rays/waves to their pools (match end). */
  clear():void{
    for(const r of this.rays)this.free.push(r);
    this.rays.length=0;this.waves.length=0;
  }
  /** Return one live ray to the pool immediately (used by live-projectile caps). */
  retire(index:number):void{
    if(index<0||index>=this.rays.length)return;
    const r=this.rays[index];
    this.free.push(r);
    this.rays[index]=this.rays[this.rays.length-1];
    this.rays.pop();
  }
  advance(t:TerritoryGrid,now:number,dt:number,colors:string[],alive:(side:number)=>boolean,beam:(r:Ray,a:Point,b:Point)=>void,onBounce?:(r:Ray)=>void){
    const left=ARENA.x+.001,top=ARENA.y+.001,right=ARENA.x+ARENA.w-.001,bottom=ARENA.y+ARENA.h-.001;
    for(let k=this.waves.length-1;k>=0;k--)if(now/1000-this.waves[k].start>this.waves[k].duration){this.waves[k]=this.waves[this.waves.length-1];this.waves.pop();}
    for(let k=this.rays.length-1;k>=0;k--){
      const r=this.rays[k];r.age+=dt;r.flash=Math.max(0,r.flash-dt);
      if(!alive(r.side))r.remaining=0;
      const speed=r.speed;
      let move=Math.min(speed*dt,r.remaining);
      // Common path: both endpoints inside the same unlocked square.
      if(r.last>=0&&move<r.remaining&&!t.locked[r.last]&&
          cellAt(r.x+r.vx*dt,r.y+r.vy*dt)===r.last){
        this.previous.x=r.x;this.previous.y=r.y;
        r.x+=r.vx*dt;r.y+=r.vy*dt;r.remaining-=move;
        if(r.kind==='laser')beam(r,this.previous,r);
        continue;
      }
      while(move>1e-7){
        const ux=r.vx/speed,uy=r.vy/speed;
        const tx=ux>0?(right-r.x)/ux:ux<0?(left-r.x)/ux:Infinity;
        const ty=uy>0?(bottom-r.y)/uy:uy<0?(top-r.y)/uy:Infinity;
        let len=Math.min(move,tx,ty),nx=0,ny=0,block=false;
        const a=this.previous;a.x=r.x;a.y=r.y;
        if(r.last<0||t.locked[r.last]||cellAt(r.x+ux*len,r.y+uy*len)!==r.last)traceCells(r.x,r.y,r.x+ux*len,r.y+uy*len,(id,edge,f)=>{
          if(id<0)return false;
          if(t.locked[id]||(r.kind==='shard'&&t.owners[id]!==r.side&&edge)){
            if(r.kind==='shard'&&!t.locked[id]){
              if(r.weight>1&&t.armor[id]>1)this.queue.push(id,r.side,now,r.step,colors[r.side],r.kind);
              this.queue.push(id,r.side,now,r.step++,colors[r.side],r.kind);
            }
            if(!edge){r.remaining=0;len=0;return false;}
            block=true;nx=edge.nx;ny=edge.ny;len=Math.max(0,len*f-.02);return false;
          }
          if(id!==r.last&&t.owners[id]!==r.side){
            this.queue.push(id,r.side,now,r.step,colors[r.side],r.kind);
            // Coincident rays can spend one strike cracking armor and
            // another capturing it. Remaining strikes land on friendly land.
            if(r.weight>1&&t.armor[id]>1)this.queue.push(id,r.side,now,r.step,colors[r.side],r.kind);
            r.step++;
          }
          r.last=id;return true;
        });
        r.x+=ux*len;r.y+=uy*len;move-=len;r.remaining-=len;
        if(r.kind==='laser')beam(r,a,r);
        if(r.remaining<=1e-7||(!block&&len<Math.min(tx,ty)))break;
        if(r.bounces--<=0){r.remaining=0;break;}
        if(block){const dot=r.vx*nx+r.vy*ny;r.vx-=2*dot*nx;r.vy-=2*dot*ny;}
        else {if(tx<=ty+1e-7)r.vx=-r.vx;if(ty<=tx+1e-7)r.vy=-r.vy;}
        // Expose only valid bounce points to the original combat renderer.
        const path=r.vertices;
        if(path.length===VERTEX_CAP){
          const oldest=path[0];path[0]=path[1];path[1]=path[2];path[2]=oldest;
        }else path.push(r.points[path.length]);
        const tip=path[path.length-1];tip.x=r.x;tip.y=r.y;
        r.flash=.25;onBounce?.(r);
      }
      if(r.remaining<=1e-7){this.free.push(r);this.rays[k]=this.rays[this.rays.length-1];this.rays.pop();}
    }
  }
}
