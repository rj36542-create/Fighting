import {getCachedSprite,spriteUrl} from './spriteCache';
import type {MatchEngine} from '../physics/engine';
import {snapTurn} from '../theme/cutoutStyle';
import {P} from '../theme/palette';

type Stamp='bow_arrow'|'dagger'|'boomerang';
const cache:Partial<Record<Stamp,HTMLCanvasElement>>={};
/** Downsample the approved cutout once, and retry if assets are still loading. */
export function tinyStamp(id:Stamp){
  if(cache[id])return cache[id];
  const source=getCachedSprite(spriteUrl('weapons',id));
  if(!source)return;
  const tile=document.createElement('canvas');
  tile.width=tile.height=48;
  tile.getContext('2d')!.drawImage(source,0,0,tile.width,tile.height);
  return cache[id]=tile;
}


const totals=new Uint32Array(4);
const position=new Uint32Array(4);
/** Keep the original trail and impact choreography intact. Only fill gaps
 * between its representative sprite heads when a swarm exceeds ten rays. */
export function drawAdditionalHeads(ctx:CanvasRenderingContext2D,e:MatchEngine){
  const rays=e.chains.rays;
  if(rays.length<=10)return;
  totals.fill(0);position.fill(0);
  for(const r of rays)totals[r.side]++;
  ctx.save();ctx.fillStyle=P.WARM_PAPER;
  for(const r of rays){
    if(position[r.side]++%Math.ceil(totals[r.side]/10)===0)continue;
    if(r.kind==='laser'||r.kind==='reversed'){
      ctx.beginPath();ctx.arc(r.x,r.y,7,0,Math.PI*2);ctx.fill();
      continue;
    }
    const sprite=tinyStamp(r.kind==='arrow'?'bow_arrow':r.kind==='shard'?'dagger':'boomerang');
    if(!sprite)continue;
    const size=r.kind==='shard'?36:47;
    ctx.save();ctx.translate(Math.round(r.x),Math.round(r.y));
    ctx.rotate(r.kind==='glaive'?snapTurn(e.time,9):Math.atan2(r.vy,r.vx)+Math.PI/2);
    ctx.drawImage(sprite,-size/2,-size/2,size,size);ctx.restore();
  }
  ctx.restore();
}
