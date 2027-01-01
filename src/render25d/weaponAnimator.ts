import type {SpriteSheetVFXPlayer} from './vfxSpritePlayer';
import { P } from '../theme/palette';
import { ARENA } from '../config/layout';
import { evolutionStage, type FighterBody } from '../physics/engine';
import { getCachedSprite, spriteUrl } from './spriteCache';
import { weaponCutout } from './weaponCutoutCache';
export const BEAT={ANTICIPATION:65,EXECUTION:85,HITSTOP:35,RECOVERY:120} as const;
const rad=Math.PI/180;
const clamp=(x:number)=>Math.max(0,Math.min(1,x));
const expo=(t:number)=>t>=1?1:1-2**(-10*t);
const backIn=(t:number)=>t*t*(2.70158*t-1.70158);
const backOut=(t:number)=>1+2.70158*(t-1)**3+1.70158*(t-1)**2;
const lerp=(a:number,b:number,t:number)=>a+(b-a)*t;
type Phase='idle'|'windup'|'strike'|'hitstop'|'recoil';
export interface WeaponPose {z:number;phase:Phase;rotation:number;sx:number;sy:number;kick:number;intensity:number;scaleSnap:number}
/** Absolute seconds drive all three beats, independent of display refresh. */
export function weaponPose(b:FighterBody,time:number):WeaponPose {
  const active=b.actionDur>0,ms=b.actionT*1000;
  const phase:Phase=!active?'idle':ms<65?'windup':ms<150?'strike':ms<185?'hitstop':'recoil';
  const w=phase==='windup'?backIn(clamp(ms/65)):1;
  const x=phase==='strike'?expo(clamp((ms-65)/85)):phase==='hitstop'||phase==='recoil'?1:0;
  const r=phase==='recoil'?backOut(clamp((ms-185)/120)):0;
  const cruise=4+Math.sin(time*4)*1.2;
  const swing=phase==='idle'?0:phase==='windup'?-35*w:phase==='recoil'?115*(1-r):lerp(-35,115,x);
  const press=phase==='idle'?0:phase==='windup'?0:phase==='recoil'?1-r:x;
  const charge=phase==='windup'?w:phase==='strike'?1-x:0;
  const z=phase==='idle'?cruise:phase==='windup'?lerp(4,12,w):phase==='strike'?12*(1-x):phase==='hitstop'?0:cruise*r;
  const id=b.isMini?'clone':b.emblem;
  const aim=(active||b.aimTimer>0?b.weaponAngle:b.heading)+Math.PI/2;
  let rotation=aim,kick=0;
  switch(id){
    case 'sword':case 'vampire':rotation+=swing*rad;break;
    case 'hammer':rotation+=swing*.85*rad;break;
    case 'laser':kick=-18*press;break;
    case 'shield':kick=14*press;break;
    case 'bow':rotation+=Math.PI/2;kick=-10*charge-7*press;break;
    case 'boomerang':rotation=time*17+b.uid+press*2;break;
    case 'clone':rotation=time*3.9+b.uid;break;
    case 'poison':rotation+=.5*press;break;
    case 'dagger':rotation+=.7*press;kick=10*press;break;
    case 'magnet':rotation+=.12*Math.sin(time*70)*press;kick=-9*press;break;
    default:rotation=time*.65+press*Math.PI*3;break;
  }
  return {z:Math.max(0,z),phase,rotation,sx:1-.10*charge+.18*press,sy:1+.12*charge-.14*press,kick,intensity:active?1-clamp(ms/305):0,scaleSnap:1+.24*clamp(b.tierPulse/.32)};
}
export function drawAnimatedWeapon(c:CanvasRenderingContext2D,b:FighterBody,time:number,introT?:number,vfx?:SpriteSheetVFXPlayer):void {
  const id=b.isMini?'clone':b.emblem,cut=weaponCutout(id),sprite=cut?.canvas??getCachedSprite(spriteUrl('weapons',id));
  if(!sprite)return;
  const p=weaponPose(b,time),size=b.radius*5.32*(b.isMini?b.sizeMult:1);
  // 5-second intro countdown & launch: weapons drop onto their carrier pucks near the end.
  if(introT!==undefined)p.z=lerp(28,4,backOut(clamp((introT-4.22)/.55)));
  const aim=b.aimTimer>0?b.weaponAngle:b.heading;
  // Subtle inward visual edge clearance near the four walls so sword/hammer blades
  // are never sliced off by the wooden frame (simulation position is untouched).
  const clearance=Math.max(26,b.radius*1.35);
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
  const pivotX=x+Math.cos(aim+Math.PI/2)*ox-Math.sin(aim+Math.PI/2)*oy;
  const pivotY=y+Math.sin(aim+Math.PI/2)*ox+Math.cos(aim+Math.PI/2)*oy;
  function piece(image:CanvasImageSource,dx:number,dy:number,opacity:number){
    c.save();c.translate(pivotX+dx,pivotY+dy);c.rotate(p.rotation);c.scale(p.sx*p.scaleSnap,p.sy*p.scaleSnap);
    c.globalAlpha*=opacity;c.drawImage(image,-px,-py,size,size);c.restore();
  }
  // 2D tabletop carrier puck / token directly underneath every fighter.
  // Fill = locked fighter color; 2.5px deep-ink outline; 1.5px warm-paper rim;
  // flat offset grounded shadow (+3px,+5px, 0.35 alpha, zero shadowBlur).
  if(!b.isMini){
    const r=Math.max(24,b.radius*1.02);
    c.save();
    c.fillStyle='rgba(28,28,24,0.35)';c.beginPath();c.arc(vx+3,vy+5,r,0,Math.PI*2);c.fill();
    c.fillStyle=b.color;c.beginPath();c.arc(vx,vy,r,0,Math.PI*2);c.fill();
    c.lineWidth=2.5;c.strokeStyle=P.DEEP_INK;c.stroke();
    c.beginPath();c.arc(vx,vy,Math.max(2,r-4),0,Math.PI*2);c.lineWidth=1.5;c.strokeStyle=P.WARM_PAPER;c.stroke();
    c.restore();
  }
  if(!b.isMini&&b.surge>.01){
    c.save();c.translate(vx,vy);c.rotate(time*5);c.lineCap='butt';
    for(let i=0;i<4;i++){
      c.beginPath();c.arc(0,0,size*.51,i*Math.PI/2,i*Math.PI/2+1.0);
      c.strokeStyle=P.DEEP_INK;c.lineWidth=11;c.stroke();c.strokeStyle=P.BURNT_ORANGE;c.lineWidth=7;c.stroke();c.strokeStyle=P.WARM_PAPER;c.lineWidth=2;c.stroke();
    }c.restore();
  }
  if(vfx&&!b.isMini&&(id==='sword'||id==='vampire'||id==='dagger')&&p.phase!=='idle'&&p.phase!=='windup'){
    vfx.draw(c,'swing',pivotX,pivotY-p.z,size*1.65,p.rotation-Math.PI/2,Math.max(0,Math.min(.999,(b.actionT-.065)/.35)),b.color);
  }
  if(cut)piece(cut.shadow,4,6+p.z*.8,.38);
  if(!b.isMini&&id==='dagger'&&p.intensity>0){
    c.save();c.globalAlpha=.2*p.intensity;
    for(let i=1;i<=2;i++){const old=b.trail[Math.max(0,b.trail.length-i-1)];if(old)piece(sprite,old.x-b.x,old.y-b.y-p.z,.65/i);}
    c.restore();
  }
  piece(sprite,0,-p.z,b.alive?1:.4);
  if(!b.isMini){
    const stage=evolutionStage(b.evolutionHits);
    if(stage||id==='clone'){
      c.save();c.translate(vx,vy-p.z-size*.44);
      for(let i=0;i<Math.max(stage,id==='clone'?1:0);i++){
        const dx=(i-(Math.max(stage,1)-1)/2)*9;c.fillStyle=P.MOON_CREAM;c.strokeStyle=P.DEEP_INK;c.lineWidth=2;
        c.beginPath();c.moveTo(dx,-8);c.lineTo(dx+5,0);c.lineTo(dx,-2);c.lineTo(dx-5,0);c.closePath();c.fill();c.stroke();
      }c.restore();
    }
    if(id==='bow'&&p.intensity>0){
      c.save();c.translate(vx,vy-p.z);c.rotate(p.rotation);c.strokeStyle=P.MOON_CREAM;c.lineWidth=3;c.beginPath();c.moveTo(0,-size*.3);c.lineTo(-10*p.intensity,0);c.lineTo(0,size*.3);c.stroke();c.restore();
    }
  }
}
