/** Render all six surge variants and lock/final motion graphics as timer
 * fixtures (not match outcomes or balance gates). */
import {chromium} from 'playwright';
import {mkdir,writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
const dir=process.env.QA_DIR||'exports/surge_keyframes';await mkdir(dir,{recursive:true});
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox','--disable-dev-shm-usage','--disable-gpu','--single-process','--no-zygote']});
try{
 const p=await browser.newPage({viewport:{width:432,height:768}});
 await p.goto(process.env.QA_URL||'http://127.0.0.1:3000/');await p.waitForSelector('.fb-name');await p.evaluate(()=>document.fonts.ready);
 await p.exposeFunction('writeSurgeFrame',async(name,b64)=>writeFile(dir+'/'+name+'.jpg',Buffer.from(b64,'base64')));
 const result=await p.evaluate(async()=>{
  const {Director}=await import('/src/director/timeline.ts');
  const {SURGE_SEQUENCE}=await import('/src/physics/engine.ts');
  const {getFighter}=await import('/src/fighters/registry.ts');
  const {defaultLeaderboard}=await import('/src/state/leaderboard.ts');
  const {precacheArtSprites}=await import('/src/render25d/spriteCache.ts');await precacheArtSprites();
  const d=new Director({defA:getFighter('sword'),defB:getFighter('dagger'),chaos:'standard',seed:123,leaderboard:defaultLeaderboard()});
  const e=d.engine;d.phase='fight';d.exitT=1;
  const canvas=document.createElement('canvas');canvas.width=1080;canvas.height=1920;const ctx=canvas.getContext('2d');
  let count=0;
  const save=async(name,type,value)=>{d.banners=[];d.bannerForEvent({type,value,side:0});d.timelineT+=.38;d.render(ctx);if(d.renderer.particleCount>60)throw Error('Too many particles');count++;await window.writeSurgeFrame(name,canvas.toDataURL('image/jpeg',.85).split(',')[1]);};
  for(const kind of SURGE_SEQUENCE){
   e.time=28.5;e.surgeWarning={kind,start:30,end:35};e.arenaSurge=null;d.timelineT+=2;
   await save('warning_'+kind,'surge_warning',kind);
   e.time=30.4;e.surgeWarning=null;e.arenaSurge={kind,start:30,end:35};if(kind==='frontline_orb')e.spawnFrontlineOrb(35);
   await save('active_'+kind,'surge_start',kind);
   e.frontlineOrb=null;
  }
  e.arenaSurge=null;e.time=100;e.territory.enableLock(100);await save('lock_in','lock_start');
  e.time=145;e.finalCountStarted=145;e.countdown=3;await save('final_count','final_countdown','3');
  return {keyframes:count};
 });
 assert.equal(result.keyframes,14);console.log(JSON.stringify(result));
}finally{await browser.close();}
