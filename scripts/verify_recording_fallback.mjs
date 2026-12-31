import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--disable-dev-shm-usage','--disable-gpu','--single-process','--no-zygote','--autoplay-policy=no-user-gesture-required']});
try{
 const page=await browser.newPage();
 await page.goto(process.env.QA_URL||'http://127.0.0.1:3013/');
 await page.waitForSelector('.fb-name');
 await page.exposeFunction('saveVideo',async(data,mime)=>writeFile('/tmp/arena-fallback.'+(mime==='video/mp4'?'mp4':'webm'),Buffer.from(data,'base64')));
 const result=await page.evaluate(async()=>{
  const {recordVideo}=await import('/src/app/videoExport.ts');
  const {getFighter}=await import('/src/fighters/registry.ts');
  const {defaultLeaderboard}=await import('/src/state/leaderboard.ts');
  const {precacheArtSprites}=await import('/src/render25d/spriteCache.ts');await precacheArtSprites();
  const Original=window.MediaRecorder,types=[],statuses=[];
  // Simulate a WebView that claims MP4 support but fails after start.
  class Faulty extends Original{
   constructor(stream,options){super(stream,options);types.push(options.mimeType);}
   start(ms){super.start(ms);if(types.length===1)setTimeout(()=>{if(this.state!=='inactive')this.stop();},150);}
  }
  window.MediaRecorder=Faulty;
  const blob=await recordVideo({defA:getFighter('laser'),defB:getFighter('vampire'),chaos:'standard',seed:123,leaderboard:defaultLeaderboard()},1871,s=>{if(s.startsWith('RETRY'))statuses.push(s);},()=>false);
  const data=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result).split(',')[1]);reader.onerror=reject;reader.readAsDataURL(blob);});
  await window.saveVideo(data,blob.type);
  return {types,statuses,bytes:blob.size,mime:blob.type};
 });
 console.log(JSON.stringify(result));assert(result.types.length>=2&&result.statuses.length>=1&&result.bytes>100000);
}finally{await browser.close();}
