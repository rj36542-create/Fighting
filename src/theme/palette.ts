import {CUT,installCutoutStyle} from './cutoutStyle';
/** Single source of truth for the painted-paper tabletop. */
export const P: Readonly<Record<'NIGHT_TEAL'|'NIGHT_TEAL_DEEP'|'WARM_PAPER'|'MOON_CREAM'|'DEEP_INK'|'BADGE_RED'|'BURNT_ORANGE'|'GOLD'|'LIGHT_AQUA'|'ROOF_RUST'|'SWORD'|'HAMMER'|'DAGGER'|'BOW'|'VAMPIRE'|'LASER'|'SHIELD'|'BOOMERANG'|'CLONE'|'WILDCARD'|'POISON'|'MAGNET',string>> = Object.freeze({
  NIGHT_TEAL:'#1F5F63', NIGHT_TEAL_DEEP:'#154144', WARM_PAPER:'#F4EEDB', MOON_CREAM:'#F4E7B0',
  DEEP_INK:CUT.ink, BADGE_RED:'#CF432F', BURNT_ORANGE:'#E8792B', GOLD:'#F2B63C',
  LIGHT_AQUA:'#7EC6BD', ROOF_RUST:'#A8442C',
  SWORD:'#EB5044', HAMMER:'#F8C059', DAGGER:'#27D1E8', BOW:'#2ABF6C',
  VAMPIRE:'#931934', LASER:'#B8449E', SHIELD:'#265EC1', BOOMERANG:'#DE7F44',
  CLONE:'#93CDB2', WILDCARD:'#7747CC', POISON:'#9BC948', MAGNET:'#3D4B80',
});
export function rgbChannels(hex:string):[number,number,number] {
  const n=parseInt(hex.slice(1),16); return [(n>>16)&255,(n>>8)&255,n&255];
}
export function alpha(hex:string,a:number):string {return 'rgba('+rgbChannels(hex).join(',')+','+a+')';}
function hexOf(rgb:number[]):string {return '#'+rgb.map(c=>Math.round(Math.max(0,Math.min(255,c))).toString(16).padStart(2,'0')).join('').toUpperCase();}
export function mix(a:string,b:string,t:number):string {const x=rgbChannels(a),y=rgbChannels(b);return hexOf(x.map((v,i)=>v+(y[i]-v)*t));}
export function lightness(hex:string,delta:number):string {
  const [r,g,b]=rgbChannels(hex).map(v=>v/255);
  const hi=Math.max(r,g,b),lo=Math.min(r,g,b),l=(hi+lo)/2,d=hi-lo;
  const s=d===0?0:d/(1-Math.abs(2*l-1));
  const next=Math.max(0,Math.min(1,l+delta)),c=(1-Math.abs(2*next-1))*s;
  return hexOf([r,g,b].map(v=>255*(d===0?next:(v-lo)/d*c+next-c/2)));
}
// Preserve hue while targeting a fixed brightness difference for each accent.
function tone(base:string,delta:number){
  const [r,g,b]=rgbChannels(base),y=.299*r+.587*g+.114*b;
  return mix(base,delta<0?"#000000":"#FFFFFF",Math.abs(delta)/(delta<0?y:255-y));
}
const ids=['sword','hammer','dagger','bow','vampire','laser','shield','boomerang','clone','wildcard','poison','magnet'] as const;
export const FIGHTER_PAINT = Object.freeze(Object.fromEntries(ids.map(id=>{
  const base=P[id.toUpperCase() as keyof typeof P];return [id,Object.freeze({base,lipShadow:tone(base,-32),topRim:tone(base,32)})];
}))) as Readonly<Record<string,Readonly<{base:string;lipShadow:string;topRim:string}>>>;
/** Semantic aliases for the existing shared card and text helpers. */
export const PALETTE = {
  ink:P.DEEP_INK,inkSoft:P.NIGHT_TEAL_DEEP,panel:P.NIGHT_TEAL_DEEP,panelEdge:P.DEEP_INK,
  cream:P.WARM_PAPER,paper:P.WARM_PAPER,white:P.WARM_PAPER,gold:P.GOLD,goldDeep:P.HAMMER,
  red:P.BADGE_RED,redDeep:P.ROOF_RUST,cyan:P.DAGGER,cyanDeep:P.NIGHT_TEAL,green:P.CLONE,greenDeep:P.BOW,purple:P.WILDCARD,
  table:P.NIGHT_TEAL,tableDark:P.NIGHT_TEAL_DEEP,tableGlow:P.LIGHT_AQUA,wood:P.NIGHT_TEAL,woodDark:P.NIGHT_TEAL_DEEP,woodLight:P.WARM_PAPER,
  stone:P.MAGNET,stoneDark:P.DEEP_INK,stoneLight:P.LIGHT_AQUA,lavaArena:P.ROOF_RUST,lavaDark:P.DEEP_INK,lavaGlow:P.BURNT_ORANGE,
  ice:P.LIGHT_AQUA,iceDark:P.NIGHT_TEAL,iceLight:P.WARM_PAPER,
  shadow:alpha(P.DEEP_INK,.38),shadowSoft:alpha(P.DEEP_INK,.22),shade:alpha(P.DEEP_INK,.28),highlight:alpha(P.MOON_CREAM,.35),
  hpBack:P.DEEP_INK,hpGreen:P.CLONE,hpAmber:P.GOLD,hpRed:P.BADGE_RED,hpLag:P.MOON_CREAM,
};
export type PaletteKey=keyof typeof PALETTE;
export function installPaperPalette():void {
  const style=document.documentElement.style;
  installCutoutStyle(style);
  for(const [key,value] of Object.entries(P)){
    const name=key.toLowerCase().replaceAll('_','-');
    style.setProperty('--paint-'+name,value);style.setProperty('--rgb-'+name,rgbChannels(value).join(' '));
  }
}
