import {chromium} from 'playwright';
import {writeFile,mkdir} from 'node:fs/promises';
import assert from 'node:assert/strict';
const dir='.qa/tabletop';
await mkdir(dir,{recursive:true});
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--disable-dev-shm-usage','--disable-gpu','--single-process','--no-zygote']});
try{
 const page=await browser.newPage({viewport:{width:390,height:844},deviceScaleFactor:3});
 page.setDefaultTimeout(120000);
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto(process.env.QA_URL||'http://127.0.0.1:3022/');
 await page.waitForSelector('.fb-name');
 for(const ids of [['vampire','hammer'],['laser','boomerang'],['sword','dagger'],['vampire','wildcard'],['vampire','hammer','clone']]){
 const result=await page.evaluate(async ids=>{
  const {Director}=await import('/src/director/timeline.ts');
  const {getFighter}=await import('/src/fighters/registry.ts');
  const lb=await import('/src/state/leaderboard.ts');
  const {cellAt}=await import('/src/physics/boardGeometry.ts');
  const [defA,defB,defC]=ids.map(id=>getFighter(id));
  const d=new Director({defA,defB,defC,seed:456,chaos:'standard',leaderboard:lb.defaultLeaderboard()});
  const e=d.engine,canvas=document.querySelector('#stage'),ctx=canvas.getContext('2d');
  const sheet=document.createElement('canvas');sheet.width=8*270;sheet.height=480;
  const dest=sheet.getContext('2d'),shots=[],grid=d.renderer.grid;
  let leaks=0,particles=0,pops=0,forced=false,draws=0;
  const orig=ctx.drawImage;
  ctx.drawImage=function(source,...rest){if(source===grid.boardCache)draws++;return orig.call(this,source,...rest);};
  function render(){
    draws=0;d.render(ctx);
    if(draws!==1||d.renderer.particleCount>40||grid.activePops>28)throw Error('render budget');
    particles=Math.max(particles,d.renderer.particleCount);pops=Math.max(pops,grid.activePops);
  }
  function shot(label){
    render();dest.drawImage(canvas,shots.length*270,0,270,480);shots.push(label);
  }
  function step(){
    d.stepFrame();
    if(d.banners.some(b=>b.kind!=='surge_start'))throw Error('modal');
    for(const b of e.bodies)if(b.alive&&(!Number.isFinite(b.x+b.y)||!e.territory.passable(cellAt(b.x,b.y),b.side)))leaks++;
  }
  while(d.introT<1.5)step();shot('intro');render();
  const staticRedraws=grid.redraws;
  while(d.phase==='intro')step();
  for(const time of [2,10,31,45]){
    while(e.time<time&&d.phase==='fight')step();
    if(d.phase!=='fight')break;
    shot(+e.time.toFixed(2));
  }
  // Exercise the actual countdown and transition without simulating the
  // unobserved middle of long matches. No result is saved.
  if(d.phase==='fight'){forced=true;e.time=145;while(d.phase==='fight')step();}
  while(d.koT<.2)step();shot('shatter');
  while(d.koT<1)step();shot('winner');
  while(d.phase!=='finished')step();shot('standings');
  ctx.drawImage=orig;
  return {shots,forced,leaks,particles,pops,draws,staticRedraws,width:canvas.width,opaque:!ctx.getContextAttributes().alpha,data:sheet.toDataURL('image/jpeg',.94).split(',')[1]};
 },ids);
 const {data,...report}=result;
 console.log(ids.join('-'),JSON.stringify(report));
 await writeFile(dir+'/'+ids.join('-')+'.jpg',Buffer.from(data,'base64'));
 assert.equal(report.leaks,0);assert.equal(report.staticRedraws,0);assert(report.opaque&&report.width<=585);
 }
 assert.deepEqual(errors,[]);
}finally{await browser.close();}
