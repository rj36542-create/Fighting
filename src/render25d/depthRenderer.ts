import type {SpriteSheetVFXPlayer} from './vfxSpritePlayer';
import { P, alpha as paintAlpha } from '../theme/palette';
import type {MatchEngine} from '../physics/engine';
import {CELLS,cellAt,CELL_W,CELL_H} from '../physics/boardGeometry';
import {ARENA} from '../config/layout';
import {bfs,orbit} from '../sim/geometricMath';
import {getCachedSprite,spriteUrl} from './spriteCache';
import {rgbaHex} from './territoryTiles';
import {roundRectPath} from './text';
type C=CanvasRenderingContext2D;
export function slab(c:C){
  const {x,y,w,h}=ARENA;
  c.save();
  function layer(pad:number,fill:string,dx=0,dy=0){
    roundRectPath(c,x-pad+dx,y-pad+dy,w+pad*2,h+pad*2,pad+1);
    c.fillStyle=fill;c.fill();
  }
  layer(17,P.DEEP_INK,4,6);layer(17,P.DEEP_INK);
  layer(14,P.HAMMER);layer(12,P.ROOF_RUST);layer(7,P.NIGHT_TEAL_DEEP);layer(4,P.DEEP_INK);
  c.fillStyle=P.MOON_CREAM;
  for(const i of [-1,1]){
    c.fillRect(x+w/2+i*365-28,y-12,56,4);
    c.fillRect(x+w/2+i*365-28,y+h+8,56,4);
  }
  c.restore();
}
function stroke(c:C,color:string,width:number){
  c.strokeStyle=P.DEEP_INK;c.lineWidth=width+3;c.stroke();c.strokeStyle=color;c.lineWidth=width;c.stroke();c.strokeStyle=P.WARM_PAPER;c.lineWidth=width*.32;c.stroke();
}
const waveCount=new Uint8Array(4);
const visibleRays:MatchEngine["chains"]["rays"]=[];
export function drawChains(c:C,e:MatchEngine,vfx:SpriteSheetVFXPlayer){
  c.save();c.beginPath();c.rect(ARENA.x,ARENA.y,ARENA.w,ARENA.h);c.clip();
  c.lineCap='round';c.lineJoin='round';
  waveCount.fill(0);
  for(let i=e.chains.waves.length-1;i>=0;i--){
    const w=e.chains.waves[i];
    if(waveCount[w.side]>=3)continue;
    waveCount[w.side]++;
    const age=e.time-w.start,u=age/w.duration;
    if(u<0||u>=1)continue;
    c.save();c.globalCompositeOperation='source-over';c.globalAlpha=Math.min(1,(1-u)*4);
    if(w.kind==='sword'){
      const dist=Math.min(w.reach,age/.00045);
      vfx.draw(c,'slash',w.x+Math.cos(w.angle)*dist,w.y+Math.sin(w.angle)*dist,Math.max(110,w.width*2.8),w.angle,u,e.sideColors[w.side]);
    }else if(w.kind==='shield'&&w.cells){
      const count=Math.min(w.cells.length,Math.floor(age/.024)+1);
      c.beginPath();for(let j=Math.max(0,count-8);j<count;j++){
        const pos=CELLS[w.cells[j]].center;if(j===Math.max(0,count-8))c.moveTo(pos.x,pos.y);else c.lineTo(pos.x,pos.y);
      }stroke(c,P.LIGHT_AQUA,9);
    }else if(w.kind==='magnet'){
      for(let j=0;j<4;j++){
        c.beginPath();c.moveTo(w.x,w.y);
        for(let q=1;q<=9;q++){const a=j*Math.PI/2+u*4+Math.sin(q*41+age*80)*.14;const r=w.reach*(1-u)*q/9;c.lineTo(w.x+r*Math.cos(a),w.y+r*Math.sin(a));}
        stroke(c,j%2?P.BADGE_RED:P.MAGNET,4);
      }
    }else{
      const delay=w.kind==='poison'?.35:w.kind==='pulsar'?.12:0;
      const radius=age<delay?13+4*Math.sin(age*40):Math.min(w.reach+e.territory.tileW,Math.max(2,(age-delay)/(w.kind==='poison'||w.kind==='wildcard'?.028:.03)*e.territory.tileW));
      const p=Math.max(0,Math.min(.999,(age-delay)/Math.max(.001,w.duration-delay)));
      const extent=Math.max(100,2*(w.reach+e.territory.tileW));
      if(age>=delay){
        vfx.draw(c,'shockwave',w.x,w.y,extent,0,p,e.sideColors[w.side]);
        vfx.draw(c,'smoke',w.x,w.y,Math.min(340,Math.max(120,radius*1.8)),0,p,'',.75);
      }else vfx.draw(c,'clash',w.x,w.y,85,0,Math.min(.99,age/Math.max(.01,delay)),e.sideColors[w.side]);

    }
    c.restore();
  }
  // All logical trajectories are simulated. Batch dense paths into one
  // additive pass per side and use representative weighted sprite heads.
  for(let side=0;side<e.sideCount;side++){
    const rays=visibleRays;rays.length=0;for(const r of e.chains.rays)if(r.side===side)rays.push(r);
    if(!rays.length)continue;
    c.save();c.globalCompositeOperation='source-over';c.beginPath();
    const step=Math.ceil(rays.length/10);
    let batched=false;
    for(let k=0;k<rays.length;k+=step){
      const r=rays[k];
      // Dagger shards are rendered with short local motion tails below,
      // never through Laser's full-arena 3-vertex polyline renderer.
      if(r.kind==='shard')continue;
      if(r.kind==='laser'){
        const start=Math.max(0,r.vertices.length-3);c.moveTo(r.vertices[start].x,r.vertices[start].y);
        for(let i=start+1;i<r.vertices.length;i++)c.lineTo(r.vertices[i].x,r.vertices[i].y);
      }else {const tail=Math.min(.105,r.age);c.moveTo(r.x-r.vx*tail,r.y-r.vy*tail);}
      c.lineTo(r.x,r.y);batched=true;
    }
    if(batched){
      c.globalAlpha=rays.length>14?.65:1;
      const color=rays[0].kind==="arrow"?P.GOLD:e.sideColors[side];c.strokeStyle=rgbaHex(color,.35);c.lineWidth=12;c.stroke();stroke(c,color,4.5);
    }
    c.restore();
    // Dagger shards: short, crisp, fading local motion tails (~45-70px).
    for(const r of rays){
      if(r.kind!=='shard')continue;
      const speed=Math.hypot(r.vx,r.vy)||1;
      const len=Math.max(45,Math.min(70,speed*.055));
      const fade=Math.max(.12,1-r.age/1.15);
      const tx=r.x-r.vx/speed*len,ty=r.y-r.vy/speed*len;
      c.save();c.globalAlpha=fade*.8;c.lineCap='round';
      c.beginPath();c.moveTo(tx,ty);c.lineTo(r.x,r.y);
      c.strokeStyle=rgbaHex(e.sideColors[side],.35);c.lineWidth=10;c.stroke();
      c.strokeStyle=e.sideColors[side];c.lineWidth=4.5;c.stroke();
      c.restore();
    }
    for(let i=0;i<rays.length;i+=step){
      const r=rays[i];c.save();
      c.fillStyle=P.WARM_PAPER;
      if(r.flash>0&&r.vertices.length>1){const v=r.vertices[r.vertices.length-1];vfx.draw(c,'clash',v.x,v.y,82,0,Math.max(0,1-r.flash/.25),e.sideColors[side]);}c.translate(r.x,r.y);
      const sprite=r.kind==='laser'||r.kind==='reversed'?null:getCachedSprite(spriteUrl('weapons',r.kind==='arrow'?'bow_arrow':r.kind==='shard'?'dagger':'boomerang'));
      if(sprite){
        const size=r.kind==='shard'?36:47;
        c.rotate(r.kind==='glaive'?e.time*20:Math.atan2(r.vy,r.vx)+Math.PI/2);c.drawImage(sprite,-size/2,-size/2,size,size);
      }else{c.fillStyle=P.WARM_PAPER;c.beginPath();c.arc(0,0,7,0,Math.PI*2);c.fill();}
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
      c.rotate(a+e.time*9);c.drawImage(sprite,-15,-15,30,30);c.restore();
    }
  }
}
const sweepCache=new WeakMap<MatchEngine,ReturnType<typeof bfs>>();
export function victorySweep(c:C,e:MatchEngine,age:number){
  if(!e.winnerBody||e.winnerSide===null)return;
  let order=sweepCache.get(e);
  if(!order){order=bfs(cellAt(e.winnerBody.x,e.winnerBody.y),()=>true);sweepCache.set(e,order);}
  const ring=age/1.0*((order.at(-1)?.d??1)+1);
  for(const {id,d} of order)if(d<=ring){
    c.fillStyle=rgbaHex(e.sideColors[e.winnerSide],.82);const p=CELLS[id].center;c.fillRect(p.x-CELL_W/2,p.y-CELL_H/2,CELL_W,CELL_H);
    if(ring-d<1.2){c.fillStyle=paintAlpha(P.WARM_PAPER,0.3137);c.fillRect(p.x-CELL_W/2,p.y-CELL_H/2,CELL_W,CELL_H);}
  }
}
