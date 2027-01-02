import {armorReach,laserCount,laserWidth,laserBounces,pullRadius} from './pairGrowth';
import { P } from '../theme/palette';
import type {FighterBody,MatchEngine} from '../physics/engine';
import {CELLS,cellAt} from '../physics/boardGeometry';
import {bfs,crescent,fan,nearestFront,orbit,tangent,zipper} from './geometricMath';

export function volley(e:MatchEngine,b:FighterBody){
  const count=Math.max(1,Math.round((2+Math.floor(Math.sqrt(b.kit.hitCount*2+b.kit.bounces)))*e.powerFactor(b.side)));
  const angle=nearestFront(e.territory,b,b.side,true);
  b.weaponAngle=angle;b.aimTimer=.35;
  for(let i=0;i<count;i++)e.chains.launch('arrow',b.side,b,angle+(i-(count-1)/2)*Math.min(Math.PI/20,1.6/count),920,0,Math.hypot(e.territory.cols,e.territory.rows)*e.territory.tileW,1);
}

/** Continuous, wall-independent ranged cadence for Bow, Boomerang, Laser and Dagger. */
export function autonomousShot(e:MatchEngine,b:FighterBody,arch:string){
  const t=e.territory,side=b.side,kit=b.kit,h=kit.hitCount,f=e.powerFactor(side);
  const angle=nearestFront(t,b,side,true);
  b.weaponAngle=angle;b.aimTimer=.28;
  if(arch==='bow'){volley(e,b);return;}
  if(arch==='boomerang'){
    const n=Math.max(1,Math.round((2+Math.floor(h/2))*f));kit.boomGlaives=n;
    for(let i=0;i<n;i++){
      const phi=orbit(i,n,e.time),v=tangent(phi);
      e.chains.launch('glaive',side,{x:b.x+34*Math.cos(phi),y:b.y+34*Math.sin(phi)},Math.atan2(v.y,v.x),760,1,1650,1,6);
    }
    return;
  }
  if(arch==='laser'){
    const n=Math.max(1,Math.round(laserCount(h)*f));kit.laserShots++;
    const width=laserWidth(h,kit.tuning.beamWidth??5);
    for(let i=0;i<n;i++)e.chains.launch('laser',side,{x:b.x,y:b.y},fan(angle,i,n),980,laserBounces(h),Infinity,Math.ceil((n-i)/Math.max(1,n)),width);
    return;
  }
  if(arch==='dagger'){
    const flurry=2+Math.floor(2*Math.sqrt(h));kit.flurry=flurry;
    const n=Math.max(1,Math.round(flurry*f)),spokes=Math.max(32,n);
    for(let i=0;i<n;i++)e.chains.launch('shard',side,b,angle+(i-(n-1)/2)*2*Math.PI/spokes,1050,3,920,1,5);
  }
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
      const n=Math.max(1,Math.round(laserCount(h)*f));kit.laserShots++;
      // 40 steps of 9 degrees are exactly one turn. Wider early beams + ricochets.
      for(let i=0;i<n;i++)e.chains.launch('laser',side,origin,fan(angle,i,n),980,laserBounces(h),Infinity,Math.ceil((n-i)/Math.max(1,n)),laserWidth(h,kit.tuning.beamWidth??5));
      break;
    }
    case 'boomerang':{
      const n=Math.max(1,Math.round((2+Math.floor(h/2))*f));kit.boomGlaives=n;
      for(let i=0;i<n;i++){
        const phi=orbit(i,n,e.time),v=tangent(phi);
        e.chains.launch('glaive',side,{x:b.x+34*Math.cos(phi),y:b.y+34*Math.sin(phi)},Math.atan2(v.y,v.x),760,1,1650,1,6);
      }
      break;
    }
    case 'sword':{
      kit.cleaveDepth=4+3*Math.floor(h/2);
      const reach=kit.cleaveDepth*f*unit;
      const w=wave(reach,unit*(1.75+Math.sqrt(h)*.14)*boost,reach*.00045+.16);
      crescent(t,w,(id,d)=>push(id,Math.floor(d/unit),d*.45,P.BADGE_RED));
      // Fading slash imprint on the cut tiles.
      e.spawnFx({kind:'imprint',x:origin.x,y:origin.y,side,angle,life:1.4,size:1.1,color:P.DEEP_INK,accent:P.BADGE_RED});
      break;
    }
    case 'shield':{
      const reach=armorReach(h)*f;
      const path=zipper(t,start,side,reach,angle);
      for(const {id,d} of path)push(id,d,d*24,P.LIGHT_AQUA);
      wave(reach*unit,unit,(path.length*24+110)/1000).cells=path.map(v=>v.id);
      break;
    }
    case 'wildcard':{
      const wildBase=10+5*Math.floor(h/5);
      kit.wildRoll=Math.ceil(e.rollWildcard(wildBase,f));

      kit.wildBadgeT=.8;
      kit.wildLabel='ROLL '+kit.wildRoll;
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
      pulse((1+tier)*f,350,28,P.POISON,'poison');
      e.dropPoisonPool(b,origin.x,origin.y,1+tier);
      break;
    }
    case 'magnet':{
      kit.magnetTimer=.5;kit.magnetRadius=pullRadius(h)*unit*f;
      const cells=bfs(start,enemy,(3+2*Math.floor(h/2))*f);
      const max=cells.at(-1)?.d??0;
      for(const {id,d} of cells)push(id,max-d,(max-d)*28,P.LIGHT_AQUA);
      wave(kit.magnetRadius,unit,.5);break;
    }
    case 'dagger':{
      kit.flurry=2+Math.floor(2*Math.sqrt(h));
      const n=Math.max(1,Math.round(kit.flurry*f));
      // Exact full turns coincide. Retain multiplicity for armor and hijacks.
      const spokes=Math.max(32,n);
      for(let i=0;i<n;i++)e.chains.launch('shard',side,b,angle+(i-(n-1)/2)*2*Math.PI/spokes,1050,3,920,1,5);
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
      r.side=m.side;r.vx*=-1;r.vy*=-1;r.flash=.25;r.last=-1;r.vertices.length=1;r.vertices[0]=r.points[0];r.vertices[0].x=r.x;r.vertices[0].y=r.y;m.kit.hijacks+=r.weight;
      if(!snapped){snapped=true;e.spawnFx({kind:'hijackSnap',x:r.x,y:r.y,side:m.side,life:.15,size:1,color:m.color,accent:P.DAGGER});}
    }
  }
  for(const r of e.chains.rays){
    if(r.kind!=='glaive')continue;
    const owner=e.getPrimary(r.side);
    if(!owner)continue;
    const dx=owner.x-r.x,dy=owner.y-r.y;
    if(r.age>.45&&dx*dx+dy*dy<28*28){r.remaining=0;continue;}
    const angle=r.age<.45?Math.atan2(r.vy,r.vx)+dt*2.6:Math.atan2(dy,dx);
    r.vx=Math.cos(angle)*r.speed;r.vy=Math.sin(angle)*r.speed;
  }
  // Accumulate side bits per struck cell. Resolve a swarm once per tick,
  // independent of the number of rays and shockwave cells crossing it.
  const hits=e.chainContacts;
  hits.fill(0);
  const hasTargets=e.summons.length>0||e.bodies.length>e.sideCount;
  e.chains.advance(t,e.time*1000,dt,e.sideColors,s=>!!e.getPrimary(s)?.alive,(r,a,b)=>{
    if(!hasTargets)return;
    const id=cellAt(b.x,b.y),start=cellAt(a.x,a.y);
    if(id>=0)hits[id]|=1<<r.side;
    if(start>=0)hits[start]|=1<<r.side;
    if(id>=0)for(const j of CELLS[id].neighbors){
      const pt=CELLS[j].center;
      if(Math.hypot(pt.x-b.x,pt.y-b.y)<20+r.width*.5)hits[j]|=1<<r.side;
    }
  });
  e.chains.queue.drain(e.time*1000,f=>{
    const {cellId:id,newOwner:side,kind}=f;
    if(!e.getPrimary(side)?.alive||t.locked[id])return;
    if(hasTargets&&(kind==='sword'||kind==='shield'||kind==='hammer'||kind==='pulsar'))hits[id]|=1<<side;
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
  if(hasTargets)for(let side=0;side<e.sideCount;side++){
    const bit=1<<side;
    shatter(side,(x,y)=>(hits[cellAt(x,y)]&bit)!==0);
  }
}
