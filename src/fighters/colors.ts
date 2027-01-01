/** Canonical fighter palette, independent of position or matchup. */
import { FIGHTER_PAINT } from '../theme/palette';
export const SIGNATURE_COLORS: Record<string, readonly [string,string]> = Object.fromEntries(Object.entries(FIGHTER_PAINT).map(([id,p])=>[id,[p.base,p.lipShadow] as const]));
export function variant(hex:string, amount:number):string {
  const n=parseInt(hex.slice(1),16);
  const channel=(v:number)=>Math.round(amount>=0?v+(255-v)*amount:v*(1+amount)).toString(16).padStart(2,'0');
  return '#'+channel(n>>16)+channel((n>>8)&255)+channel(n&255);
}
export function matchPalette(defs: {id:string;color:string}[]): {colors:string[];tiles:string[]} {
  const seen=new Map<string,number>();
  const colors:string[]=[],tiles:string[]=[];
  for(const d of defs){
    const count=seen.get(d.id)??0;seen.set(d.id,count+1);
    const [base]=SIGNATURE_COLORS[d.id]??[d.color,variant(d.color,-.7)];
    const adjustment=[0,.39,-.35,.67][count]??0;
    colors.push(variant(base,adjustment).toUpperCase());
    // Rich V1 block palette: full-saturation base (no muddy lip-shadow mix).
    tiles.push(variant(base,adjustment).toUpperCase());
  }
  return {colors,tiles};
}
