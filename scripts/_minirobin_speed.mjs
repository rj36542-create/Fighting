import { chromium } from 'playwright';
const browser = await chromium.launch({ args: ['--no-sandbox'] });
const page = await browser.newPage({ viewport: { width: 400, height: 700 } });
page.on('pageerror', e=>console.log('ERR', e.message));
await page.goto('http://127.0.0.1:3022/?mode=director&a=sword&b=dagger&chaos=standard&seed=25&ff=0.01&qa=1');
await page.waitForFunction(() => !!window.__QA__, null, { timeout: 30000 });
const r = await page.evaluate(async () => {
  const [{ Director }, { getFighter }, lb] = await Promise.all([
    import('/src/director/timeline.ts'), import('/src/fighters/registry.ts'), import('/src/state/leaderboard.ts')]);
  const matchups=[['sword','dagger'],['hammer','bow'],['vampire','hammer'],['laser','boomerang']];
  const targets=[5,30,60,80,110]; const DT=1/60; const out={};
  const mk=(a,b,seed)=>new Director({defA:getFighter(a),defB:getFighter(b),seed,chaos:'standard',leaderboard:lb.defaultLeaderboard()});
  for(const [a,b] of matchups){
    let seed=25;
    const est=mk(a,b,seed); let i=0, mx=0;
    for(;i<112*60&&est.phase!=='finished'&&est.engine.time<111.6;i++){est.stepFrame(DT); if(est.phase==='fight') mx=Math.max(mx,est.engine.bodies.filter(x=>x.alive).length);}
    const d=mk(a,b,seed);
    const wb=new Array(140).fill(0), shots=new Array(140).fill(0);
    const origEmit=d.engine.emit.bind(d.engine);
    d.engine.emit=(ev)=>{ const s=Math.floor(d.engine.time); if(ev.type==='wall_bounce'&&s<140)wb[s]++; if(ev.type==='shoot'&&s<140)shots[s]++; origEmit(ev); };
    const prev=new Map(); const sumSpeed=new Array(140).fill(0), nSpeed=new Array(140).fill(0), sumBase=new Array(140).fill(0);
    let maxBodies=0, finishedAt=null;
    for(let k=0;k<121*60;k++){
      const bs=d.engine.bodies.filter(x=>x.alive); maxBodies=Math.max(maxBodies,bs.length);
      for(const x of bs){
        const p=prev.get(x); if(p){ const v=Math.hypot(x.x-p.x,x.y-p.y)/DT; const s=Math.floor(d.engine.time); if(s<140){sumSpeed[s]+=v;nSpeed[s]++;sumBase[s]+=(x.baseSpeed||0);} }
        prev.set(x,{x:x.x,y:x.y});
      }
      const before=d.engine.time; d.stepFrame(DT);
      if(d.phase==='finished'||d.engine.time<before){ finishedAt=d.engine.time; break; }
    }
    const rows=targets.map(t=>{
      const lo=Math.max(0,t-1), hi=t; let s=0,n=0,bs=0,w=0,sh=0;
      for(let k=lo;k<hi;k++){ s+=sumSpeed[k]; n+=nSpeed[k]; bs+=sumBase[k]; w+=wb[k]; sh+=shots[k]; }
      return {t, pxPerSec:+(s/Math.max(1,n)).toFixed(0), basePxPerSec:+(bs/Math.max(1,n)).toFixed(0), wallBouncePerSec:+(w/(hi-lo)).toFixed(1), shotsPerSec:+(sh/(hi-lo)).toFixed(1)};
    });
    out[a+'_vs_'+b]={rows, maxBodies, finishedAt: finishedAt && +finishedAt.toFixed(1), survivedTo110: finishedAt===null};
  }
  return out;
});
console.log(JSON.stringify(r));
await browser.close();
