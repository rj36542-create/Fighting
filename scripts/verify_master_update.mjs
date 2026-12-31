/** Focused regression + three visual test clips. Not a balance gate. */
import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox','--disable-dev-shm-usage']});
try{
 const page=await browser.newPage({viewport:{width:432,height:768},deviceScaleFactor:1});
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto(process.env.QA_URL||'http://127.0.0.1:3000/');
 await page.waitForSelector('.fb-name',{timeout:30000});
 const out=await page.evaluate(async()=>{
  const {MatchEngine}=await import('/src/physics/engine.ts');
  const {getFighter}=await import('/src/fighters/registry.ts');
  const {SIGNATURE_COLORS}=await import('/src/fighters/colors.ts');
  const {defaultLeaderboard,rankedEntries,applyMatchResult,saveLeaderboardToStorage,loadLeaderboardFromStorage,clearStoredLeaderboard}=await import('/src/state/leaderboard.ts');
  const {CELLS}=await import('/src/physics/boardGeometry.ts');
  const {weaponPose}=await import('/src/render25d/weaponAnimator.ts');
  const {WorldRenderer}=await import('/src/render25d/worldRenderer.ts');
  const {precacheArtSprites,getCachedSprite,spriteUrl}=await import('/src/render25d/spriteCache.ts');
  await precacheArtSprites();
  const check=(ok,msg)=>{if(!ok)throw new Error(msg)};
  const make=(a,b,seed=123,opts={})=>new MatchEngine(getFighter(a),getFighter(b),'standard',seed,{collectEvents:true,...opts});
  check(rankedEntries(defaultLeaderboard()).length===0,'seeded leaderboard rows');
  const played=applyMatchResult(defaultLeaderboard(),'sword','hammer').data;
  check(rankedEntries(played).length===2&&played.records.sword.wins===1&&played.records.hammer.losses===1,'leaderboard record');
  saveLeaderboardToStorage(played);check(loadLeaderboardFromStorage().records.sword.wins===1,'persistence');
  clearStoredLeaderboard();check(rankedEntries(loadLeaderboardFromStorage()).length===0,'reset');
  const all=Object.keys(SIGNATURE_COLORS);
  for(const id of all){
    check(getFighter(id).color.toUpperCase()===SIGNATURE_COLORS[id][0],'wrong palette: '+id);
    const img=getCachedSprite(spriteUrl('weapons',id));check(img&&img.width===256&&img.height===256,'missing PNG: '+id);
    check(img.getContext('2d').getImageData(0,0,1,1).data[3]===0,'opaque corner '+id);
  }
  for(const name of ['bat','arrow'])check(getCachedSprite(spriteUrl('projectiles',name)),'missing projectile '+name);
  let four=make('sword','vampire',123,{third:getFighter('clone'),fourth:getFighter('magnet')});
  check(four.sideCount===4&&four.territory.counts.join()==='56,56,56,56','four-way board');
  check(four.sideColors.join()==='#E63946,#9E0B2B,#06D6E8,#6366F1','four-way colors');
  check(make('sword','vampire').sideColors[1]==='#9E0B2B','forced slot color');
  check(make('sword','sword').sideColors[0]!==make('sword','sword').sideColors[1],'mirror variant');
  // Test power handlers independently, each on a fresh board. No simulated matchup rankings.
  const powers=[];
  for(const id of all){
    const e=make(id,'wildcard');const b=e.getPrimary(0),t=e.territory;
    const idx=t.cols*(t.rows/2)+Math.floor(t.cols/2),p=CELLS[idx].center;
    b.x=p.x;b.y=p.y-t.tileH;b.heading=Math.PI/2;b.weaponAngle=b.heading;
    b.kit.hitCount=id==='shield'?3:id==='hammer'||id==='laser'||id==='vampire'||id==='magnet'?2:id==='clone'||id==='sword'?1:id==='wildcard'?4:0;
    if(id==='bow')b.kit.bounces=2;
    const before=t.counts[0];
    e.onBorderHit(b,idx%t.cols,Math.floor(idx/t.cols),Math.PI/2);
    const gain=t.counts[0]-before,stat=e.liveStat(b),summons=e.summons.length;
    check(!/NaN|Infinity/.test(stat),id+' invalid HUD');
    if(id==='sword')check(gain>=3,'sword trench too short: '+gain);
    if(id==='hammer')check(gain>=4,'hammer crater too small: '+gain);
    if(id==='shield')check(gain>=4&&t.armor[idx]===2,'shield wave/armor');
    if(id==='clone'){
       check(b.kit.cloneCount===2,'core growth failed');
       const mini=e.bodies.find(x=>x.role==='clone');
       e.onBorderHit(mini,(idx+2)%t.cols,Math.floor(idx/t.cols),Math.PI/2);
       check(b.kit.cloneCount===2&&b.kit.hitCount===2,'mini-clone bred');
       e.splitColony(b,250);
       check(b.kit.cloneCount===252&&e.bodies.filter(x=>x.role==='clone').length<=40,'merged clone power lost');
    }
    if(id==='laser')check(e.beams.length===2&&gain>=3,'laser ray failed');
    if(id==='vampire'||id==='bow'||id==='boomerang')check(summons>0,id+' no summoned projectile');
    if(id==='poison')check(t.infected.some(v=>v>0),'poison never infects');
    if(id==='dagger'||id==='magnet'||id==='wildcard')check(gain>0,id+' no territory claims');
    if(id==='shield'){
      check(t.tryClaim(idx,1)==='armor'&&t.owners[idx]===0,'armor first hit failed');
      check(t.tryClaim(idx,1)==='flip'&&t.owners[idx]===1,'armor second hit failed');
    }
    const pose=weaponPose(b,1);check([pose.rotation,pose.sx,pose.sy].every(Number.isFinite),'invalid pose '+id);
    if(['vampire','bow','boomerang'].includes(id)){
      for(let j=0;j<125;j++)e.updateSummons(1/60);
      check(t.counts[0]>before,id+' projectile never claims a cell');
      if(id==='boomerang')check(b.kit.boomCatches>0,'glaive did not return');
    }
    if(id==='poison'){e.contagionTick(b,b.kit.poisonLevel,t);check(t.counts[0]>before+gain,'poison never spread');}
    powers.push({id,gain,summons,stat});
  }
  // Magnet directly hijacks an enemy summon during its active pulse.
  const magnet=make('magnet','bow'),m=magnet.getPrimary(0),bow=magnet.getPrimary(1);
  magnet.fireVolley(bow);const proj=magnet.summons[0];proj.x=m.x;proj.y=m.y;
  m.kit.magnetRadius=1000;m.kit.magnetTimer=.5;magnet.updateSummons(1/60);
  check(proj.side===0&&proj.hijacked&&m.kit.hijacks>0,'magnet cannot hijack arrow');
  const lock=make('sword','hammer');lock.time=45-1/60;lock.step();
  check(lock.territory.lockActive,'45s lock activation missing');
  lock.territory.updateLocks(51.999);check(!lock.territory.locked.some(Boolean),'premature lock');
  lock.territory.updateLocks(52.001);check(lock.territory.locked.some(Boolean),'7s lock missing');
  const final=make('laser','boomerang');final.time=80-1/60;final.territory.enableLock(final.time);final.step();
  check(final.countdown===3,'80s countdown missing');
  const ticks=[];let reveal=false;
  while(!final.finished){
    for(const ev of final.drainEvents()){if(ev.type==='final_countdown')ticks.push(ev.value);if(ev.type==='final_count')reveal=true;}
    final.step();check(final.time<85,'final count never finishes');
  }
  check(ticks.join()==='3,2,1'&&reveal&&final.finishReason==='count','final score sequence');
  const canvas=document.createElement('canvas');canvas.width=1080;canvas.height=1920;const ctx=canvas.getContext('2d');
  const checks=[];
  for(const [a,b] of [['sword','hammer'],['clone','vampire'],['vampire','shield'],['laser','boomerang']]){
    const e=make(a,b),r=new WorldRenderer('wood',123);
    let frames=0,hits=0,maxSpeed=0;
    while(!e.finished&&frames<5500){
      e.step();frames++;
      for(const f of e.bodies)if(f.alive){
        check(e.territory.ownerAtPoint(f.x,f.y)===f.side,'border leak '+a+'/'+b+' '+e.time);
        check([f.x,f.y,f.vx,f.vy,f.baseSpeed].every(Number.isFinite),'non-finite physics');
        check(!/NaN|Infinity/.test(e.liveStat(f)),'bad stats');
        maxSpeed=Math.max(maxSpeed,f.baseSpeed);
      }
      check(e.territory.counts.reduce((sum,x)=>sum+x,0)===224,'tile accounting');
      hits+=e.drainEvents().filter(x=>x.type==='border_bounce'||x.type==='wall_bounce').length;
      if(frames%60===0){r.updateCamera(e,1/60);r.render(ctx,e,e.time);}
    }
    check(e.finished&&hits>0,'match did not run/finish '+a+'/'+b);
    check(maxSpeed>Math.max(getFighter(a).baseSpeed,getFighter(b).baseSpeed),'speed did not ramp');
    checks.push({match:a+' vs '+b,frames,hits,maxSpeed,finish:e.finishReason,seconds:e.time});
  }
  for(let i=0;i<5500&&!four.finished;i++){four.step();for(const b of four.bodies)if(b.alive)check(four.territory.ownerAtPoint(b.x,b.y)===b.side,'4 way border leak');}
  check(four.finished,'4-way match failed to finish');
  return {powers,checks,lock:true,final:ticks,standings:true,palette:true,fourWay:true};
 });
 // Verify the actual menu empty state and 4-fighter selector.
 await page.getByRole('button',{name:/LEADERBOARD/}).first().click();
 await page.getByText('No ranked history yet.',{exact:false}).waitFor();
 assert.equal(await page.locator('.lb-row').count(),0);
 await page.goto(process.env.QA_URL||'http://127.0.0.1:3000/');
 await page.getByRole('button',{name:/SANDBOX/}).first().click();
 await page.getByRole('button',{name:'4 FIGHTERS'}).click();
 assert.equal(await page.locator('.mu-side').count(),4);
 await page.screenshot({path:'exports/qa_four_way_selector.png'});
 console.log(JSON.stringify(out,null,2));
 await mkdir('exports',{recursive:true});
 await writeFile('exports/master_update_qa.json',JSON.stringify({...out,browserErrors:errors},null,2)+'\n');
 // Real 1080x1920 canvas footage, each encoded at 60 frames/s. Start at the first active bounce.
 for(const [a,b] of [['sword','hammer'],['clone','vampire'],['vampire','shield']]){
    const url=`http://127.0.0.1:3000/?mode=director&export=1&a=${a}&b=${b}&seed=123`;
    await page.goto(url);await page.waitForFunction(()=>window.__arenaExport?.ready,undefined,{timeout:30000});
    await page.evaluate(()=>window.__arenaExport.skipTo(6.5));
    let shot=await page.evaluate(()=>window.__arenaExport.capturePng());
    await writeFile(`exports/qa_${a}_vs_${b}.png`,Buffer.from(shot,'base64'));
    if(process.env.QA_CLIPS==='1'){
      const path=`exports/qa_${a}_vs_${b}.mp4`;
      const ff=spawn('ffmpeg',['-hide_banner','-loglevel','error','-y','-f','image2pipe','-framerate','60','-vcodec','mjpeg','-i','-','-c:v','libx264','-preset','ultrafast','-crf','19','-pix_fmt','yuv420p',path],{stdio:['pipe','ignore','inherit']});
      for(let k=0;k<180;k+=6){
        const frames=await page.evaluate(()=>{
          let frames=[];for(let i=0;i<6;i++){frames.push(window.__arenaExport.stepAndCapture('jpeg').png);}return frames;
        });
        for(const jpg of frames)if(!ff.stdin.write(Buffer.from(jpg,'base64')))await once(ff.stdin,'drain');
      }
      ff.stdin.end();const [code]=await once(ff,'close');assert.equal(code,0);
      console.log('Rendered',path);
    }
 }
 assert.deepEqual(errors,[]);
}finally{await browser.close();}
