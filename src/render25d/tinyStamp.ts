import {getCachedSprite,spriteUrl} from './spriteCache';

type Stamp='clone'|'bow_arrow'|'dagger'|'boomerang'|'vampire_bat';
const cache:Partial<Record<Stamp,HTMLCanvasElement>>={};
/** Downsample the approved cutout once, and retry if assets are still loading. */
export function tinyStamp(id:Stamp){
  if(cache[id])return cache[id];
  const source=getCachedSprite(spriteUrl('weapons',id));
  if(!source)return;
  const tile=document.createElement('canvas');
  tile.width=tile.height=id==='clone'?32:48;
  tile.getContext('2d')!.drawImage(source,0,0,tile.width,tile.height);
  return cache[id]=tile;
}
