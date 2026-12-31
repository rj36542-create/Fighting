/** Browser recording integration smoke test, not an Android-device or balance gate. */
import { chromium } from 'playwright';
import { writeFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox','--disable-dev-shm-usage','--disable-gpu','--single-process','--no-zygote','--autoplay-policy=no-user-gesture-required']});
try{
 const p=await browser.newPage();
 await p.goto(process.env.QA_URL||'http://127.0.0.1:3000/');
 await p.waitForSelector('.fb-name');
 await p.exposeFunction('writeRecordedVideo',async(data,mime)=>writeFile(process.env.VIDEO_QA_PATH||'/tmp/arena-recording.'+(mime==='video/mp4'?'mp4':'webm'),Buffer.from(data,'base64')));
 const result=await p.evaluate(async()=>{
  const {recordVideo}=await import('/src/app/videoExport.ts');
  const {getFighter}=await import('/src/fighters/registry.ts');
  const {defaultLeaderboard}=await import('/src/state/leaderboard.ts');
  const {precacheArtSprites}=await import('/src/render25d/spriteCache.ts');
  await precacheArtSprites();
  const started=performance.now();
  const blob=await recordVideo({defA:getFighter('boomerang'),defB:getFighter('magnet'),chaos:'standard',seed:123,leaderboard:defaultLeaderboard()},2006,()=>{},()=>false);
  const data=await new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(String(r.result).split(',')[1]);r.onerror=reject;r.readAsDataURL(blob);});
  await window.writeRecordedVideo(data,blob.type);
  return {bytes:blob.size,mime:blob.type,seconds:(performance.now()-started)/1000};
 });
 console.log(JSON.stringify(result));assert(result.bytes>100000);assert.match(result.mime,/^video\/(mp4|webm)$/);
}finally{await browser.close();}
