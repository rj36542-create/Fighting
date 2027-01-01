import { P } from '../theme/palette';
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
export function drawAnimatedWeapon(c:CanvasRenderingContext2D,b:FighterBody,time:number,introT?:number):void {
  const id=b.isMini?'clone':b.emblem,cut=weaponCutout(id),sprite=cut?.canvas??getCachedSprite(spriteUrl('weapons',id));
  if(!sprite)return;
  const p=weaponPose(b,time),size=b.radius*5.32*(b.isMini?b.sizeMult:1);
  if(introT!==undefined)p.z=lerp(28,4,backOut(clamp((introT-2.21)/.22)));
  const aim=b.aimTimer>0?b.weaponAngle:b.heading;
  const x=b.x+Math.cos(aim)*p.kick,y=b.y+Math.sin(aim)*p.kick;
  // Anchor the grip in its idle position; the blade rotates around that grip.
  const px=(cut?.pivotX??.5)*size,py=(cut?.pivotY??.5)*size;
  const ox=px-size/2,oy=py-size/2;
  const pivotX=x+Math.cos(aim+Math.PI/2)*ox-Math.sin(aim+Math.PI/2)*oy;
  const pivotY=y+Math.sin(aim+Math.PI/2)*ox+Math.cos(aim+Math.PI/2)*oy;
  function piece(image:CanvasImageSource,dx:number,dy:number,opacity:number){
    c.save();c.translate(pivotX+dx,pivotY+dy);c.rotate(p.rotation);c.scale(p.sx*p.scaleSnap,p.sy*p.scaleSnap);
    c.globalAlpha*=opacity;c.drawImage(image,-px,-py,size,size);c.restore();
  }
  if(!b.isMini&&b.surge>.01){
    c.save();c.translate(b.x,b.y);c.rotate(time*5);c.lineCap='butt';
    for(let i=0;i<4;i++){
      c.beginPath();c.arc(0,0,size*.51,i*Math.PI/2,i*Math.PI/2+1.0);
      c.strokeStyle=P.DEEP_INK;c.lineWidth=11;c.stroke();c.strokeStyle=P.BURNT_ORANGE;c.lineWidth=7;c.stroke();c.strokeStyle=P.WARM_PAPER;c.lineWidth=2;c.stroke();
    }c.restore();
  }
  // V3.1 (3df3c8f) sweep geometry: trailing arc + bright final 45%
  // of its span. Use the modern hilt anchor and solid stepped strokes
  // rather than building a live gradient per swinging weapon.
  if(!b.isMini&&(id==='sword'||id==='vampire'||id==='dagger')&&p.phase!=='idle'&&p.phase!=='windup'){
    const span=Math.min(1.5,Math.abs(b.kit.weapon.spin*b.spinMult)*.085);
    const a=p.rotation-Math.PI/2,dir=b.kit.weapon.spin*b.spinMult>=0?-1:1;
    const reach=Math.max(size*.42,py-size*.09),fade=p.phase==='recoil'?p.intensity*2:1;
    c.save();c.lineCap='round';
    c.globalAlpha=.42*fade;c.strokeStyle=b.accent;c.lineWidth=9;
    c.beginPath();c.arc(pivotX,pivotY-p.z,reach,a,a+dir*span,dir<0);c.stroke();
    c.globalAlpha=.8*fade;c.strokeStyle=P.WARM_PAPER;c.lineWidth=2.4;
    c.beginPath();c.arc(pivotX,pivotY-p.z,reach*.98,a+dir*span*.55,a+dir*span,dir<0);c.stroke();c.restore();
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
      c.save();c.translate(b.x,b.y-p.z-size*.44);
      for(let i=0;i<Math.max(stage,id==='clone'?1:0);i++){
        const dx=(i-(Math.max(stage,1)-1)/2)*9;c.fillStyle=P.MOON_CREAM;c.strokeStyle=P.DEEP_INK;c.lineWidth=2;
        c.beginPath();c.moveTo(dx,-8);c.lineTo(dx+5,0);c.lineTo(dx,-2);c.lineTo(dx-5,0);c.closePath();c.fill();c.stroke();
      }c.restore();
    }
    if(id==='bow'&&p.intensity>0){
      c.save();c.translate(b.x,b.y-p.z);c.rotate(p.rotation);c.strokeStyle=P.MOON_CREAM;c.lineWidth=3;c.beginPath();c.moveTo(0,-size*.3);c.lineTo(-10*p.intensity,0);c.lineTo(0,size*.3);c.stroke();c.restore();
    }
  }
}
