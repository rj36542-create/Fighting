/** Bug-only live gameplay QA. No win-rate or balance comparisons, not a CI gate. */
import {chromium} from 'playwright';
import {mkdir,writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
const dir=process.env.QA_DIR||'exports/bughunt_keyframes';
const reportPath=process.env.QA_REPORT||'exports/gameplay_bughunt_qa.json';
await mkdir(dir,{recursive:true});
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox','--disable-dev-shm-usage']});
try{
const page=await browser.newPage({viewport:{width:432,height:768},deviceScaleFactor:1});
const errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')errors.push(m.text()+' '+m.location().url);});
await page.exposeFunction('saveQaFrame',async(name,b64)=>writeFile(dir+'/'+name+'.jpg',Buffer.from(b64,'base64')));
await page.goto(process.env.QA_URL||'http://127.0.0.1:3000/');
await page.waitForSelector('.fb-name',{timeout:30000});
await page.evaluate(async()=>{await document.fonts.ready;for(const f of ['400 96px "Lilita One"','700 48px "Space Grotesk"','800 32px "JetBrains Mono"'])if(!document.fonts.check(f))throw Error('local font missing: '+f);});
const fixtures=await page.evaluate(async()=>{
  const {MatchEngine}=await import('/src/physics/engine.ts');
  const {getFighter}=await import('/src/fighters/registry.ts');
  const {CELLS,cellAt}=await import('/src/physics/boardGeometry.ts');
  const {TerritoryGrid}=await import('/src/physics/territory.ts');
  const {defaultLeaderboard,applyMatchResult,normalizeLeaderboard,rankedEntries}=await import('/src/state/leaderboard.ts');
  const check=(c,m)=>{if(!c)throw Error(m)};
  const make=(a,b,chaos='standard')=>new MatchEngine(getFighter(a),getFighter(b),chaos,123,{collectEvents:true});
  const setBoard=(e,sideAt)=>{
    const t=e.territory;t.counts=[0,0];t.locked.fill(0);t.armor.fill(0);
    for(let i=0;i<t.total;i++){t.owners[i]=sideAt(i);t.counts[t.owners[i]]++;}
  };
  const place=(b,i)=>{Object.assign(b,CELLS[i].center);b.prevX=b.x;b.prevY=b.y;};
  // Last walkable cell surrounded by opponents, with an unrelated island.
  const death=make('sword','hammer'),dt=death.territory,p=death.getPrimary(0),last=cellAt(p.x,p.y);
  setBoard(death,i=>i===last||i===dt.total-1?0:1);
  const px=p.x,py=p.y;
  check(dt.tryClaim(last,1)==='flip','last occupied cell did not fall');
  check(!p.alive&&p.x===px&&p.y===py&&death.checkCoreEnd()&&death.finished,'elimination teleported or failed');
  // Occupied tile of live connected pocket defers until an actual local exit.
  const contest=make('sword','hammer'),ct=contest.territory,core=contest.getPrimary(0),occupied=cellAt(core.x,core.y);
  check(ct.tryClaim(occupied,1)==='none'&&ct.owners[occupied]===0,'occupied tile should await local exit');
  const neighbor=CELLS[occupied].neighbors.find(i=>ct.passable(i,0));place(core,neighbor);contest.flushPendingClaims();
  check(ct.owners[occupied]===1&&core.alive,'pending capture not finalized on exit');
  // Cut island from main by severing a strip, preserving the core.
  const cut=make('sword','hammer'),t=cut.territory;
  setBoard(cut,i=>Math.floor(i/t.cols)===1||Math.floor(i/t.cols)>=4?1:0);
  place(cut.getPrimary(0),2*t.cols+5);place(cut.getPrimary(1),10*t.cols+5);
  const orphan=5;
  t.time=cut.time=0;cut.updateSupplyCuts();
  check(t.cutSince[orphan]===0,'cut not marked');
  cut.time=t.time=1.49;cut.updateSupplyCuts();check(t.owners[orphan]===0,'cut collapsed early');
  for(let i=0;i<30;i++){cut.time=t.time=1.5+i/60;cut.updateSupplyCuts();}
  check(t.owners[orphan]===1,'island failed to collapse after 1.5s');
  // Reconnect before expiry: timer clears.
  const reconnect=make('sword','hammer'),rt=reconnect.territory;
  setBoard(reconnect,i=>Math.floor(i/rt.cols)===1||Math.floor(i/rt.cols)>=4?1:0);
  place(reconnect.getPrimary(0),2*rt.cols+5);place(reconnect.getPrimary(1),10*rt.cols+5);
  reconnect.updateSupplyCuts();rt.tryClaim(rt.cols+5,0);reconnect.time=1;reconnect.updateSupplyCuts();
  check(rt.cutSince[orphan]===-1,'reconnected island timer remains');
  // Two lock waves: first wave must be outer-edge cells only, and living
  // occupied cells must stay passable. Every later lock has a locked neighbor.
  const lock=make('sword','shield'),lt=lock.territory;
  lt.enableLock(45);check(lt.updateLocks(51.99,idx=>lock.canLock(idx))===0,'early lock');
  check(lt.updateLocks(52,idx=>lock.canLock(idx))>0,'no initial wall');
  check(CELLS.every((c,i)=>!lt.locked[i]||c.edges.some(e=>e.neighbor<0)),'middle lock');
  const old=lt.locked.slice();lt.updateLocks(52.25,i=>lock.canLock(i));
  check(CELLS.every((c,i)=>!lt.locked[i]||old[i]||c.edges.some(e=>e.neighbor<0||old[e.neighbor]&&lt.owners[e.neighbor]===lt.owners[i])),'lock layer violation');
  for(const b of lock.bodies)check(lt.passable(cellAt(b.x,b.y),b.side),'locked under core');
  const imm=lt.locked.findIndex(Boolean);check(lt.tryClaim(imm,1-lt.owners[imm],{ignoreArmor:true})==='none','locked wall flipped');
  // Lock should veto severing the sole enemy-facing exit.
  const trap=make('clone','shield'),tt=trap.territory,tc=trap.getPrimary(0),base=cellAt(tc.x,tc.y),adj=CELLS[base].neighbors[0];
  setBoard(trap,i=>i===base||i===adj?0:1);
  check(!trap.canLock(base)&&!trap.canLock(adj),'core trapped by lock');
  // Real movement against a friendly locked adjacent tile.
  const wall=make('sword','hammer'),wt=wall.territory,wb=wall.getPrimary(0);
  const wi=cellAt(wb.x,wb.y),wn=CELLS[wi].neighbors.find(i=>wt.owners[i]===0);
  wt.locked[wn]=1;wb.heading=Math.atan2(CELLS[wn].center.y-wb.y,CELLS[wn].center.x-wb.x);wb.snapBoost=1;wb.baseSpeed=2000;
  for(let i=0;i<10;i++){wall.updateBody(wb,1/60);check(wt.passable(cellAt(wb.x,wb.y),0),'tunneled through locked wall');}
  // Clone size, three border contacts, AoE and bats.
  const clone=make('clone','hammer'),cc=clone.getPrimary(0);
  clone.splitColony(cc,2);const minis=clone.bodies.filter(b=>b.isMini);
  check(minis.every(b=>Math.abs(b.radius/cc.radius-.45)<.0001),'wrong mini size');
  for(let i=0;i<3;i++)clone.onBorderHit(minis[0],7,8,Math.PI/2);
  check(!minis[0].alive&&minis[1].alive,'mini durability');
  const enemy=clone.getPrimary(1);clone.dispatchAttack(enemy,minis[1].x,minis[1].y,0,0,0);
  check(!minis[1].alive,'hammer did not shatter clone');
  const bats=make('vampire','laser'),v=bats.getPrimary(0),laser=bats.getPrimary(1);bats.spawnBat(v);const bat=bats.summons[0];
  bats.fireBeamVolley(laser,bat.x-30,bat.y,0,1);check(bat.life===0,'laser did not destroy bat');bats.updateSummons(1/60);check(!bats.summons.includes(bat),'destroyed bat still active');check(bats.crossesBeam(0,bat.x+20,bat.y-35,bat.x+20,bat.y+35),'swept bat crossing missed beam');
  // Merged 200-glaive volley awards at most one main-fighter credit.
  const boom=make('boomerang','shield'),bb=boom.getPrimary(0);
  boom.throwGlaive(bb,bb.x,bb.y+200,200);
  check(boom.summons.reduce((n,s)=>n+s.mega,0)===200,'merged power lost');
  for(let i=0;i<100;i++)boom.updateSummons(1/60);
  check(bb.kit.boomCatches===1,'projectile recursive growth: '+bb.kit.boomCatches);
  const dagger=make('dagger','shield'),dg=dagger.getPrimary(0);dg.kit.hitCount=1;check(dagger.liveStat(dg)==='FLURRY ×1','dagger early scale');dg.kit.hitCount=2;check(dagger.liveStat(dg)==='FLURRY ×2','dagger delayed scale');
  const swap=make('clone','shield','weapon_swap');swap.time=10-1/60;swap.step();
  check(swap.liveArchetype(0)==='shield'&&swap.liveArchetype(1)==='clone','10s kit swap');
  swap.time=20-1/60;swap.step();check(swap.liveArchetype(0)==='clone'&&swap.liveArchetype(1)==='shield','20s kit swap');
  // Surge thresholds, hysteresis, no base speed boost while controlling 65%.
  const surge=make('sword','hammer'),sg=surge.getPrimary(0),st=surge.territory;
  setBoard(surge,i=>i<50?0:1);place(sg,14);place(surge.getPrimary(1),200);sg.heading=0;
  for(let i=0;i<24;i++)surge.updateBody(sg,1/60);
  check(sg.surge>.99&&sg.surgeActive,'last stand did not reach +35%');
  setBoard(surge,i=>i<65?0:1);surge.updateBody(sg,1/60);check(sg.surgeActive,'surge lacked hysteresis');
  setBoard(surge,i=>i<150?0:1);const speed=sg.baseSpeed;
  for(let i=0;i<24;i++)surge.updateBody(sg,1/60);
  check(sg.surge<.01&&sg.baseSpeed===speed,'surge did not fade or leading speed increased');
  // Wins-only ranking with existing legacy data and fixed badge.
  let lb=defaultLeaderboard();check(rankedEntries(lb).length===0,'seeded standings');
  lb=applyMatchResult(lb,'sword','hammer').data;lb=applyMatchResult(lb,'sword','clone').data;lb=applyMatchResult(lb,'hammer','clone').data;
  const normalized=normalizeLeaderboard({...lb,season:8,ratings:{hammer:99999}});
  check(normalized.season===1&&!('ratings' in normalized)&&rankedEntries(normalized)[0].id==='sword','legacy rating or season rank leak');
  return ['in-place pocket shatter','pending local capture','supply cut delay and reconnect','edge lock layers','no lock entrapment','solid wall sweep','mini size, durability and AoE','destructible bat','volley return credit','Dagger hit scaling','10s / 20s swap','Last Stand and 65% freeze','wins-only migration'];
});
console.log('Focused fixtures:',fixtures.join('; '));

const matches=[
 ['sword','dagger','standard',123],['clone','shield','standard',123],['hammer','bow','standard',123],
 ['boomerang','vampire','standard',123],['laser','magnet','standard',123],['poison','wildcard','standard',123],
 ['boomerang','shield','weapon_swap',123]
];
if(process.env.QA_MATCHES)matches.splice(0,matches.length,...JSON.parse(process.env.QA_MATCHES));
const report=[];
for(const match of matches){
 const result=await page.evaluate(async([a,b,chaos,seed])=>{
  const {Director}=await import('/src/director/timeline.ts');
  const {getFighter}=await import('/src/fighters/registry.ts');
  const {defaultLeaderboard}=await import('/src/state/leaderboard.ts');
  const {cellAt,CELLS,traceCells}=await import('/src/physics/boardGeometry.ts');
  const {precacheArtSprites}=await import('/src/render25d/spriteCache.ts');await precacheArtSprites();
  const d=new Director({defA:getFighter(a),defB:getFighter(b),chaos,seed,leaderboard:defaultLeaderboard()});
  const e=d.engine,canvas=document.createElement('canvas');canvas.width=1080;canvas.height=1920;const ctx=canvas.getContext('2d');
  const label=a+'_'+b+'_'+chaos;
  const errors=[],logs={},swapTimes=[],rendered=[],seen=new Set(),stuck=new Map(),spanHistory=new Map();
  let simulated=0,teleports=0,leaks=0,stalls=0,nonfinite=0,peakGlaives=0,peakMini=0,maxSpeed=0,maxDisplacement=0,cutCells=0,locked=0,returnCredits=0;
  const save=async(tag)=>{if(seen.has(tag))return;seen.add(tag);d.render(ctx);rendered.push(tag);await window.saveQaFrame(label+'_'+tag,canvas.toDataURL('image/jpeg',.78).split(',')[1]);};
  const drain=e.drainEvents.bind(e);
  e.drainEvents=()=>{const events=drain();for(const ev of events){
    logs[ev.type]=(logs[ev.type]??0)+1;
    if(ev.type==='weapon_swap')swapTimes.push({t:Math.round(ev.t*1000)/1000,side:ev.side,weapon:ev.value});
    if(ev.type==='supply_cut')cutCells+=ev.damage??0;
    if(ev.type==='cell_lock')locked+=ev.damage??0;
  }return events;};
  const step=e.step.bind(e);
  e.step=()=>{
   const wasFinished=e.finished,prevTime=e.time,oldLocks=e.territory.locked.slice(),oldOwners=e.territory.owners.slice();
   const before=new Map(e.bodies.filter(f=>f.alive).map(f=>[f.uid,{x:f.x,y:f.y,speed:f.baseSpeed,surge:f.surge}]));
   step();if(wasFinished||e.time===prevTime)return;simulated++;
   for(const f of e.bodies){
    const prev=before.get(f.uid);if(prev&&f.role==='primary'){
      const dist=Math.hypot(f.x-prev.x,f.y-prev.y);maxDisplacement=Math.max(maxDisplacement,dist);
      const bound=Math.max(f.baseSpeed*(1+.35*f.surge),prev.speed*(1+.35*prev.surge))/60+.2;
      if(dist>bound){teleports++;if(errors.length<12)errors.push('teleport '+e.time+' '+dist+' > '+bound);}
      if(f.alive&&!e.finished&&e.finalCountStarted===null){const last=dist<.2?(stuck.get(f.uid)??0)+1:0;stuck.set(f.uid,last);if(last===120){stalls++;errors.push('stalled core '+f.uid+' at '+e.time);}
        const history=spanHistory.get(f.uid)??[];history.push([f.x,f.y]);spanHistory.set(f.uid,history);
        if(history.length>=180){
          const xs=history.map(p=>p[0]),ys=history.map(p=>p[1]);
          if(Math.hypot(Math.max(...xs)-Math.min(...xs),Math.max(...ys)-Math.min(...ys))<10){stalls++;errors.push('corner jitter '+f.uid+' at '+e.time);}
          history.length=0;
        }}
    }
    if(!f.alive)continue;
    if(!e.territory.passable(cellAt(f.x,f.y),f.side)){leaks++;if(errors.length<12)errors.push('border/solid wall leak '+e.time+' '+f.uid);}
    if(![f.x,f.y,f.vx,f.vy,f.baseSpeed,f.surge].every(Number.isFinite)||/NaN|Infinity/.test(e.liveStat(f))){nonfinite++;if(errors.length<12)errors.push('non-finite body '+f.uid);}
    maxSpeed=Math.max(maxSpeed,f.baseSpeed);
    if(f.role==='primary'&&f.kit.archetype==='boomerang'){
      returnCredits=Math.max(returnCredits,f.kit.boomCatches);peakGlaives=Math.max(peakGlaives,1+Math.floor(f.kit.boomCatches/3));
      if(f.kit.boomCatches>f.kit.hitCount)errors.push('recursive return credits');
    }
   }
   for(let i=0;i<oldLocks.length;i++)if(oldLocks[i]&&(!e.territory.locked[i]||oldOwners[i]!==e.territory.owners[i]))errors.push('permanent wall mutated');
   if(e.territory.counts.reduce((n,c)=>n+c,0)!==224)errors.push('tile accounting');
   peakMini=Math.max(peakMini,e.bodies.filter(f=>f.alive&&f.isMini).length);
   if(!e.summons.every(s=>[s.x,s.y,s.mega,s.life].every(Number.isFinite)))errors.push('non-finite summon');
  };
  let frame=0;
  while(d.phase!=='finished'&&frame<7200){
   d.stepFrame();frame++;
   if(d.phase==='intro'&&d.timelineT>3)await save('intro');
   if(d.phase==='fight'){
    if(e.time>2.5)await save('fight');
    if(logs.supply_cut)await save('supply_cut');
    if(e.bodies.some(f=>f.alive&&f.isMini))await save('mini');
    if(e.bodies.some(f=>f.alive&&f.surge>.7))await save('surge');
    if(e.territory.locked.some(Boolean))await save('lock');
    if(swapTimes.length>=2)await save('swap10');
    if(swapTimes.length>=4)await save('swap20');
    if(frame%90===0)d.render(ctx);
   }
   if(d.phase==='ko')await save('ko');
   if(d.phase==='outro'&&d.outroT>3.2)await save('standings');
  }
  if(d.phase!=='finished')errors.push('incomplete director');
  return {match:label,seed,frames:frame,simulated,finished:d.phase==='finished',teleports,leaks,stalls,nonfinite,peakGlaives,returnCredits,peakMini,maxSpeed:Math.round(maxSpeed),maxDisplacement:Math.round(maxDisplacement*10)/10,cutCells,locked,swapTimes,events:logs,keyframes:rendered,errors};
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
await writeFile(reportPath,JSON.stringify({fixtures,matches:report,browserErrors:errors,ui:{emptyStandings:true,season1:true,homeNoRepeatedSubtitle:true,localFonts:true}},null,2)+'\n');
for(const r of report.filter(r=>r.match.includes('weapon_swap')))assert.ok(r.swapTimes.some(s=>s.t===10)&&r.swapTimes.some(s=>s.t===20),'missing real 10s/20s swaps');
assert.deepEqual(errors,[]);
assert.ok(report.every(r=>r.finished&&r.errors.length===0),JSON.stringify(report.filter(r=>r.errors.length)));
console.log('All bug-only checks complete.');
}finally{await browser.close();}
