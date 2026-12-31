/** Canonical fighter palette, independent of position or matchup. */
export const SIGNATURE_COLORS: Record<string, readonly [string,string]> = {
  sword:['#E63946','#5C111A'], hammer:['#F4A226','#5E3B08'],
  vampire:['#9E0B2B','#3D0412'], laser:['#D946EF','#4A1259'],
  clone:['#06D6E8','#064954'], shield:['#2563EB','#0F2766'],
  poison:['#22C55E','#0B4A23'], bow:['#10B981','#083D2F'],
  boomerang:['#F97316','#5E2806'], dagger:['#67E8F9','#164652'],
  magnet:['#6366F1','#1E1B5E'], wildcard:['#E2D9F3','#3F3557'],
};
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
    const [base,tile]=SIGNATURE_COLORS[d.id]??[d.color,variant(d.color,-.7)];
    const adjustment=[0,.39,-.35,.67][count]??0;
    colors.push(variant(base,adjustment).toUpperCase());
    tiles.push(variant(tile,adjustment*.55).toUpperCase());
  }
  return {colors,tiles};
}
