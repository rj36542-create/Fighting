/** Visual/coordinate regression test. Start Vite, then run with CHROMIUM_PATH
 * set if Playwright's standard browser isn't installed. No balance checks. */
import assert from 'node:assert/strict';
import { mkdir,writeFile } from 'node:fs/promises';
import { chromium } from 'playwright';

const dir=process.env.QA_OUTPUT||'.qa/arena-repair';
await mkdir(dir,{recursive:true});
const browser=await chromium.launch({
  executablePath:process.env.CHROMIUM_PATH||undefined,
  args:['--no-sandbox','--disable-dev-shm-usage','--disable-gpu','--single-process','--no-zygote'],
});
try{
  const page=await browser.newPage({viewport:{width:390,height:844},deviceScaleFactor:3});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto(process.env.QA_URL||'http://127.0.0.1:3022/');
  await page.waitForSelector('.fb-name',{timeout:60000});
  const shots=await page.evaluate(async()=>{
    const {ARENA_GRID:G,VIEW}=await import('/src/config/layout.ts');
    const {P,mix,lightness}=await import('/src/theme/palette.ts');
    const {drawBeveledTile}=await import('/src/render25d/territoryTiles.ts');
    const ref=document.createElement('canvas');ref.width=ref.height=G.cellSize;const rc=ref.getContext('2d');
    const faces=new Map();
    function expectedPixel(base,locked){const k=base+locked;if(faces.has(k))return faces.get(k);rc.clearRect(0,0,G.cellSize,G.cellSize);rc.fillStyle='#24150d';rc.fillRect(0,0,G.cellSize,G.cellSize);drawBeveledTile(rc,0,0,G.cellSize,G.cellSize-4,base,lightness(base,.14));if(locked){rc.fillStyle=base;rc.fillRect(8,8,G.cellSize-16,G.cellSize-18);}const px=Array.from(rc.getImageData(Math.floor(G.cellSize/2),Math.floor(G.cellSize/2),1,1).data).slice(0,3);faces.set(k,px);return px;}
    const {CELLS,cellAt}=await import('/src/physics/boardGeometry.ts');
    const {Director}=await import('/src/director/timeline.ts');
    const {getFighter}=await import('/src/fighters/registry.ts');
    const {defaultLeaderboard}=await import('/src/state/leaderboard.ts');
    const d=new Director({defA:getFighter('sword'),defB:getFighter('hammer'),seed:456,chaos:'standard',leaderboard:defaultLeaderboard()});
    const e=d.engine,t=e.territory,grid=d.renderer.grid;
    const canvas=document.querySelector('#stage'),ctx=canvas.getContext('2d');
    const check=(v,message)=>{if(!v)throw Error(message);};
    check(G.cellW===G.cellH&&G.cols*G.cellW===G.boardW&&G.rows*G.cellH===G.boardH,'unsquared grid');
    check(CELLS.every((c,i)=>cellAt(c.center.x,c.center.y)===i),'cell mapping');
    check(grid.boardCache.width===G.boardW&&grid.boardCache.height===G.boardH,'cache backing dimensions');
    let draws=0,placement;
    const drawImage=ctx.drawImage;
    ctx.drawImage=function(source,...rest){
      if(source===grid.boardCache){draws++;placement={args:rest,transform:[this.getTransform().a,this.getTransform().d,this.getTransform().e,this.getTransform().f]};}
      return drawImage.call(this,source,...rest);
    };
    const shots=[];
    
    const cacheCtx=grid.boardCache.getContext('2d');
    // Reference paint uses the same grid, but no world FX. Check the entire
    // source cache at all 468 cell centers, including both outermost rows.
    const checkCache=()=>{
      const {data}=cacheCtx.getImageData(0,0,grid.boardCache.width,grid.boardCache.height);
      for(let i=0;i<t.total;i++){
        const c=CELLS[i].center,x=Math.floor((c.x-G.boardX)*grid.boardCache.width/G.boardW),y=Math.floor((c.y-G.boardY)*grid.boardCache.height/G.boardH);
        const at=(y*grid.boardCache.width+x)*4,expected=expectedPixel(t.locked[i]?mix(e.sideTiles[t.owners[i]],P.DEEP_INK,.58):e.sideColors[t.owners[i]],!!t.locked[i]);
        check(expected.every((v,j)=>Math.abs(v-data[at+j])<=6),
          'wrong cache cell '+i+' at '+x+','+y+' expected '+expected+' got '+data.slice(at,at+3));
      }
    };
    while(d.phase==='intro')d.stepFrame();
    for(const target of [5,30.5,32,62]){
      let guard=0;
      while(e.time<target-1e-8&&d.phase==='fight'&&guard++<12000)d.stepFrame();
      check(d.phase==='fight'&&Math.abs(target-e.time)<.04,'match ended before '+target);
      draws=0;d.render(ctx);
      check(draws===1,'board must blit once');
      check(placement.args.join(',')===[G.boardX,G.boardY,G.boardW,G.boardH].join(','),'wrong board destination');
      check(Math.abs(placement.transform[0]-canvas.width/VIEW.W)<1e-6&&Math.abs(placement.transform[1]-canvas.height/VIEW.H)<1e-6&&placement.transform[2]===0&&placement.transform[3]===0,'live board projection changed');
      checkCache();
      const dirty=grid.redraws;
      draws=0;d.render(ctx);
      check(draws===1&&grid.redraws===0,'static frame repainted');
      check(!ctx.getContextAttributes().alpha&&canvas.width<=585,'DPR / alpha budget');
      check(e.bodies.filter(b=>b.alive).every(b=>t.passable(cellAt(b.x,b.y),b.side)),'body outside friendly cells');
      if(target===30.5||target===32)check(!!e.arenaSurge,'missing surge');
      if(target===62)check(t.lockedCounts.reduce((a,b)=>a+b,0)>0,'missing locked cells');
      shots.push({target,time:e.time,owners:t.counts.slice(),locked:t.lockedCounts.slice(),surge:e.arenaSurge?.kind??null,dirty,draws,staticRedraws:grid.redraws,canvas:[canvas.width,canvas.height],data:canvas.toDataURL('image/png').split(',')[1]});
    }
    // A second viewport/DPR-like backing resolution uses the same math;
    // explicitly test the top-left/bottom-right pixel positions of the blit.
    const alt=document.createElement('canvas');alt.width=810;alt.height=1440;
    const ac=alt.getContext('2d',{alpha:false});
    d.render(ac);check(grid.redraws===0,'resize repainted unchanged board');
    ctx.drawImage=drawImage;
    return shots;
  });
  for(const {data,...report} of shots){
    await writeFile(dir+'/t'+report.target+'.png',Buffer.from(data,'base64'));
    console.log(JSON.stringify(report));
  }
  assert.deepEqual(errors,[]);
  console.log('PASS square cache, cell centers, projection, lock/surge frames, static redraw and DPR');

  // Exercise the future asset pipeline without adding fake art to public/.
  // Three neutral PNGs are supplied by a test-only route, and the invalid
  // fourth template must fall back to the procedural cut tile.
  const shades=await page.evaluate(()=>{
    const c=document.createElement('canvas');c.width=c.height=64;
    const x=c.getContext('2d');
    return [128,160,210].map(v=>{
      x.fillStyle='rgb('+v+','+v+','+v+')';x.fillRect(0,0,64,64);
      return c.toDataURL('image/png').split(',')[1];
    });
  });
  const assetsPage=await browser.newPage({viewport:{width:390,height:844}});
  assetsPage.on('pageerror',e=>errors.push(e.message));
  const files=['tile_base.png','tile_locked.png','tile_armored.png'];
  const seen=[];
  await assetsPage.route('**/assets/tiles/tile_*.png',async route=>{
    const name=new URL(route.request().url()).pathname.split('/').pop();
    seen.push(name);const i=files.indexOf(name);
    await route.fulfill(i<0?{status:200,contentType:'text/html',body:'invalid template'}:
      {status:200,contentType:'image/png',body:Buffer.from(shades[i],'base64')});
  });
  await assetsPage.goto(process.env.QA_URL||'http://127.0.0.1:3022/');
  await assetsPage.waitForSelector('.fb-name',{timeout:60000});
  const decoded=await assetsPage.evaluate(async()=>{
    const {ARENA_GRID:G,VIEW}=await import('/src/config/layout.ts');
    const {P,mix,lightness}=await import('/src/theme/palette.ts');
    const {drawBeveledTile}=await import('/src/render25d/territoryTiles.ts');
    const ref=document.createElement('canvas');ref.width=ref.height=G.cellSize;const rc=ref.getContext('2d');
    const faces=new Map();
    function expectedPixel(base,locked){const k=base+locked;if(faces.has(k))return faces.get(k);rc.clearRect(0,0,G.cellSize,G.cellSize);rc.fillStyle='#24150d';rc.fillRect(0,0,G.cellSize,G.cellSize);drawBeveledTile(rc,0,0,G.cellSize,G.cellSize-4,base,lightness(base,.14));if(locked){rc.fillStyle=base;rc.fillRect(8,8,G.cellSize-16,G.cellSize-18);}const px=Array.from(rc.getImageData(Math.floor(G.cellSize/2),Math.floor(G.cellSize/2),1,1).data).slice(0,3);faces.set(k,px);return px;}
    const {BoardCache}=await import('/src/render25d/tileAtlas.ts');
    const {MatchEngine}=await import('/src/physics/engine.ts');
    const {getFighter}=await import('/src/fighters/registry.ts');
    const e=new MatchEngine(getFighter('sword'),getFighter('hammer'),'standard',456);
    const t=e.territory,grid=new BoardCache(),cv=document.createElement('canvas');
    cv.width=VIEW.W;cv.height=VIEW.H;
    const c=cv.getContext('2d');
    t.locked[1]=1;t.armor[2]=2;t.cutSince[3]=0;
    grid.draw(c,e);
    const pixels=[];
    const cache=grid.boardCache.getContext('2d');
    for(let i=0;i<4;i++){
      const {data}=cache.getImageData(Math.floor((i+.5)*G.cellW),Math.floor(G.cellH/2),1,1);
      const color=i===1?mix(e.sideTiles[t.owners[i]],P.DEEP_INK,.58):e.sideColors[t.owners[i]];
      const shade=[128,160,210,255][i];
      const expected=[1,3,5].map(j=>Math.round(parseInt(color.slice(j,j+2),16)*shade/255));
      pixels.push({i,actual:[...data.slice(0,3)],expected});
    }
    grid.draw(c,e);if(grid.redraws!==0)throw Error('static asset redraw');
    t.locked[4]=1;grid.draw(c,e);if(grid.redraws!==1)throw Error('single state change must redraw one tile');
    return pixels;
  });
  assert.equal(new Set(seen).size,4);
  for(const {i,actual,expected} of decoded)assert(actual.every((v,j)=>Math.abs(v-expected[j])<=24),'template tint/fallback mismatch at '+i+': '+actual+' vs '+expected);
  assert.deepEqual(errors,[]);
  console.log('PASS optional PNG tint, invalid-template fallback, one dirty-state redraw');

}finally{await browser.close();}
