/** Visual and timing regression, never a balance gate. Run with local Vite and Playwright. */
import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {chromium} from 'playwright';
const out=process.env.QA_OUTPUT||'.qa/master-release';
await mkdir(out,{recursive:true});
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox','--disable-dev-shm-usage','--disable-gpu','--single-process','--no-zygote']});
try{
 const page=await browser.newPage({viewport:{width:390,height:844},deviceScaleFactor:3});
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto(process.env.QA_URL||'http://127.0.0.1:3022/');
 await page.waitForSelector('.fb-name',{timeout:60000});await page.screenshot({path:out+'/home.png'});
 for(const [a,b] of [['hammer','boomerang'],['hammer','bow'],['sword','dagger'],['clone','vampire']]){
  const result=await page.evaluate(async ([a,b])=>{
   const {ARENA_GRID:G}=await import('/src/config/layout.ts');
   const {cellAt}=await import('/src/physics/boardGeometry.ts');
   const {Director}=await import('/src/director/timeline.ts');
   const {getFighter}=await import('/src/fighters/registry.ts');
   const {defaultLeaderboard}=await import('/src/state/leaderboard.ts');
   const {preloadVfx}=await import('/src/render25d/vfxSpritePlayer.ts');await preloadVfx();
   const d=new Director({defA:getFighter(a),defB:getFighter(b),seed:456,chaos:'standard',leaderboard:defaultLeaderboard()});
   const canvas=document.querySelector('#stage'),ctx=canvas.getContext('2d'),e=d.engine,t=e.territory,grid=d.renderer.grid;
   const shots=[],rows=[],timings=[];let blits=0,peak=0,leaks=0,nonFinite=0,frames=0,peakVfx=0;
   const original=ctx.drawImage;
   ctx.drawImage=function(source,...args){if(source===grid.boardCache){blits++;if(args.join(',')!==[G.boardX,G.boardY,G.boardW,G.boardH].join(','))throw Error('wrong board destination');}return original.call(this,source,...args);};
   const totalLock=()=>t.lockedCounts.reduce((x,y)=>x+y,0);
   function shot(label){
     blits=0;d.render(ctx);const first=blits,dirty=grid.redraws,frontlines=grid.frontlineRebuilds;
     blits=0;d.render(ctx);
     if(d.phase!=='outro'&&(first!==1||blits!==1||grid.redraws!==0||grid.frontlineRebuilds!==frontlines))throw Error('static board cache regression');
     if(canvas.width>585||ctx.getContextAttributes().alpha||G.cellSize!==G.cellW||G.cellW!==G.cellH)throw Error('DPR/alpha/square regression');
     rows.push({label,time:e.time,phase:d.phase,dirty,staticRedraws:grid.redraws,blits,surge:e.arenaSurge?.kind??null,locked:totalLock()});
     shots.push({label,data:canvas.toDataURL('image/png').split(',')[1]});
   }
   const target=[5,30.5,45,60.5,76];let next=0,gotIntro=false,gotKo=false,gotOutro=false;
   while(frames++<12000){
     const start=performance.now();d.stepFrame();const simMs=performance.now()-start;
     if(d.phase==='intro'&&!gotIntro&&d.introT>=1){shot('intro');gotIntro=true;}
     if(d.phase==='fight'){
       if(a==='hammer'&&b==='boomerang'&&e.time<60){
         blits=0;const rs=performance.now();d.render(ctx);
         const boardMs=d.renderer.boardMs,vfxMs=Math.max(0,performance.now()-rs-boardMs);
         if(blits!==1)throw Error('not one board blit');
         timings.push({simMs,boardMs,vfxMs,recorderMs:0,totalMs:performance.now()-start});
         peakVfx=Math.max(peakVfx,d.renderer.vfx.draws);
       }
       peak=Math.max(peak,e.liveProjectiles(0)+e.liveProjectiles(1));
       for(const body of e.bodies)if(body.alive){if(!Number.isFinite(body.x+body.y+body.baseSpeed))nonFinite++;if(!t.passable(cellAt(body.x,body.y),body.side))leaks++;}
       if(e.time<75-1e-6&&totalLock())throw Error('early lock');
       if(next<target.length&&e.time>=target[next]-1e-7){shot('t'+target[next]);next++;}
     }
     if(d.phase==='ko'&&!gotKo&&d.koT>=1.03){shot('knockout');gotKo=true;}
     if(d.phase==='outro'&&!gotOutro&&d.outroT>=5.2){shot('leaderboard');gotOutro=true;break;}
   }
   ctx.drawImage=original;
   const mean=timings.length?Object.fromEntries(Object.keys(timings[0]).map(k=>[k,timings.reduce((sum,v)=>sum+v[k],0)/timings.length])):null;
   const p95=timings.map(x=>x.totalMs).sort((x,y)=>x-y)[Math.floor(timings.length*.95)]??null;
   return {match:a+'-'+b,rows,shots,mean,p95,samples:timings.length,peak,peakVfx,leaks,nonFinite,finished:e.finished,reason:e.finishReason,duration:d.result?.summary?.durationSec??e.finalCountStarted??null};
  },[a,b]);
  for(const {label,data} of result.shots)await writeFile(out+'/'+result.match+'-'+label+'.png',Buffer.from(data,'base64'));
  delete result.shots;console.log(JSON.stringify(result));assert.equal(result.leaks,0);assert.equal(result.nonFinite,0);assert(result.finished);assert(result.peak<60);
 }
 assert.deepEqual(errors,[]);
}finally{await browser.close();}
