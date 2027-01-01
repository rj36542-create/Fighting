import {CUT,snapTurn} from '../theme/cutoutStyle';
import type {SpriteSheetVFXPlayer} from './vfxSpritePlayer';
import { P } from '../theme/palette';
import { ARENA } from '../config/layout';
import { evolutionStage, type FighterBody } from '../physics/engine';
import { getCachedSprite, spriteUrl } from './spriteCache';
import { weaponCutout } from './weaponCutoutCache';
export const BEAT={ANTICIPATION:28,EXECUTION:85,RECOVERY:120} as const;
const rad=Math.PI/180;
const clamp=(x:number)=>Math.max(0,Math.min(1,x));
const expo=(t:number)=>t>=1?1:1-2**(-10*t);
const backIn=(t:number)=>t*t*(2.70158*t-1.70158);
const backOut=(t:number)=>1+2.70158*(t-1)**3+1.70158*(t-1)**2;
const lerp=(a:number,b:number,t:number)=>a+(b-a)*t;
type Phase='idle'|'windup'|'strike'|'recoil';
export interface WeaponPose {z:number;phase:Phase;rotation:number;sx:number;sy:number;kick:number;intensity:number;scaleSnap:number}
/** Absolute seconds drive all three beats, independent of display refresh. */
export function weaponPose(b:FighterBody,time:number):WeaponPose {
  const impact=BEAT.ANTICIPATION+BEAT.EXECUTION;
  const active=b.actionDur>0,ms=b.actionT*1000;
  const phase:Phase=!active?'idle':ms<BEAT.ANTICIPATION?'windup':ms<impact?'strike':'recoil';
  const w=phase==='windup'?backIn(clamp(ms/BEAT.ANTICIPATION)):1;
  const x=phase==='strike'?expo(clamp((ms-BEAT.ANTICIPATION)/BEAT.EXECUTION)):phase==='recoil'?1:0;
  const r=phase==='recoil'?backOut(clamp((ms-impact)/BEAT.RECOVERY)):0;
  const cruise=4+Math.sin(time*4)*1.2;
  const swing=phase==='idle'?0:phase==='windup'?-35*w:phase==='recoil'?115*(1-r):lerp(-35,115,x);
  const press=phase==='idle'?0:phase==='windup'?0:phase==='recoil'?1-r:x;
  const charge=phase==='windup'?w:phase==='strike'?1-x:0;
  const z=phase==='idle'?cruise:phase==='windup'?lerp(4,12,w):phase==='strike'?12*(1-x):cruise*r;
  const id=b.isMini?'clone':b.emblem;
  const aim=(active||b.aimTimer>0?b.weaponAngle:b.heading)+Math.PI/2;
  let rotation=aim,kick=0;
  switch(id){
    case 'sword':case 'vampire':rotation+=swing*rad;break;
    case 'hammer':rotation+=swing*.85*rad;break;
    case 'laser':kick=-18*press;break;
    case 'shield':kick=14*press;break;
    case 'bow':rotation+=Math.PI/2;kick=-10*charge-7*press;break;
    case 'boomerang':rotation=snapTurn(time,7)+b.uid+press*2;break;
    case 'clone':rotation=aim+.2*press;break;
    case 'poison':rotation+=.5*press;break;
    case 'dagger':rotation+=.7*press;kick=10*press;break;
    case 'magnet':rotation+=.12*Math.sin(time*70)*press;kick=-9*press;break;
    default:rotation=aim+press*Math.PI*2;break;
  }
  return {z:Math.max(0,z),phase,rotation,sx:1-.10*charge+.18*press,sy:1+.12*charge-.14*press,kick,intensity:active?1-clamp(ms/305):0,scaleSnap:1+.24*clamp(b.tierPulse/.32)};
}
export function drawAnimatedWeapon(c:CanvasRenderingContext2D,b:FighterBody,time:number,introT?:number,vfx?:SpriteSheetVFXPlayer):void {
  const id=b.isMini?'clone':b.emblem,cut=weaponCutout(id),sprite=cut?.canvas??getCachedSprite(spriteUrl('weapons',id));
  if(!sprite)return;
  const p=weaponPose(b,time),size=b.radius*5.32*(b.isMini?b.sizeMult:1);
  // 5-second intro: drop in early, crouch-anticipate on the 3-2-1 beats (3.6s-4.5s),
  // then spring-launch on FIGHT! (4.5s) and settle exactly as the fight begins (5.0s).
  if(introT!==undefined){
    if(introT<3.6)p.z=lerp(28,4,backOut(clamp((introT-4.22)/.55)));
    else if(introT<4.5){
      const pulse=Math.sin(((introT-3.6)%0.3)/0.3*Math.PI);
      p.z=4-pulse*7;p.sy*=1-.09*pulse;p.sx*=1+.055*pulse;
    }else{
      const f=clamp((introT-4.5)/0.5);
      const hop=Math.sin(Math.min(1,f*1.5)*Math.PI)*(1-f*.3);
      p.z=4+hop*34;p.sy*=1+.06*hop;p.sx*=1-.035*hop;
    }
  }
  const aim=b.aimTimer>0?b.weaponAngle:b.heading;
  // Inward visual edge clearance near the four walls so sword/hammer blades
  // are never sliced off by the wooden frame (simulation position is untouched).
  const clearance=Math.max(32,size*.46);
  let edgeDx=0,edgeDy=0;
  if(b.x-ARENA.x<clearance)edgeDx+=clearance-(b.x-ARENA.x);
  if(ARENA.x+ARENA.w-b.x<clearance)edgeDx-=clearance-(ARENA.x+ARENA.w-b.x);
  if(b.y-ARENA.y<clearance)edgeDy+=clearance-(b.y-ARENA.y);
  if(ARENA.y+ARENA.h-b.y<clearance)edgeDy-=clearance-(ARENA.y+ARENA.h-b.y);
  const vx=b.x+edgeDx,vy=b.y+edgeDy;
  const x=vx+Math.cos(aim)*p.kick,y=vy+Math.sin(aim)*p.kick;
  // Anchor the grip in its idle position; the blade rotates around that grip.
  const px=(cut?.pivotX??.5)*size,py=(cut?.pivotY??.5)*size;
  const ox=px-size/2,oy=py-size/2;
  let pivotX=x+Math.cos(aim+Math.PI/2)*ox-Math.sin(aim+Math.PI/2)*oy;
  let pivotY=y+Math.sin(aim+Math.PI/2)*ox+Math.cos(aim+Math.PI/2)*oy;
  // Clamp the transformed bounds, including the grip, lift and shadow.
  const cos=Math.cos(p.rotation),sin=Math.sin(p.rotation);
  const ax=p.sx*p.scaleSnap,ay=p.sy*p.scaleSnap;
  const lift=1+p.z/CUT.dy;
  const hx=size*.5*(Math.abs(cos*ax)+Math.abs(sin*ay));
  const hy=size*.5*(Math.abs(sin*ax)+Math.abs(cos*ay));
  const cx=cos*ox*ax-sin*oy*ay,cy=sin*ox*ax+cos*oy*ay;
  pivotX=Math.max(ARENA.x+hx,Math.min(ARENA.x+ARENA.w-hx-CUT.dx*lift,pivotX-cx))+cx;
  pivotY=Math.max(ARENA.y+hy+p.z,Math.min(ARENA.y+ARENA.h-hy-CUT.dy,pivotY-cy))+cy;
  function piece(image:CanvasImageSource,dx:number,dy:number){
    c.save();c.translate(pivotX+dx,pivotY+dy);c.rotate(p.rotation);c.scale(p.sx*p.scaleSnap,p.sy*p.scaleSnap);
    c.globalAlpha=1;c.drawImage(image,-px,-py,size,size);c.restore();
  }
  // Surge aura: stepped vector shockwave (no coded arcs).
  if(vfx&&!b.isMini&&b.surge>.01){
    vfx.draw(c,'shockwave',vx,vy-p.z,size*1.3,time*1.6,(time*1.3)%1,b.color);
  }
  if(vfx&&!b.isMini&&(id==='sword'||id==='vampire'||id==='dagger')&&p.phase!=='idle'&&p.phase!=='windup'){
    vfx.draw(c,'swing',pivotX,pivotY-p.z,size*1.65,p.rotation-Math.PI/2,Math.max(0,Math.min(.999,(b.actionT-BEAT.ANTICIPATION/1000)/.35)),b.color);
  }
  if(cut)piece(cut.shadow,CUT.dx*lift,CUT.dy);
  piece(sprite,0,-p.z);
  if(!b.isMini){
    const stage=evolutionStage(b.evolutionHits);
    if(stage||id==='clone'){
      c.save();c.translate(vx,vy-p.z-size*.44);
      for(let i=0;i<Math.max(stage,id==='clone'?1:0);i++){
        const dx=(i-(Math.max(stage,1)-1)/2)*9;c.fillStyle=P.MOON_CREAM;c.strokeStyle=P.DEEP_INK;c.lineWidth=2;
        c.beginPath();c.moveTo(dx,-8);c.lineTo(dx+5,0);c.lineTo(dx,-2);c.lineTo(dx-5,0);c.closePath();c.fill();c.stroke();
      }c.restore();
    }
  }
}
