import {paperGrainPattern} from './paper';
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
  c.save();c.shadowColor='#000b';c.shadowBlur=18;c.shadowOffsetY=10;
  roundRectPath(c,x-13,y-6,w+26,h+24,15);c.fillStyle='#03050b';c.fill();
  c.shadowBlur=0;c.shadowOffsetY=0;
  const bevel=c.createLinearGradient(x,y,x+w,y+h);
  bevel.addColorStop(0,'#667483');bevel.addColorStop(.34,'#242c39');bevel.addColorStop(.74,'#101723');bevel.addColorStop(1,'#475063');
  roundRectPath(c,x-13,y-12,w+26,h+24,15);c.fillStyle=bevel;c.fill();
  c.lineWidth=1.5;c.strokeStyle='#9daabc';c.stroke();
  c.fillStyle='#060a10';c.fillRect(x-6,y-6,w+12,h+12);c.restore();
}
export function obsidian(c:C,e:MatchEngine,i:number,path:Path2D){
  const t=e.territory,o=t.owners[i],p=CELLS[i].center,a=e.defs[o].archetype,color=e.sideColors[o];
  const g=c.createLinearGradient(p.x-22,p.y-35,p.x+22,p.y+35);
  g.addColorStop(0,rgbaHex(color,.54));g.addColorStop(.48,rgbaHex(color,.47));g.addColorStop(1,rgbaHex(color,.38));
  c.fillStyle=e.sideTiles[o];c.fill(path);c.fillStyle=g;c.fill(path);
  c.lineWidth=1;c.strokeStyle='#23191038';c.stroke(path);
  c.save();c.translate(p.x,p.y);c.globalAlpha=.1;c.strokeStyle='#effaff';c.lineWidth=1.5;
  c.beginPath();
  switch(a){
    case 'sword':c.moveTo(-7,9);c.lineTo(7,-9);break;
    case 'hammer':c.moveTo(-10,-6);c.lineTo(0,0);c.lineTo(-3,5);c.lineTo(8,9);break;
    case 'laser':c.moveTo(-11,4);c.lineTo(-3,4);c.lineTo(3,-4);c.lineTo(11,-4);break;
    case 'clone':case 'shield':for(let j=0;j<6;j++)c.lineTo(Math.cos(j*Math.PI/3)*9,Math.sin(j*Math.PI/3)*9);c.closePath();if(a==='shield'){c.moveTo(-5,-2);c.lineTo(5,-2);}break;
    case 'poison':c.arc(-3,2,5,0,Math.PI*2);c.moveTo(9,-5);c.arc(6,-5,3,0,Math.PI*2);break;
    case 'dagger':c.moveTo(-8,6);c.lineTo(0,-6);c.moveTo(0,6);c.lineTo(8,-6);break;
    case 'vampire':c.moveTo(-10,-4);c.lineTo(0,5);c.lineTo(10,-4);break;
    case 'bow':c.arc(-4,0,10,-1.1,1.1);c.closePath();break;
    case 'magnet':c.arc(0,-2,7,0,Math.PI);break;
    case 'boomerang':c.moveTo(-9,7);c.quadraticCurveTo(-4,-9,10,-3);break;
    default:c.rect(-6,-6,12,12);c.rect(-1,-1,2,2);
  }
  c.stroke();c.restore();
  if(t.armor[i]){
    c.save();c.translate(p.x,p.y);c.strokeStyle='#83f6ff95';c.lineWidth=1.8;c.beginPath();
    for(let j=0;j<6;j++)c.lineTo(Math.cos(j*Math.PI/3)*17,Math.sin(j*Math.PI/3)*17);
    c.closePath();c.stroke();
    if(t.armor[i]===1){c.strokeStyle='#ecffff';c.beginPath();c.moveTo(-6,-15);c.lineTo(4,-3);c.lineTo(-3,3);c.lineTo(7,15);c.stroke();}
    c.restore();
  }
  if(t.locked[i]){
    c.fillStyle='#01071477';c.fill(path);c.strokeStyle='#bdcedc99';c.lineWidth=3;c.stroke(path);
    c.strokeRect(p.x-5,p.y,10,7);c.beginPath();c.arc(p.x,p.y,4,Math.PI,2*Math.PI);c.stroke();
  }
}
export function contour(c:C,path:Path2D){
  c.save();c.translate(0,3.5);c.shadowColor='#09040199';c.shadowBlur=5;c.shadowOffsetY=2;c.strokeStyle='#130b09bb';c.lineWidth=4;c.stroke(path);c.restore();
  c.save();c.globalCompositeOperation='lighter';
  for(const [width,alpha] of [[18,.065],[11,.13],[7,.26]]){c.strokeStyle='rgba(178,215,255,'+alpha+')';c.lineWidth=width;c.stroke(path);}
  c.restore();c.save();c.translate(-1,-1);c.strokeStyle='#fff9deaa';c.lineWidth=1;c.stroke(path);c.restore();c.strokeStyle='#F5F0E6';c.lineWidth=2.5;c.stroke(path);
}
export function pop(c:C,e:MatchEngine,id:number,path:Path2D,f:number){
  const t=e.territory,p=CELLS[id].center,u=Math.max(0,1-f),z=8*Math.sin(Math.PI*u);
  const q=2*u-2;
  const sx=u<.5?1-.92*(2*u)**2:1+.92*q*q*(2.35*q+1.35);
  const owner=u<.5?t.previousOwner[id]:t.owners[id];
  c.save();c.fillStyle=e.sideTiles[t.previousOwner[id]];c.fill(path);c.fillStyle=rgbaHex(e.sideColors[t.previousOwner[id]],.24);c.fill(path);
  c.translate(p.x,p.y-z);c.scale(sx,1);c.translate(-p.x,-p.y);
  c.shadowColor='#080403cf';c.shadowBlur=z*.65;c.shadowOffsetY=z*1.6;
  c.fillStyle=e.sideTiles[owner];c.fill(path);c.shadowColor='transparent';
  c.fillStyle=rgbaHex(e.sideColors[owner],.5);c.fill(path);
  c.strokeStyle=sx<.35?'#F5F0E6':t.flipGlow[id]||'#fff';
  c.lineWidth=(1+2*z/8)/sx;c.stroke(path);c.restore();
}
export function finishPaper(c:C){
  const {x,y,w,h}=ARENA,grain=paperGrainPattern(c);
  c.save();if(grain){c.globalAlpha=.06;c.fillStyle=grain;c.fillRect(x,y,w,h);}
  c.globalAlpha=1;c.shadowColor='#080302b0';c.shadowBlur=11;c.shadowOffsetY=5;
  c.strokeStyle='#100c0a';c.lineWidth=6;c.strokeRect(x-3,y-3,w+6,h+6);c.restore();
}
function stroke(c:C,color:string,width:number){
  c.strokeStyle=color;c.lineWidth=width;c.stroke();c.strokeStyle='#fff';c.lineWidth=width*.32;c.stroke();
}
export function drawChains(c:C,e:MatchEngine){
  c.save();c.beginPath();c.rect(ARENA.x,ARENA.y,ARENA.w,ARENA.h);c.clip();
  c.lineCap='round';c.lineJoin='round';
  for(const w of e.chains.waves){
    const age=e.time-w.start,u=age/w.duration;
    if(u<0||u>=1)continue;
    c.save();c.globalCompositeOperation='lighter';c.globalAlpha=Math.min(1,(1-u)*4);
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
    const rays=e.chains.rays.filter(r=>r.side===side);
    if(!rays.length)continue;
    c.save();c.globalCompositeOperation='lighter';c.beginPath();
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
    const color=e.sideColors[side];c.strokeStyle=rgbaHex(color,.23);c.lineWidth=12;c.stroke();stroke(c,color,4.5);c.restore();
    for(let i=0;i<rays.length;i+=step){
      const r=rays[i];c.save();
      c.fillStyle='#fff8df';
      for(let j=1;j<r.vertices.length;j++){const v=r.vertices[j];c.fillRect(v.x-4,v.y-4,8,8);}c.translate(r.x,r.y);c.shadowColor=r.flash?'#818cff':color;c.shadowBlur=10;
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
      c.rotate(a+e.time*9);c.shadowBlur=8;c.shadowColor='#ffac3a';c.drawImage(sprite,-15,-15,30,30);c.restore();
    }
  }
}
const sweepCache=new WeakMap<MatchEngine,ReturnType<typeof bfs>>();
export function victorySweep(c:C,e:MatchEngine,paths:Path2D[],age:number){
  if(!e.winnerBody||e.winnerSide===null)return;
  let order=sweepCache.get(e);
  if(!order){order=bfs(cellAt(e.winnerBody.x,e.winnerBody.y),()=>true);sweepCache.set(e,order);}
  const ring=age/.45*((order.at(-1)?.d??1)+1);
  for(const {id,d} of order)if(d<=ring){
    c.fillStyle=rgbaHex(e.sideColors[e.winnerSide],.6);c.fill(paths[id]);
    if(ring-d<1.2){c.strokeStyle='#fff';c.lineWidth=3;c.stroke(paths[id]);}
  }
}
