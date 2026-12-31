/** Render timer fixture states (not full matches or balance tests). */
import { chromium } from 'playwright';
import {mkdir,writeFile} from 'node:fs/promises';
const dir=process.env.QA_DIR||'exports/surge_keyframes';await mkdir(dir,{recursive:true});
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox','--disable-dev-shm-usage','--disable-gpu','--single-process','--no-zygote']});
try{
 const p=await browser.newPage({viewport:{width:432,height:768}});
 await p.goto(process.env.QA_URL||'http://127.0.0.1:3000/');
 await p.waitForSelector('.fb-name');await p.evaluate(()=>document.fonts.ready);
 await p.exposeFunction('writeSurgeFrame',async(name,b64)=>writeFile(dir+'/'+name+'.jpg',Buffer.from(b64,'base64')));
 const result=await p.evaluate(async()=>{
  const {Director}=await import('/src/director/timeline.ts');
  const {getFighter}=await import('/src/fighters/registry.ts');
  const {defaultLeaderboard}=await import('/src/state/leaderboard.ts');
  const {precacheArtSprites}=await import('/src/render25d/spriteCache.ts');await precacheArtSprites();
  const d=new Director({defA:getFighter('sword'),defB:getFighter('dagger'),chaos:'standard',seed:123,leaderboard:defaultLeaderboard()});
  const e=d.engine;d.phase='fight';d.exitT=1;
  const canvas=document.createElement('canvas');canvas.width=1080;canvas.height=1920;const ctx=canvas.getContext('2d');
  const save=async(name,time)=>{e.updateFx(Math.max(0,time-e.time));e.time=e.territory.time=time;d.timelineT=time+2.5;e.updateArenaSurge();d.render(ctx);await window.writeSurgeFrame(name,canvas.toDataURL('image/jpeg',.85).split(',')[1]);};
  for(const t of [35,70,105,140]){
   await save('warning_'+t,t-1.5);await save('active_'+t,t+.5);
   if(t===105){if(!e.frontlineOrb)throw Error('orb not on frontline');e.collectFrontlineOrb(0);await save('overdrive_'+t,t+1);}
   if(t===140){const e0=e.getPrimary(0),e1=e.getPrimary(1);e.arenaImpact(e0,e1.x-25,e1.y);e.flushPendingClaims();await save('shockwave_'+t,t+1);}
   await save('ended_'+t,t+5);
  }
  return {keyframes:14,errors:[]};
 });
 console.log(JSON.stringify(result));
}finally{await browser.close();}
