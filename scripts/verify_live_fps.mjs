/** Real wall-clock FPS fixture. Run Vite separately; no CI or matchup-balance gate.
 * Desktop/headless GPU capabilities differ from Android, so report measured
 * delivered rAF renders separately from synchronous CPU frame costs. */
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
const base=process.env.QA_URL||'http://127.0.0.1:3022/';
const duration=Number(process.env.QA_DURATION_MS)||60000;
const args=['--no-sandbox','--disable-dev-shm-usage'];
if(process.env.QA_SOFTWARE==='1')args.push('--disable-gpu','--single-process','--no-zygote');
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,args});
try{
 const page=await browser.newPage({viewport:{width:390,height:844},deviceScaleFactor:3});
 await page.addInitScript(()=>{
   window.captureCalls=0;
   const original=HTMLCanvasElement.prototype.captureStream;
   if(original)HTMLCanvasElement.prototype.captureStream=function(...args){window.captureCalls++;return original.apply(this,args);};
 });
 await page.goto(base+'?mode=director&a=hammer&b=boomerang&seed=456');
 await page.waitForSelector('#stage-wrap:not(.hidden)',{timeout:60000});
 const result=await page.evaluate(async duration=>{
   const {FrameProfiler}=await import('/src/app/framePacer.ts');
   const old=FrameProfiler.prototype.record,samples=[];
   FrameProfiler.prototype.record=function(ts,simMs,boardMs,vfxMs,recorderMs,totalMs){
     old.call(this,ts,simMs,boardMs,vfxMs,recorderMs,totalMs);
     samples.push({ts,simMs,boardMs,vfxMs,recorderMs,totalMs});
   };
   await new Promise(resolve=>setTimeout(resolve,duration));
   FrameProfiler.prototype.record=old;
   const seconds=(samples.at(-1).ts-samples[0].ts)/1000;
   const mean=Object.fromEntries(['simMs','boardMs','vfxMs','recorderMs','totalMs'].map(k=>[k,samples.reduce((sum,v)=>sum+v[k],0)/samples.length]));
   return {seconds,rendered:samples.length,actualFps:(samples.length-1)/seconds,mean,
     p95:samples.map(s=>s.totalMs).sort((a,b)=>a-b)[Math.floor(samples.length*.95)],captureStreamCalls:window.captureCalls};
 },duration);
 assert.equal(result.captureStreamCalls,0);assert.equal(result.mean.recorderMs,0);
 console.log(JSON.stringify(result));
 await page.goto(base+'?perf=1');
 await page.getByRole('button',{name:'PLAY RANKED'}).click({timeout:60000});
 await page.waitForSelector('.rec-fab');
 assert.equal(await page.locator('.rec-fab').getAttribute('aria-pressed'),'false');
 assert.equal(await page.evaluate(()=>window.captureCalls),0);
 console.log('PASS normal ranked match: REC default OFF and no captureStream calls');
}finally{await browser.close();}
