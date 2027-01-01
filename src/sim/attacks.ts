import { P } from '../theme/palette';
import type {FighterBody,MatchEngine} from '../physics/engine';
import {CELLS,cellAt} from '../physics/boardGeometry';
import {bfs,crescent,fan,nearestFront,orbit,tangent,zipper} from './geometricMath';

export function volley(e:MatchEngine,b:FighterBody){
  const count=(1+Math.floor(b.kit.bounces/3))*e.powerFactor(b.side);
  const angle=nearestFront(e.territory,b,b.side);
  b.weaponAngle=angle;b.aimTimer=.35;
  for(let i=0;i<Math.min(40,count);i++)e.chains.launch('arrow',b.side,b,fan(angle,i,count),920,0,5*e.territory.tileW,Math.ceil((count-i)/40));
}

export function attack(e:MatchEngine,b:FighterBody,start:number,angle:number){
  const t=e.territory,side=b.side,kit=b.kit,h=kit.hitCount,f=e.powerFactor(side);
  const origin=CELLS[start].center,kind=b.emblem,now=e.time*1000,unit=t.tileW;
  const tier=Math.floor(h/3),boost=e.arenaSurge?.kind==='double_impact'?1.25:1;
  const enemy=(id:number)=>t.owners[id]!==side&&!t.locked[id];
  const push=(id:number,d:number,delay:number,color=b.color,tag:string=kind)=>e.chains.queue.push(id,side,now+delay,d,color,tag);
  const wave=(reach:number,width:number,duration:number,tag:string=kind)=>{
    const w:import("./geometricMath").Wave={...origin,side,kind:tag,start:e.time,angle,reach,width,duration};
    e.chains.waves.push(w);return w;
  };
  const pulse=(rings:number,wait:number,ms:number,color:string,tag:string)=>{
    for(const {id,d} of bfs(start,enemy,Infinity,rings,i=>!t.locked[i]))push(id,d,wait+d*ms,color,tag);
    wave(rings*unit,unit,(wait+rings*ms+160)/1000,tag);
  };
  switch(kind){
    case 'laser':{
      const n=(1+tier)*f;kit.laserShots++;
      // 40 steps of 9 degrees are exactly one turn. Pool coincident paths.
      for(let i=0;i<Math.min(40,n);i++)e.chains.launch('laser',side,origin,fan(angle,i,n),980,n,Infinity,Math.ceil((n-i)/40));
      break;
    }
    case 'boomerang':{
      const n=(1+tier)*f;kit.boomGlaives=n;
      for(let i=0;i<n;i++){
        const phi=orbit(i,n,e.time),v=tangent(phi);
        e.chains.launch('glaive',side,{x:b.x+34*Math.cos(phi),y:b.y+34*Math.sin(phi)},Math.atan2(v.y,v.x),760,0,900);
      }
      break;
    }
    case 'sword':{
      kit.cleaveDepth=3+2*Math.floor(h/2);
      const reach=kit.cleaveDepth*f*unit;
      const w=wave(reach,unit*1.35*boost,reach*.00045+.16);
      crescent(t,w,(id,d)=>push(id,Math.floor(d/unit),d*.45,P.BADGE_RED));
      // Fading slash imprint on the cut tiles.
      e.spawnFx({kind:'imprint',x:origin.x,y:origin.y,side,angle,life:1.4,size:1.1,color:P.DEEP_INK,accent:P.BADGE_RED});
      break;
    }
    case 'shield':{
      const reach=(3+2*tier)*f;
      const path=zipper(t,start,side,reach,angle);
      for(const {id,d} of path)push(id,d,d*24,P.LIGHT_AQUA);
      wave(reach*unit,unit,(path.length*24+110)/1000).cells=path.map(v=>v.id);
      break;
    }
    case 'wildcard':{
      kit.wildRoll=e.rollWildcard(10+5*Math.floor(h/5),f);
      const cells=bfs(start,enemy,kit.wildRoll);
      for(const {id,d} of cells)push(id,d,d*28,P.WARM_PAPER);
      wave((1+(cells.at(-1)?.d??0))*unit,unit,((cells.at(-1)?.d??0)*28+140)/1000);
      break;
    }
    case 'hammer':{
      const rings=Math.ceil((1+tier)*f*boost);
      pulse(rings,0,30,P.GOLD,'hammer');
      if(h%4===0){
        pulse(rings+2*f,120,30,P.MOON_CREAM,'pulsar');
        e.spawnFx({kind:'imprint',x:origin.x,y:origin.y,side,angle,life:1.4,size:1.5,color:P.DEEP_INK,accent:P.MOON_CREAM});
      }
      break;
    }
    case 'poison':{
      kit.poisonLevel=tier;
      pulse((1+tier)*f,350,28,P.CLONE,'poison');
      break;
    }
    case 'magnet':{
      kit.magnetTimer=.5;kit.magnetRadius=(2.4+h*.18)*unit*f;
      const cells=bfs(start,enemy,(3+2*tier)*f);
      const max=cells.at(-1)?.d??0;
      for(const {id,d} of cells)push(id,max-d,(max-d)*28,P.LIGHT_AQUA);
      wave(kit.magnetRadius,unit,.5);break;
    }
    case 'dagger':{
      kit.flurry=1+Math.floor(h/2);
      const n=kit.flurry*f;
      // Exact full turns coincide. Retain multiplicity for armor and hijacks.
      const spokes=22;
      for(let i=0;i<n&&i<spokes;i++)e.chains.launch('shard',side,b,angle+(i-(n-1)/2)*2*Math.PI/spokes,1050,3,920,Math.ceil((n-i)/spokes));
      push(start,0,0);break;
    }
    case 'clone':{
      for(const {id,d} of bfs(start,enemy,3*f))push(id,d,d*24);break;
    }
  }
}

export function advanceChains(e:MatchEngine,dt:number,shatter:(side:number,test:(x:number,y:number)=>boolean)=>void){
  const t=e.territory;
  for(const m of e.bodies){
    if(!m.alive||m.isMini||m.emblem!=='magnet'||m.kit.magnetTimer<=0)continue;
    let snapped=false;
    for(const r of e.chains.rays){
      if(r.side===m.side||r.flash>0||Math.hypot(m.x-r.x,m.y-r.y)>m.kit.magnetRadius)continue;
      r.side=m.side;r.vx*=-1;r.vy*=-1;r.flash=.25;r.last=-1;r.vertices.length=0;r.vertices.push({x:r.x,y:r.y});m.kit.hijacks+=r.weight;
      if(!snapped){snapped=true;e.spawnFx({kind:'hijackSnap',x:r.x,y:r.y,side:m.side,life:.15,size:1,color:m.color,accent:P.DAGGER});}
    }
    if(snapped)e.addHitstop(35);
  }
  const hasTargets=e.summons.length>0||e.bodies.some(b=>b.isMini&&b.alive);
  e.chains.advance(t,e.time*1000,dt,e.sideColors,s=>!!e.getPrimary(s)?.alive,(r,a,b)=>{
    if(!hasTargets)return;
    const dx=b.x-a.x,dy=b.y-a.y;
    shatter(r.side,(x,y)=>{
      const q=Math.max(0,Math.min(1,((x-a.x)*dx+(y-a.y)*dy)/(dx*dx+dy*dy||1)));
      return Math.hypot(x-a.x-q*dx,y-a.y-q*dy)<20;
    });
  },r=>{if(r.kind==='laser')e.microImpactHitstop();});
  e.chains.queue.drain(e.time*1000,f=>{
    const {cellId:id,newOwner:side,kind}=f;
    if(!e.getPrimary(side)?.alive||t.locked[id])return;
    if(hasTargets&&(kind==='sword'||kind==='shield'||kind==='hammer'||kind==='pulsar'))shatter(side,(x,y)=>cellAt(x,y)===id);
    const res=t.tryClaim(id,side,kind==='shield'?{armor:2}:{});
    if(res==='flip'){
      if(kind==='bat'){
        const owner=e.getPrimary(side)!;
        e.creditBite(side);
        if(owner.emblem==='vampire'&&++owner.kit.bitten%10===0)owner.kit.batCount++;
      }
      t.flipGlow[id]=f.glowColor;
      e.chainStep=Math.max(e.chainStep,f.chainStep);
    }
  });
}
