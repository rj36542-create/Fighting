/** Deterministic browser visual/physics inspection; no win-rate checks. */
import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {chromium} from 'playwright';
const dir=process.env.QA_OUTPUT||'.qa/v1-restore';
await mkdir(dir,{recursive:true});
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox','--disable-dev-shm-usage','--disable-gpu','--single-process','--no-zygote']});
try{
 const page=await browser.newPage({viewport:{width:390,height:844},deviceScaleFactor:3});
 const errors=[];page.on('pageerror',err=>errors.push(err.message));
 await page.goto(process.env.QA_URL||'http://127.0.0.1:3022/');
 await page.waitForSelector('.fb-name',{timeout:60000});
 for(const [a,b] of [['hammer','bow'],['sword','dagger'],['hammer','boomerang']]){
  const result=await page.evaluate(async ([a,b])=>{
   const {ARENA_GRID:G,VIEW}=await import('/src/config/layout.ts');
   const {cellAt,CELLS}=await import('/src/physics/boardGeometry.ts');
   const {Director}=await import('/src/director/timeline.ts');
   const {getFighter}=await import('/src/fighters/registry.ts');
   const {defaultLeaderboard}=await import('/src/state/leaderboard.ts');
   const {P,mix,lightness}=await import('/src/theme/palette.ts');
    const {drawBeveledTile}=await import('/src/render25d/territoryTiles.ts');
    const ref=document.createElement('canvas');ref.width=ref.height=G.cellSize;const rc=ref.getContext('2d');
    const faces=new Map();
    function expectedPixel(base,locked){const k=base+locked;if(faces.has(k))return faces.get(k);rc.clearRect(0,0,G.cellSize,G.cellSize);rc.fillStyle='#24150d';rc.fillRect(0,0,G.cellSize,G.cellSize);drawBeveledTile(rc,0,0,G.cellSize,G.cellSize-4,base,lightness(base,.14));if(locked){rc.fillStyle=base;rc.fillRect(8,8,G.cellSize-16,G.cellSize-18);}const px=Array.from(rc.getImageData(Math.floor(G.cellSize/2),Math.floor(G.cellSize/2),1,1).data).slice(0,3);faces.set(k,px);return px;}
   const d=new Director({defA:getFighter(a),defB:getFighter(b),seed:456,chaos:'standard',leaderboard:defaultLeaderboard()});
   const canvas=document.querySelector('#stage'),ctx=canvas.getContext('2d'),e=d.engine,t=e.territory,grid=d.renderer.grid;
   const rows=[],shots=[];let blits=0,peak=0,leaks=0,nonFinite=0,frames=0;
   const original=ctx.drawImage;
   ctx.drawImage=function(source,...args){if(source===grid.boardCache){blits++;assertGrid(args);}return original.call(this,source,...args);};
   function assertGrid(args){if(args.join(',')!==[G.boardX,G.boardY,G.boardW,G.boardH].join(','))throw Error('wrong board destination');}
   function shot(label){
     blits=0;d.render(ctx);const first=blits,dirty=grid.redraws,frontlines=grid.frontlineRebuilds;
     const rebuilds=grid.frontlineRebuilds;blits=0;d.render(ctx);
     if(grid.frontlineRebuilds!==rebuilds)throw Error("static frontline rebuilt");
     if(first!==1||blits!==1||grid.redraws!==0||grid.frontlineRebuilds!==frontlines)throw Error('board cache regression');
     if(canvas.width>585||ctx.getContextAttributes().alpha)throw Error('DPR/alpha regression');
     if(G.cellSize!==G.cellW||G.cellW!==G.cellH)throw Error('non-square cells');
     const c=grid.boardCache.getContext('2d'),data=c.getImageData(0,0,grid.boardCache.width,grid.boardCache.height).data;
     for(let i=0;i<t.total;i++){
       const p=CELLS[i].center,at=(Math.floor((p.y-G.boardY)*grid.boardCache.height/G.boardH)*grid.boardCache.width+Math.floor((p.x-G.boardX)*grid.boardCache.width/G.boardW))*4;
       const base=t.locked[i]?mix(e.sideTiles[t.owners[i]],P.DEEP_INK,.58):e.sideColors[t.owners[i]];
       const wanted=expectedPixel(base,!!t.locked[i]);
       if(!wanted.every((v,k)=>Math.abs(v-data[at+k])<=6))throw Error('cache cell mismatch '+i+' '+wanted+' '+data.slice(at,at+3));
     }
     rows.push({label,time:e.time,phase:d.phase,dirty,staticRedraws:grid.redraws,blits,surge:e.arenaSurge?.kind??null,locked:t.lockedCounts.reduce((x,y)=>x+y,0)});
     shots.push({label,data:canvas.toDataURL('image/png').split(',')[1]});
   }
   const samples=[];const target=[2,10,30.5,58];let next=0,gotIntro=false,gotKo=false,gotOutro=false;
   while(frames++<7200){
     d.stepFrame();
     if(d.phase==='intro'&&!gotIntro&&d.introT>=1){shot('intro');gotIntro=true;}
     if(d.phase==='fight'){
       if(samples.length<180||e.time>=30&&e.time<32){const start=performance.now();d.render(ctx);samples.push(performance.now()-start);}
       peak=Math.max(peak,e.liveProjectiles(0)+e.liveProjectiles(1));
       for(const body of e.bodies)if(body.alive){if(!Number.isFinite(body.x+body.y+body.baseSpeed))nonFinite++;if(!t.passable(cellAt(body.x,body.y),body.side))leaks++;}
       if(e.time<55-1e-6&&t.lockedCounts.some(n=>n>0))throw Error('early lock');
       if(next<target.length&&e.time>=target[next]-1e-7){shot('t'+target[next]);next++;}
     }
     if(d.phase==='ko'&&!gotKo&&d.koT>=1.45){shot('knockout');gotKo=true;}
     if(d.phase==='outro'&&!gotOutro&&d.outroT>=5.2){shot('leaderboard');gotOutro=true;break;}
   }
   ctx.drawImage=original;
   samples.sort((a,b)=>a-b); const frameRenderP95=samples[Math.floor(samples.length*.95)];
   return {match:a+'-'+b,rows,shots,frameRenderP95,peak,leaks,nonFinite,finished:e.finished};
  },[a,b]);
  for(const {label,data} of result.shots)await writeFile(dir+'/'+result.match+'-'+label+'.png',Buffer.from(data,'base64'));
  delete result.shots;console.log(JSON.stringify(result));
  assert.equal(result.leaks,0);assert.equal(result.nonFinite,0);assert(result.finished);assert(result.peak<80);
 }
 assert.deepEqual(errors,[]);
 console.log('PASS deterministic visual strips, cache placement, DPR, physics and timing');
}finally{await browser.close();}
