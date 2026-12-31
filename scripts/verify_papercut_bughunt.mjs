/** Bug-only live gameplay QA. No win-rate or balance comparisons, not a CI gate. */
import {chromium} from 'playwright';
import {mkdir,writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
const dir=process.env.QA_DIR||'exports/papercut_keyframes';
const reportPath=process.env.QA_REPORT||'exports/papercut_bughunt_qa.json';
await mkdir(dir,{recursive:true});
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox','--disable-dev-shm-usage','--disable-gpu','--single-process','--no-zygote']});
try{
const page=await browser.newPage({viewport:{width:432,height:768},deviceScaleFactor:1});
const errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')errors.push(m.text()+' '+m.location().url);});
await page.exposeFunction('saveQaFrame',async(name,b64)=>writeFile(dir+'/'+name+'.jpg',Buffer.from(b64,'base64')));
await page.goto(process.env.QA_URL||'http://127.0.0.1:3000/');
await page.waitForSelector('.fb-name',{timeout:30000});
await page.evaluate(async()=>{await document.fonts.ready;for(const f of ['400 96px "Lilita One"','700 48px "Space Grotesk"','800 32px "JetBrains Mono"'])if(!document.fonts.check(f))throw Error('local font missing: '+f);});
const fixtures=['see verify_knockback_fuses.ts'];
const matches=[
 ['sword','hammer','standard',123,'clone'],['sword','dagger','standard',123],
 ['shield','clone','standard',321],['laser','vampire','weapon_swap',123]
];
const report=[];
for(const match of matches){
 const result=await page.evaluate(async([a,b,chaos,seed,c])=>{
  const {Director}=await import('/src/director/timeline.ts');
  const {getFighter}=await import('/src/fighters/registry.ts');
  const {defaultLeaderboard}=await import('/src/state/leaderboard.ts');
  const {cellAt,CELLS,traceCells}=await import('/src/physics/boardGeometry.ts');
  const {precacheArtSprites}=await import('/src/render25d/spriteCache.ts');await precacheArtSprites();
  const d=new Director({defA:getFighter(a),defB:getFighter(b),defC:c?getFighter(c):undefined,chaos,seed,leaderboard:defaultLeaderboard()});
  const e=d.engine,canvas=document.createElement('canvas');canvas.width=1080;canvas.height=1920;const ctx=canvas.getContext('2d');
  const label=a+'_'+b+(c?'_'+c:'')+'_'+chaos;
  const errors=[],logs={},swapTimes=[],rendered=[],seen=new Set(),stuck=new Map(),spanHistory=new Map(),evolutions=new Set(),buffs=[],surges=[];
  let simulated=0,peakSparks=0,teleports=0,leaks=0,stalls=0,nonfinite=0,peakGlaives=0,peakMini=0,maxSpeed=0,maxDisplacement=0,cutCells=0,locked=0,returnCredits=0;
  const save=async(tag)=>{if(seen.has(tag))return;seen.add(tag);d.render(ctx);if(d.renderer.particleCount>60)throw Error('render particle cap');rendered.push(tag);await window.saveQaFrame(label+'_'+tag,canvas.toDataURL('image/jpeg',.78).split(',')[1]);};
  const drain=e.drainEvents.bind(e);
  e.drainEvents=()=>{const events=drain();for(const ev of events){
    logs[ev.type]=(logs[ev.type]??0)+1;
    if(ev.type==='evolution'){const id=ev.uid+':'+ev.value;if(evolutions.has(id))errors.push('duplicate evolution '+id);evolutions.add(id);}
    if(ev.type==='last_stand')buffs.push({side:ev.side,t:ev.t,remaining:e.desperationRemaining(ev.side)});
    if(ev.type==='surge_start'){surges.push(ev.t);if(Math.abs(ev.t/30-Math.round(ev.t/30))>1e-6)errors.push('wrong surge timing');}
    if(ev.type==='weapon_swap')swapTimes.push({t:Math.round(ev.t*1000)/1000,side:ev.side,weapon:ev.value});
    if(ev.type==='supply_cut')cutCells+=ev.damage??0;
    if(ev.type==='cell_lock')locked+=ev.damage??0;
  }return events;};
  const step=e.step.bind(e);
  e.step=()=>{
   const wasFinished=e.finished,prevTime=e.time,oldLocks=e.territory.locked.slice(),oldOwners=e.territory.owners.slice();
   const before=new Map(e.bodies.filter(f=>f.alive).map(f=>[f.uid,{x:f.x,y:f.y,speed:f.baseSpeed,surge:e.powerFactor(f.side),boost:f.arenaBoost}]));
   step();if(wasFinished||e.time===prevTime)return;simulated++;
   for(const f of e.bodies){
    const prev=before.get(f.uid);if(prev&&f.role==='primary'){
      const dist=Math.hypot(f.x-prev.x,f.y-prev.y);maxDisplacement=Math.max(maxDisplacement,dist);
      const bound=Math.max(1350,f.baseSpeed*1.35,prev.speed*1.35,e.movementSpeed(f),prev.speed*prev.surge*prev.boost)/60+.2;
      if(dist>bound){teleports++;if(errors.length<12)errors.push('teleport '+e.time+' '+dist+' > '+bound);}
      if(f.alive&&!e.finished&&e.finalCountStarted===null){const last=dist<.2?(stuck.get(f.uid)??0)+1:0;stuck.set(f.uid,last);if(last===120){stalls++;errors.push('stalled core '+f.uid+' at '+e.time);}
        const history=spanHistory.get(f.uid)??[];history.push([f.x,f.y]);spanHistory.set(f.uid,history);
        if(history.length>=180){
          const xs=history.map(p=>p[0]),ys=history.map(p=>p[1]);
          if(Math.hypot(Math.max(...xs)-Math.min(...xs),Math.max(...ys)-Math.min(...ys))<10){stalls++;errors.push('corner jitter '+f.uid+' at '+e.time);}
          history.length=0;
        }}
    }
    if(!f.alive){if(!e.finished&&f.role==='primary'&&e.territory.counts[f.side]>0)errors.push('false core elimination '+f.uid+' '+e.time);continue;}
    if(!e.territory.passable(cellAt(f.x,f.y),f.side)){leaks++;if(errors.length<12)errors.push('border/solid wall leak '+e.time+' '+f.uid);}
    if(![f.x,f.y,f.vx,f.vy,f.baseSpeed,f.surge,f.arenaBoost].every(Number.isFinite)||/NaN|Infinity/.test(e.liveStat(f))){nonfinite++;if(errors.length<12)errors.push('non-finite body '+f.uid);}
    maxSpeed=Math.max(maxSpeed,f.baseSpeed);if(e.desperationActive(f.side)&&e.powerFactor(f.side)!==2)errors.push('wrong comeback multiplier');
    if(f.role==='primary'&&f.kit.archetype==='boomerang'){
      returnCredits=Math.max(returnCredits,f.kit.boomCatches);peakGlaives=Math.max(peakGlaives,1+Math.floor(f.kit.boomCatches/3));
      if(f.kit.boomCatches>f.kit.hitCount)errors.push('recursive return credits');
    }
   }
   for(let i=0;i<oldLocks.length;i++)if(oldLocks[i]&&(!e.territory.locked[i]||oldOwners[i]!==e.territory.owners[i]))errors.push('permanent wall mutated');
   if(e.finished&&e.time<2&&e.territory.counts.some((c,i)=>i!==e.winnerSide&&c>0))errors.push('early occupied core eliminated');
   if(e.time<100-1e-7&&e.territory.locked.some(Boolean))errors.push('premature lock');
   if(e.territory.counts.reduce((n,c)=>n+c,0)!==384)errors.push('tile accounting');
   peakMini=Math.max(peakMini,e.bodies.filter(f=>f.alive&&f.isMini).length);
   if(!e.summons.every(s=>[s.x,s.y,s.mega,s.life].every(Number.isFinite)))errors.push('non-finite summon');
  };
  let frame=0;
  while(d.phase!=='finished'&&frame<18000){
   d.stepFrame();frame++;peakSparks=Math.max(peakSparks,d.renderer.juice.sparks.length+d.renderer.juice.fragments.length+e.fx.filter(f=>f.kind==='spark').length);if(peakSparks>60)throw Error('particle cap');
   if(d.phase==='intro'&&d.timelineT>1.55)await save('intro');
   if(d.phase==='fight'){
    if(e.time>2.5)await save('fight');
    const active=d.banners.find(b=>d.timelineT-b.startT>.32&&d.timelineT-b.startT<.7);if(active)await save('callout_'+active.kind+'_'+active.title.replace(/[^A-Za-z0-9]+/g,'_')+(active.kind==='evolution'?'_'+active.subtitle.split(' · ')[0]:''));
    if(logs.knockback)await save('knockback');
    if(e.territory.cutKind.some(k=>k===2))await save('cut_warning');
    if(e.surgeWarning)await save('surge_warning_'+e.surgeWarning.kind);
    if(e.arenaSurge)await save('surge_event_'+e.arenaSurge.kind);
    if(logs.supply_cut)await save('supply_cut');
    if(e.bodies.some(f=>f.alive&&f.isMini))await save('mini');
    if(e.bodies.some(f=>f.alive&&f.surge>.7))await save('desperation');
    if(d.banners.some(b=>b.kind!=='surge_start'))errors.push('forbidden combat banner');
    if(e.bodies.some(f=>f.alive&&f.tierPulse>.25))await save('evolution_aura');
    if(e.territory.locked.some(Boolean))await save('lock');
    if(swapTimes.length>=2)await save('swap10');
    if(swapTimes.length>=4)await save('swap20');
    if(frame%90===0){d.render(ctx);if(d.renderer.particleCount>60)throw Error('render particle cap');}
   }
   if(d.phase==='ko'&&d.koT>.4)await save('ko');
   if(d.phase==='outro'&&d.outroT>3.2)await save('standings');
   if(d.phase==='outro'&&d.outroT>5.2)await save('comment_card');
  }
  if(d.phase!=='finished')errors.push('incomplete director');
  if(d.result&&Object.values(d.result.leaderboardAfter.records).reduce((sum,r)=>sum+r.wins+r.losses,0)!==e.sideCount)errors.push('ranked match did not record all sides');
  if(e.time<2&&e.territory.counts.some((c,i)=>i!==e.winnerSide&&c>0))errors.push('premature elimination');
  return {match:label,seed,frames:frame,simulated,peakSparks,finished:d.phase==='finished',teleports,leaks,stalls,nonfinite,peakGlaives,returnCredits,peakMini,maxSpeed:Math.round(maxSpeed),maxDisplacement:Math.round(maxDisplacement*10)/10,cutCells,locked,swapTimes,buffs,surges,events:logs,keyframes:rendered,errors};
 },match);
 report.push(result);console.log(JSON.stringify(result));
 await writeFile(reportPath,JSON.stringify({fixtures,matches:report,browserErrors:errors},null,2)+'\n');
}
await page.getByRole('button',{name:/LEADERBOARD/}).first().click();await page.getByText('No ranked history yet.',{exact:false}).waitFor();assert.equal(await page.locator('.lb-row').count(),0);
assert.match(await page.locator('.lb-meta').innerText(),/SEASON 1/);
assert.doesNotMatch(await page.locator('.lb-meta').innerText(),/\bRP\b|1300/);
await page.screenshot({path:dir+'/empty_leaderboard.png'});
await page.goto(process.env.QA_URL||'http://127.0.0.1:3000/');
const home=await page.locator('.fighter-badge').allTextContents();
assert.match(home.join(' '),/Slices wide trenches/i);assert.ok(home.every(x=>!/(TITAN CRUSHER).*\1/i.test(x)));
await page.screenshot({path:dir+'/home.png'});
// Actual app UI, not only the detached director canvas: the pause button must
// fit the bottom safe gutter on tall and 9:16 phone viewports.
await page.getByRole('button',{name:/PLAY RANKED/}).first().click();
await page.locator('.pause-fab').waitFor({state:'visible',timeout:30000});
const pauseLayouts=[];
for(const [width,height] of [[432,768],[390,844],[360,640],[320,568]]){
 await page.setViewportSize({width,height});
 const layout=await page.evaluate(()=>{
  const stage=document.querySelector('#stage').getBoundingClientRect(),pause=document.querySelector('.pause-fab').getBoundingClientRect();
  const bottom=stage.top+1805*stage.height/1920,top=stage.top+208*stage.height/1920;
  return {width:innerWidth,height:innerHeight,pauseTop:pause.top,arenaBottom:bottom,headerToArena:top-(stage.top+207*stage.height/1920),gap:pause.top-bottom};
 });
 assert(layout.gap>=0,'pause overlaps arena '+JSON.stringify(layout));pauseLayouts.push(layout);
}
await page.setViewportSize({width:390,height:844});
await page.waitForTimeout(3000);
await page.screenshot({path:dir+'/live_phone.png'});

await writeFile(reportPath,JSON.stringify({fixtures,matches:report,browserErrors:errors,ui:{emptyStandings:true,season1:true,homeNoRepeatedSubtitle:true,localFonts:true,pauseLayouts}},null,2)+'\n');
for(const r of report.filter(r=>r.match.includes('weapon_swap'))){if(r.simulated>600)assert.ok(r.swapTimes.some(s=>s.t===10),'missing real 10s swap');if(r.simulated>1200)assert.ok(r.swapTimes.some(s=>s.t===20),'missing real 20s swap');}
assert.deepEqual(errors,[]);
assert.ok(report.every(r=>r.finished&&r.errors.length===0),JSON.stringify(report.filter(r=>r.errors.length)));
console.log('All bug-only checks complete.');
}finally{await browser.close();}
