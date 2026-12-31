import {chromium} from 'playwright';
import {mkdir,writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
const dir=process.env.QA_DIR||'.qa/strips';
await mkdir(dir,{recursive:true});
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--disable-dev-shm-usage','--disable-gpu','--single-process','--no-zygote','--autoplay-policy=no-user-gesture-required']});
try{
 const page=await browser.newPage({viewport:{width:390,height:844}});
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto(process.env.QA_URL||'http://127.0.0.1:3013/');
 await page.waitForSelector('.fb-name');
 for(const [a,b] of [['laser','boomerang'],['wildcard','shield'],['sword','hammer'],['clone','vampire']]){
 const result=await page.evaluate(async([a,b])=>{
  const {Director}=await import('/src/director/timeline.ts');
  const {getFighter}=await import('/src/fighters/registry.ts');
  const {defaultLeaderboard}=await import('/src/state/leaderboard.ts');
  const {precacheArtSprites}=await import('/src/render25d/spriteCache.ts');
  const {cellAt}=await import('/src/physics/boardGeometry.ts');
  await precacheArtSprites();await document.fonts.ready;
  const d=new Director({defA:getFighter(a),defB:getFighter(b),seed:123,chaos:'standard',leaderboard:defaultLeaderboard()});
  const e=d.engine,canvas=document.createElement('canvas');canvas.width=1080;canvas.height=1920;
  const ctx=canvas.getContext('2d'),sheet=document.createElement('canvas');sheet.width=1440;sheet.height=1280;
  const dest=sheet.getContext('2d'),rows=[-1,-1],times=[[],[]];let leaks=0,frames=0,reflections=0;
  while(d.phase!=='finished'&&frames++<40000){
    d.stepFrame();if(d.phase!=='fight')continue;
    if(d.banners.some(b=>b.kind!=='surge_start'))throw Error('unexpected banner');
    for(const f of e.bodies)if(f.alive&&!e.territory.passable(cellAt(f.x,f.y),f.side))leaks++;
    for(const side of [0,1]){
      const core=e.getPrimary(side),id=side?b:a;
      if(times[side].length===4)continue;
      const ray=e.chains.rays.find(r=>r.side===side&&r.vertices.length>1);
      if(ray)reflections=Math.max(reflections,ray.vertices.length-1);
      const ready=id==='laser'?!!ray:id==='boomerang'?e.chains.rays.some(r=>r.kind==='glaive'):id==='wildcard'?core.kit.wildRoll>=4&&core.actionDur>0&&core.actionT<.02:id==='clone'?e.bodies.some(f=>f.isMini):core.actionDur>0&&core.actionT<.02;
      if(rows[side]<0&&ready)rows[side]=e.frame;
      if(rows[side]<0||e.frame<rows[side]+times[side].length*(['laser','boomerang','clone','vampire'].includes(id)?6:2))continue;
      d.render(ctx);dest.drawImage(canvas,times[side].length*360,side*640,360,640);times[side].push(Number(e.time.toFixed(3)));
    }
    if(times.every(t=>t.length===4))break;
  }
  return {times,leaks,reflections,frames,data:sheet.toDataURL('image/jpeg',.94).split(',')[1]};
 },[a,b]);
 const {data,...report}=result;console.log(a,b,report);
 await writeFile(dir+'/'+a+'.jpg',Buffer.from(data,'base64'));
 if(a==="laser")assert(report.reflections>0);assert.equal(report.leaks,0);assert(report.times.every(t=>t.length===4));
 }
 const audio=await page.evaluate(async()=>{
   const {clarityBus,crispLayers,chainPitch}=await import('/src/audio/crispSynthEngine.ts');
   const ctx=new OfflineAudioContext(2,48000*4,48000),master=ctx.createGain();master.gain.value=.62;
   clarityBus(ctx,master).connect(ctx.destination);
   const noise=ctx.createBuffer(1,48000,48000);noise.getChannelData(0).forEach((_,i,a)=>a[i]=Math.sin(i*i*13));
   const types=['hammer_slam','sword_slash','laser_zap','arrow_shot','glaive_throw','bat_screech','magnet_pull','dagger_flurry'];
   for(let k=0;k<60;k++)for(const type of ['border_pop','tile_tick',types[k%8]])crispLayers(ctx,master,{type,gain:.8,pan:0,pitch:type==='tile_tick'?chainPitch(k%10):1,chainStep:k},k*.06,noise);
   for(let k=0;k<7;k++)crispLayers(ctx,master,{type:'ambient_pulse',gain:.12,pitch:1},k*.56,noise);
   const buffer=await ctx.startRendering();let peak=0;for(const x of buffer.getChannelData(0))peak=Math.max(peak,Math.abs(x));return peak;
 });console.log('synth peak',audio);assert(audio>0&&audio<1);assert.deepEqual(errors,[]);
}finally{await browser.close();}
