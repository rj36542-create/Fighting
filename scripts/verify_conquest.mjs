/** Focused browser regression checks; not a balance or win-rate gate.
 * Start npm run dev before running. CHROMIUM_PATH is optional. */
import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
const browser=await chromium.launch({headless:true, executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox']});
try{
  const page=await browser.newPage({viewport:{width:432,height:768},deviceScaleFactor:1});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto(process.env.QA_URL||'http://127.0.0.1:3000/');
  const result=await page.evaluate(async()=>{
    const {MatchEngine}=await import('/src/physics/engine.ts');
    const {getFighter}=await import('/src/fighters/registry.ts');
    const {WorldRenderer}=await import('/src/render25d/worldRenderer.ts');
    const {CELLS,traceCells,cellAt}=await import('/src/physics/boardGeometry.ts');
    const {precacheArtSprites}=await import('/src/render25d/spriteCache.ts');
    await precacheArtSprites();
    const canvas=document.createElement('canvas');canvas.width=1080;canvas.height=1920;
    const ctx=canvas.getContext('2d');
    const output=[];
    const make=(a,b,seed=123)=>new MatchEngine(getFighter(a),getFighter(b),'standard',seed,{collectEvents:true});
    const assert=(ok,msg)=>{if(!ok)throw new Error(msg)};
    for(let i=0;i<CELLS.length;i++){
      assert(cellAt(CELLS[i].center.x,CELLS[i].center.y)===i,'Voronoi center lookup mismatch');
      for(const edge of CELLS[i].edges)if(edge.neighbor>=0)assert(CELLS[edge.neighbor].neighbors.includes(i),'asymmetric Voronoi adjacency');
    }
    // A high-speed segment through several cells must visit all intervening polygons.
    const crossed=[];
    traceCells(CELLS[0].center.x,CELLS[0].center.y,CELLS[13].center.x,CELLS[13].center.y,i=>{crossed.push(i);return true});
    assert(crossed.length>=14,'sweep skipped intervening cells');
    for(const [a,b] of [['clone','wildcard'],['laser','boomerang']]){
      const e=make(a,b), renderer=new WorldRenderer('wood',123);
      let checked=0,bounces=0,beamFrames=0,locks=0,final=0;
      while(!e.finished&&checked<5500){
        e.step();checked++;
        for(const f of e.bodies)if(f.alive){
          assert(e.territory.ownerAtPoint(f.x,f.y)===f.side,'fighter leaked at '+e.time+' '+f.defId);
          assert([f.x,f.y,f.vx,f.vy].every(Number.isFinite),'non-finite body');
          assert(!/NaN|Infinity/.test(e.liveStat(f)),'non-finite power stat');
        }
        assert(e.territory.counts.reduce((s,n)=>s+n,0)===224,'cell total changed');
        const events=e.drainEvents();
        bounces+=events.filter(v=>v.type==='border_bounce').length;
        locks+=events.filter(v=>v.type==='lock_start').length;
        final+=events.filter(v=>v.type==='final_count').length;
        if(e.beams.length){
          beamFrames++;
          assert(!e.fx.some(f=>f.kind==='ring'&&(f.x<41||f.x>1039||f.y<335||f.y>1515)),'laser wall ring');
        }
        if(checked%30===0||e.beams.length){
          renderer.updateCamera(e,1/60);
          renderer.render(ctx,e,e.time);
        }
      }
      assert(e.finished,'match did not finish');
      assert(bounces>0,'no border bounces');
      if(a==='laser')assert(beamFrames>0,'no laser beam rendered');
      output.push({match:a+' vs '+b,frames:checked,bounces,beamFrames,locks,final,reason:e.finishReason,seconds:e.time,stats:e.bodies.filter(f=>f.role==='primary').map(f=>e.liveStat(f))});
    }
    // Explicit lock fixture: power cannot overwrite an immutable tile.
    const lock=make('clone','wildcard');
    lock.time=45-1/60;lock.step();
    assert(lock.territory.lockActive,'45-second activation missing');
    const events=lock.drainEvents();assert(events.some(x=>x.type==='lock_start'),'lock event missing');
    lock.territory.time=52;lock.territory.updateLocks(52.00001);
    const i=0,old=lock.territory.owners[i];
    assert(lock.territory.locked[i]===1,'seven-second lock missing');
    assert(lock.territory.tryClaim(i,1-old,{ignoreArmor:true})==='none','locked cell changed');
    // Forced final-count fixture, independent of early conquest/lock victories.
    const count=make('laser','boomerang');
    count.time=80-1/60;
    count.territory.enableLock(count.time);
    count.step();
    assert(count.countdown===3,'80-second countdown not started');
    const ticks=[];let reveal=false;
    for(const ev of count.drainEvents())if(ev.type==='final_countdown')ticks.push(ev.value);
    while(!count.finished){
      count.step();
      for(const ev of count.drainEvents()){
        if(ev.type==='final_countdown')ticks.push(ev.value);
        if(ev.type==='final_count')reveal=true;
      }
      assert(count.time<85,'countdown did not finish');
    }
    assert(ticks.join()==='3,2,1'&&reveal&&count.finishReason==='count','final count sequence failed');
    return {output,lock:'passed',finalCount:ticks.join(' → '),reveal};
  });
  assert.deepEqual(errors,[]);
  console.log(JSON.stringify(result,null,2));
  // Exercise actual app export route and capture a real canvas frame.
  await page.goto('http://127.0.0.1:3000/?mode=director&export=1&a=laser&b=boomerang&seed=123');
  await page.waitForFunction(()=>window.__arenaExport?.ready,undefined,{timeout:20000});
  const state=await page.evaluate(()=>window.__arenaExport.skipTo(7));
  assert.equal(state.phase,'fight');
  const png=await page.evaluate(()=>window.__arenaExport.capturePng());
  await writeFile(process.env.QA_SCREENSHOT||'/tmp/conquest-preview.png',Buffer.from(png,'base64'));
  assert.deepEqual(errors,[]);
  console.log('Actual director canvas rendered at', state.timelineT);
}finally{await browser.close()}
