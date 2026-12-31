import { gsap } from 'gsap';
import { evolutionStage, type FighterBody } from '../physics/engine';
import { getCachedSprite, spriteUrl } from './spriteCache';

const back=gsap.parseEase('back.in(1.7)'),expo=gsap.parseEase('expo.out'),elastic=gsap.parseEase('back.out(1.7)');
const DEG=Math.PI/180;
type Phase='idle'|'windup'|'strike'|'hitstop'|'recoil';
export interface WeaponPose { z:number; phase:Phase; rotation:number; sx:number; sy:number; kick:number; intensity:number; pivot:number }
/** Pure time-based animation: no extra simulation steps, allocations of sprites, or DOM work. */
export function weaponPose(b:FighterBody,time:number):WeaponPose {
  const id=b.isMini?'clone':b.emblem;
  const active=b.actionDur>0;
  const t=active?Math.min(b.actionT,.3):0;
  const phase:Phase=!active?'idle':t<.055?'windup':t<.115?'strike':t<.15?'hitstop':'recoil';
  const wind=phase==='windup'?t/.055:0;
  const attack=phase==='strike'?(t-.055)/.06:phase==='hitstop'?1:phase==='recoil'?Math.max(0,1-(t-.15)/Math.max(.045,b.actionDur-.15)):0;
  const glow=active?Math.max(0,1-t/Math.max(.18,b.actionDur)):0;
  const aim=(active||b.aimTimer>0?b.weaponAngle:b.heading)+Math.PI/2;
  let rotation=aim,sx=1,sy=1,kick=0,pivot=0;
  const sway=Math.sin(time*5+b.uid);
  switch(id){
    case 'hammer': rotation=aim-45*DEG*wind+75*DEG*attack+sway*.07;pivot=.32;sx=1+.18*wind+.25*attack;sy=1+.18*wind-.22*attack;break;
    case 'sword': rotation=aim+DEG*(!active?0:t<.055?-75*back(wind):t<.115?-75+150*expo(attack):t<.15?75:75*(1-elastic(1-attack)));pivot=.23;sx=1+.08*attack;break;
    case 'vampire': rotation=aim-62*DEG*wind+100*DEG*attack;pivot=.24;break;
    case 'laser': rotation=aim;kick=-18*attack;sy=1-.18*attack;sx=1+.08*wind;break;
    case 'clone': rotation=time*3.9+b.uid;sx=1+.045*sway+.35*attack;sy=1+.045*sway-.30*attack;break;
    case 'shield': rotation=aim;sx=1-.22*attack;sy=1+.24*attack;kick=14*attack;break;
    case 'poison': rotation=aim+Math.max(-.26,Math.min(.26,b.vx/2000))+.50*attack;sx=1+.12*attack;sy=1-.12*attack;break;
    case 'bow': rotation=aim+Math.PI/2;sx=1-.14*wind;sy=1+.12*wind;kick=-12*wind+10*attack;break;
    case 'boomerang': rotation=time*17+b.uid+attack*2;break;
    case 'dagger': rotation=aim+DEG*45*Math.sin(t*64)*attack;kick=10*attack;pivot=.18;break;
    case 'magnet': rotation=aim+Math.sin(time*70)*.13*attack;kick=8*attack;break;
    default: rotation=time*.65+sway*.16+attack*Math.PI*3;sx=1+.15*attack;sy=1-.11*attack;break;
  }
  const cruise=5+1.5*Math.sin(time);
  const z=phase==='windup'?cruise+16*back(wind):phase==='strike'?(cruise+16)*(1-expo(attack)):phase==='hitstop'?0:phase==='recoil'?cruise*elastic(1-attack):cruise;
  const press=phase==='hitstop'?.09:0;
  return {z,phase,rotation,sx:sx+press,sy:sy-press,kick,intensity:glow,pivot};
}

/** Standalone transparent weapon; effects remain separate from the physical body. */
export function drawAnimatedWeapon(ctx:CanvasRenderingContext2D,b:FighterBody,time:number):void{
  const arch=b.isMini?'clone':b.emblem;
  const sprite=getCachedSprite(spriteUrl('weapons',arch));
  if(!sprite)return;
  const p=weaponPose(b,time);
  // Last Stand is a subtle additive aura; only a real Clone core gets the
  // bright crown outline. No solid puck or disc is introduced.
  if(b.surge>.01){
    ctx.save();const r=b.radius*3.9;
    const glow=ctx.createRadialGradient(b.x,b.y,r*.15,b.x,b.y,r);
    glow.addColorStop(0,'rgba(255,246,190,.32)');glow.addColorStop(.44,'rgba(255,170,42,.82)');glow.addColorStop(.73,b.color+'b0');glow.addColorStop(1,b.color+'00');
    ctx.globalAlpha=b.surge*.95;ctx.fillStyle=glow;ctx.beginPath();ctx.arc(b.x,b.y,r,0,Math.PI*2);ctx.fill();
    if(!b.isMini){ctx.strokeStyle='#fff0ab';ctx.lineWidth=2.5;ctx.beginPath();for(let i=0;i<=24;i++){const a=i*Math.PI/12+time*2.2,rad=r*(.68+.12*Math.sin(i*5+time*23));const x=b.x+Math.cos(a)*rad,y=b.y+Math.sin(a)*rad;if(i===0)ctx.moveTo(x,y);else ctx.lineTo(x,y);}ctx.closePath();ctx.stroke();}
    ctx.restore();
  }

  if(b.isMini){
    // Weighted mega-units still represent exact combined power; tiny visual
    // silhouettes stay legible rather than growing into another main core.
    ctx.save();ctx.translate(b.x,b.y);
    ctx.shadowColor=b.color;ctx.shadowBlur=5;ctx.fillStyle=b.color;
    ctx.beginPath();ctx.arc(0,0,b.radius*1.65,0,Math.PI*2);ctx.fill();
    ctx.shadowBlur=0;ctx.strokeStyle='#f0ffff';ctx.lineWidth=1.6;ctx.stroke();
    if(b.megaStacks>0){ctx.strokeStyle=b.color;ctx.beginPath();ctx.arc(0,0,b.radius*2.05,0,Math.PI*2);ctx.stroke();}
    ctx.restore();return;
  }
  const stage=evolutionStage(b.evolutionHits);
  const size=b.radius*5.32*(b.isMini?b.sizeMult:1);
  const ang=b.aimTimer>0?b.weaponAngle:b.heading;
  const draw=(x:number,y:number,alpha:number,rot:number,ghost=false)=>{
    ctx.save();ctx.translate(x,y-p.z);
    if(!ghost){
      // Draw only the projected alpha silhouette by offsetting its source off canvas.
      ctx.save();ctx.shadowColor='#090505cb';ctx.shadowBlur=2+p.z*.42;
      ctx.shadowOffsetX=4096;ctx.shadowOffsetY=6+p.z*.9;
      const m=ctx.getTransform();m.e-=4096;ctx.setTransform(m);ctx.rotate(rot);
      const k=1-.007*p.z;ctx.scale(p.sx*k,p.sy*k);
      ctx.drawImage(sprite,-size/2,-size/2,size,size);ctx.restore();
    }
    ctx.globalAlpha*=alpha;
    ctx.shadowColor=ghost?b.color:'#fff4da99';
    ctx.shadowBlur=ghost?9:1.5;ctx.shadowOffsetY=0;
    ctx.rotate(rot);ctx.scale(p.sx,p.sy);
    const py=size*p.pivot;
    ctx.translate(0,py);ctx.rotate((p.rotation-rot)*.2);ctx.translate(0,-py);
    ctx.drawImage(sprite,-size/2,-size/2,size,size);
    ctx.restore();
  };
  if(arch==='dagger'){
    // Position ghosts in the actual traveled path, not ahead into enemy land.
    for(let i=4;i>0;i--){const old=b.trail[Math.max(0,b.trail.length-i-1)];if(old)draw(old.x,old.y,.07+i*.025,p.rotation,true);}
  }
  if(arch==='hammer'&&p.intensity>0&&b.kit.hitCount>=3){
    for(let i=2;i>=1;i--)draw(b.x-Math.cos(ang)*i*10,b.y-Math.sin(ang)*i*10,.11*p.intensity,p.rotation-i*.20,true);
  }
  if(p.intensity>.1){
    ctx.save();ctx.globalAlpha=p.intensity*.35;ctx.shadowColor=b.color;ctx.shadowBlur=13;
    ctx.translate(b.x,b.y);ctx.rotate(p.rotation);ctx.drawImage(sprite,-size*.52,-size*.52,size*1.04,size*1.04);ctx.restore();
  }
  if(stage>0){
    ctx.save();ctx.translate(b.x,b.y);ctx.rotate(p.rotation);
    ctx.shadowColor=b.color;ctx.shadowBlur=stage===4?25:5+stage*4;
    ctx.globalAlpha=.35+stage*.10+Math.sin(time*5)*.07;
    ctx.drawImage(sprite,-size*.53,-size*.53,size*1.06,size*1.06);
    if(stage>=3){ctx.shadowColor='#fff';ctx.shadowBlur=12;ctx.globalAlpha=.62;ctx.drawImage(sprite,-size*.51,-size*.51,size*1.02,size*1.02);}
    ctx.restore();
    if(stage===4){ctx.save();ctx.strokeStyle=b.color;ctx.globalAlpha=.34+.12*Math.sin(time*5);ctx.lineWidth=3;ctx.beginPath();ctx.arc(b.x,b.y,size*.48+7*Math.sin(time*3),0,Math.PI*2);ctx.stroke();ctx.restore();}
  }
  draw(b.x+Math.cos(ang)*p.kick,b.y+Math.sin(ang)*p.kick,b.alive?1:.4,p.rotation);
  if(arch==='clone'&&!b.isMini){
    ctx.save();ctx.translate(b.x,b.y);ctx.strokeStyle='#e6ffff';ctx.shadowColor='#06d6e8';ctx.shadowBlur=12;ctx.lineWidth=3;
    ctx.beginPath();ctx.arc(0,0,size*.37,0,Math.PI*2);ctx.stroke();
    ctx.beginPath();ctx.moveTo(-13,-size*.48);ctx.lineTo(-7,-size*.40);ctx.lineTo(0,-size*.51);ctx.lineTo(7,-size*.40);ctx.lineTo(13,-size*.48);ctx.stroke();ctx.restore();
  }
  // Specific accent strokes are short-lived and don't introduce permanent pucks.
  if(p.intensity<=0)return;
  ctx.save();ctx.translate(b.x,b.y);ctx.rotate(ang);
  ctx.globalAlpha=.7*p.intensity;ctx.strokeStyle=b.color;ctx.lineWidth=5;ctx.lineCap='round';
  if(arch==='sword'||arch==='vampire'){
    ctx.beginPath();ctx.arc(0,0,size*.49,-1.31,1.31);ctx.stroke();ctx.strokeStyle='#fff';ctx.lineWidth=2;ctx.stroke();
  }else if(arch==='dagger'){
    for(let i=0;i<3;i++){ctx.beginPath();ctx.moveTo(12+i*13,-27);ctx.lineTo(54+i*13,27);ctx.moveTo(12+i*13,27);ctx.lineTo(54+i*13,-27);ctx.stroke();}
  }else if(arch==='magnet'){
    for(let i=0;i<3;i++){ctx.beginPath();ctx.moveTo(0,12*i-12);for(let k=1;k<6;k++)ctx.lineTo(k*12,12*i-12+Math.sin(k*21+time*60)*12);ctx.stroke();}
  }else if(arch==='shield'){
    ctx.beginPath();for(let i=0;i<6;i++){const a=i*Math.PI/3;const x=Math.cos(a)*size*.30,y=Math.sin(a)*size*.30;if(i===0)ctx.moveTo(x,y);else ctx.lineTo(x,y);}ctx.closePath();ctx.stroke();
  }else if(arch==='bow'){
    ctx.strokeStyle='#ffe5a0';ctx.beginPath();ctx.moveTo(0,-size*.34);ctx.lineTo(-size*.18*p.intensity,0);ctx.lineTo(0,size*.34);ctx.stroke();
  }else if(arch==='laser'){
    ctx.beginPath();ctx.arc(size*.37,0,6+12*p.intensity,0,Math.PI*2);ctx.stroke();
  }
  ctx.restore();
}
