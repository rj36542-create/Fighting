import type {MatchEngine} from '../physics/engine';
import {CELLS,cellAt} from '../physics/boardGeometry';
import {ARENA} from '../config/layout';
import {bfs,crescentPoint,orbit} from '../sim/geometricMath';
import {getCachedSprite,spriteUrl} from './spriteCache';
import {rgbaHex} from './territoryTiles';
import {roundRectPath} from './text';
type C=CanvasRenderingContext2D;
export function slab(c:C){
  const {x,y,w,h}=ARENA;
  c.save();c.shadowColor='#000b';c.shadowOffsetY=10;
  roundRectPath(c,x-13,y-6,w+26,h+24,15);c.fillStyle='#03050b';c.fill();
  c.shadowOffsetY=0;
  const bevel=c.createLinearGradient(x,y,x+w,y+h);
  bevel.addColorStop(0,'#667483');bevel.addColorStop(.34,'#242c39');bevel.addColorStop(.74,'#101723');bevel.addColorStop(1,'#475063');
  roundRectPath(c,x-13,y-12,w+26,h+24,15);c.fillStyle=bevel;c.fill();
  c.lineWidth=1.5;c.strokeStyle='#9daabc';c.stroke();
  c.fillStyle='#060a10';c.fillRect(x-6,y-6,w+12,h+12);c.restore();
}
function stroke(c:C,color:string,width:number){
  c.strokeStyle=color;c.lineWidth=width;c.stroke();c.strokeStyle='#F6F1E7';c.lineWidth=width*.32;c.stroke();
}
const visibleRays:MatchEngine["chains"]["rays"]=[];
export function drawChains(c:C,e:MatchEngine){
  c.save();c.beginPath();c.rect(ARENA.x,ARENA.y,ARENA.w,ARENA.h);c.clip();
  c.lineCap='round';c.lineJoin='round';
  for(const w of e.chains.waves){
    const age=e.time-w.start,u=age/w.duration;
    if(u<0||u>=1)continue;
    c.save();c.globalCompositeOperation='source-over';c.globalAlpha=Math.min(1,(1-u)*4);
    if(w.kind==='sword'){
      const dist=Math.min(w.reach,age/.00045);
      for(let k=1;k<=24;k++){
        const a=crescentPoint(w,dist,(k-1)/24),b=crescentPoint(w,dist,k/24);
        const width=1+Math.sin(Math.PI*(k-.5)/24)*13;
        c.beginPath();c.moveTo(a.x,a.y);c.lineTo(b.x,b.y);
        c.strokeStyle='#ff123444';c.lineWidth=width*2.5;c.stroke();stroke(c,'#ff2346',width);
      }
    }else if(w.kind==='magnet'){
      for(let j=0;j<4;j++){
        c.beginPath();c.moveTo(w.x,w.y);
        for(let q=1;q<=9;q++){const a=j*Math.PI/2+u*4+Math.sin(q*41+age*80)*.14;const r=w.reach*(1-u)*q/9;c.lineTo(w.x+r*Math.cos(a),w.y+r*Math.sin(a));}
        stroke(c,j%2?'#ff414c':'#478dff',3);
      }
    }else{
      const delay=w.kind==='poison'?.35:w.kind==='pulsar'?.12:0;
      const radius=age<delay?13+4*Math.sin(age*40):Math.max(2,(age-delay)/(w.kind==='poison'?.028:.03)*e.territory.tileW);
      c.beginPath();c.arc(w.x,w.y,radius,0,Math.PI*2);
      c.save();c.translate(0,4);c.strokeStyle='#7e4c27';c.lineWidth=9;c.stroke();c.restore();stroke(c,w.kind==='poison'?'#34ec68':'#ffb229',w.kind==='pulsar'?13:4);
    }
    c.restore();
  }
  // All logical trajectories are simulated. Batch dense paths into one
  // additive pass per side and use representative weighted sprite heads.
  for(let side=0;side<e.sideCount;side++){
    const rays=visibleRays;rays.length=0;for(const r of e.chains.rays)if(r.side===side)rays.push(r);
    if(!rays.length)continue;
    c.save();c.globalCompositeOperation='source-over';c.beginPath();
    const step=Math.ceil(rays.length/45);
    for(let k=0;k<rays.length;k+=step){
      const r=rays[k];
      if(r.kind==='laser'||r.kind==='shard'){
        c.moveTo(r.vertices[0].x,r.vertices[0].y);
        for(let i=1;i<r.vertices.length;i++)c.lineTo(r.vertices[i].x,r.vertices[i].y);
      }else {const tail=Math.min(.105,r.age);c.moveTo(r.x-r.vx*tail,r.y-r.vy*tail);}
      c.lineTo(r.x,r.y);
    }
    c.globalAlpha=1/Math.max(1,Math.sqrt(rays.length/10));
    const color=rays[0].kind==="arrow"?"#ffc348":e.sideColors[side];c.strokeStyle=rgbaHex(color,.35);c.lineWidth=12;c.stroke();stroke(c,color,4.5);c.restore();
    for(let i=0;i<rays.length;i+=step){
      const r=rays[i];c.save();
      c.fillStyle='#fff8df';
      for(let j=1;j<r.vertices.length;j++){const v=r.vertices[j];c.fillRect(v.x-4,v.y-4,8,8);}c.translate(r.x,r.y);c.shadowColor=r.flash?'#818cff':color;
      const sprite=r.kind==='laser'||r.kind==='reversed'?null:getCachedSprite(spriteUrl('weapons',r.kind==='arrow'?'bow_arrow':r.kind==='shard'?'dagger':'boomerang'));
      if(sprite){
        const size=(r.kind==='shard'?40:52)*(1+.15*Math.log(step));
        c.rotate(r.kind==='glaive'?e.time*20:Math.atan2(r.vy,r.vx)+Math.PI/2);c.drawImage(sprite,-size/2,-size/2,size,size);
      }else{c.fillStyle='#fff';c.beginPath();c.arc(0,0,7,0,Math.PI*2);c.fill();}
      c.restore();
    }
  }
  c.restore();
}
export function orbitSprites(c:C,e:MatchEngine){
  for(const b of e.bodies){
    if(!b.alive||b.emblem!=='boomerang'||b.actionDur>0&&b.actionT<.16)continue;
    const n=(1+Math.floor(b.kit.hitCount/3))*e.powerFactor(b.side);
    const sprite=getCachedSprite(spriteUrl('weapons','boomerang'));if(!sprite)continue;
    for(let i=0;i<n;i+=Math.ceil(n/45)){
      const a=orbit(i,n,e.time);c.save();c.translate(b.x+34*Math.cos(a),b.y+34*Math.sin(a));
      c.rotate(a+e.time*9);c.shadowColor='#ffac3a';c.drawImage(sprite,-15,-15,30,30);c.restore();
    }
  }
}
const sweepCache=new WeakMap<MatchEngine,ReturnType<typeof bfs>>();
export function victorySweep(c:C,e:MatchEngine,age:number){
  if(!e.winnerBody||e.winnerSide===null)return;
  let order=sweepCache.get(e);
  if(!order){order=bfs(cellAt(e.winnerBody.x,e.winnerBody.y),()=>true);sweepCache.set(e,order);}
  const ring=age/.45*((order.at(-1)?.d??1)+1);
  for(const {id,d} of order)if(d<=ring){
    c.fillStyle=rgbaHex(e.sideColors[e.winnerSide],.6);const p=CELLS[id].center;c.fillRect(p.x-28.5,p.y-28.5,57,57);
    if(ring-d<1.2){c.strokeStyle='#F6F1E7';c.lineWidth=3;c.strokeRect(p.x-28,p.y-28,56,56);}
  }
}
