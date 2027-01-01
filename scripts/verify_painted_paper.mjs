/** Deterministic browser visual/physics inspection; no win-rate checks. */
import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {chromium} from 'playwright';
const dir=process.env.QA_OUTPUT||'.qa/painted-paper';
await mkdir(dir,{recursive:true});
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox','--disable-dev-shm-usage','--disable-gpu','--single-process','--no-zygote']});
try{
 const page=await browser.newPage({viewport:{width:390,height:844},deviceScaleFactor:3});
 const errors=[];page.on('pageerror',err=>errors.push(err.message));
 await page.goto(process.env.QA_URL||'http://127.0.0.1:3022/');
 await page.waitForSelector('.fb-name',{timeout:60000});
 for(const [a,b] of [['sword','hammer'],['laser','boomerang'],['vampire','wildcard']]){
  const result=await page.evaluate(async ([a,b])=>{
   const {ARENA_GRID:G,VIEW}=await import('/src/config/layout.ts');
   const {cellAt,CELLS}=await import('/src/physics/boardGeometry.ts');
   const {Director}=await import('/src/director/timeline.ts');
   const {getFighter}=await import('/src/fighters/registry.ts');
   const {defaultLeaderboard}=await import('/src/state/leaderboard.ts');
   const {P,mix}=await import('/src/theme/palette.ts');
   const d=new Director({defA:getFighter(a),defB:getFighter(b),seed:456,chaos:'standard',leaderboard:defaultLeaderboard()});
   const canvas=document.querySelector('#stage'),ctx=canvas.getContext('2d'),e=d.engine,t=e.territory,grid=d.renderer.grid;
   const rows=[],shots=[];let blits=0,peak=0,leaks=0,nonFinite=0,frames=0;
   const original=ctx.drawImage;
   ctx.drawImage=function(source,...args){if(source===grid.boardCache){blits++;assertGrid(args);}return original.call(this,source,...args);};
   function assertGrid(args){if(args.join(',')!==[G.boardX,G.boardY,G.boardW,G.boardH].join(','))throw Error('wrong board destination');}
   function shot(label){
     blits=0;d.render(ctx);const first=blits,dirty=grid.redraws;
     blits=0;d.render(ctx);
     if(first!==1||blits!==1||grid.redraws!==0)throw Error('board cache regression');
     if(canvas.width>585||ctx.getContextAttributes().alpha)throw Error('DPR/alpha regression');
     if(G.cellSize!==G.cellW||G.cellW!==G.cellH)throw Error('non-square cells');
     const c=grid.boardCache.getContext('2d'),data=c.getImageData(0,0,G.boardW,G.boardH).data;
     for(let i=0;i<t.total;i++){
       const p=CELLS[i].center,at=(Math.floor(p.y-G.boardY)*G.boardW+Math.floor(p.x-G.boardX))*4;
       const wanted=t.locked[i]?mix(e.sideTiles[t.owners[i]],P.DEEP_INK,.58):e.sideColors[t.owners[i]];
       if(![1,3,5].every((j,k)=>Math.abs(parseInt(wanted.slice(j,j+2),16)-data[at+k])<=25))throw Error('cache cell mismatch '+i);
     }
     rows.push({label,time:e.time,phase:d.phase,dirty,staticRedraws:grid.redraws,blits,surge:e.arenaSurge?.kind??null,locked:t.lockedCounts.reduce((x,y)=>x+y,0)});
     shots.push({label,data:canvas.toDataURL('image/png').split(',')[1]});
   }
   const target=[10,30.5,58];let next=0,gotIntro=false,gotKo=false,gotOutro=false;
   while(frames++<7200){
     d.stepFrame();
     if(d.phase==='intro'&&!gotIntro&&d.introT>=1){shot('intro');gotIntro=true;}
     if(d.phase==='fight'){
       peak=Math.max(peak,e.liveProjectiles(0)+e.liveProjectiles(1));
       for(const body of e.bodies)if(body.alive){if(!Number.isFinite(body.x+body.y+body.baseSpeed))nonFinite++;if(!t.passable(cellAt(body.x,body.y),body.side))leaks++;}
       if(e.time<55-1e-6&&t.lockedCounts.some(n=>n>0))throw Error('early lock');
       if(next<target.length&&e.time>=target[next]-1e-7){shot('t'+target[next]);next++;}
     }
     if(d.phase==='ko'&&!gotKo&&d.koT>=1.45){shot('knockout');gotKo=true;}
     if(d.phase==='outro'&&!gotOutro&&d.outroT>=5.2){shot('leaderboard');gotOutro=true;break;}
   }
   ctx.drawImage=original;
   return {match:a+'-'+b,rows,shots,peak,leaks,nonFinite,finished:e.finished};
  },[a,b]);
  for(const {label,data} of result.shots)await writeFile(dir+'/'+result.match+'-'+label+'.png',Buffer.from(data,'base64'));
  delete result.shots;console.log(JSON.stringify(result));
  assert.equal(result.leaks,0);assert.equal(result.nonFinite,0);assert(result.finished);assert(result.peak<80);
 }
 assert.deepEqual(errors,[]);
 console.log('PASS deterministic visual strips, cache placement, DPR, physics and timing');
}finally{await browser.close();}
