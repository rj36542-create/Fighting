// Run with node scripts/verify_specs08_09.mjs after installing Playwright Chromium.
import {chromium} from 'playwright';
import {build} from 'esbuild';
const bundle=await build({stdin:{resolveDir:process.cwd(),contents:`
export {Director} from './src/director/timeline';
export {defaultLeaderboard} from './src/state/leaderboard';
export {getFighter} from './src/fighters/registry';
export {winnerTile} from './src/render25d/tileAtlas';
export {tally} from './src/director/clutch';`},bundle:true,write:false,globalName:'QA',define:{'import.meta.env.BASE_URL':'"/"'}});
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||undefined,args:['--no-sandbox','--disable-dev-shm-usage']});
try{
 const page=await browser.newPage();
 await page.setContent('<div id="stage-wrap"><canvas width="390" height="693"></canvas></div>');
 await page.addScriptTag({content:bundle.outputFiles[0].text});
 console.log(await page.evaluate(()=>{
  const check=(v,label)=>{if(!v)throw Error(label)};
  const ctx=document.querySelector('canvas').getContext('2d');
  const atlas=QA.winnerTile('#CE3142'),ac=atlas.getContext('2d'),w=atlas.width/6;
  const pixel=(face,x)=>Array.from(ac.getImageData(face*w+x,atlas.height/2,1,1).data).slice(0,3).join();
  check(pixel(5,w/2)===pixel(0,w/2)&&pixel(5,10)==='255,255,255','owner center / white rim');
  check(pixel(4,w/2)!==pixel(5,w/2),'neutral lock');
  const make=()=>new QA.Director({defA:QA.getFighter('hammer'),defB:QA.getFighter('dagger'),chaos:'standard',seed:47,leaderboard:QA.defaultLeaderboard()});
  const g=make(),e=g.engine;
  g.render(ctx);
  const score=()=>document.querySelector('#paper-score');
  const fresh=()=>score().querySelector('time').textContent==='00:00'&&score().querySelector('.readings').textContent==='50.0%50.0%';
  check(fresh(),'new intro HUD');
  let frozen=0,rush=0,impact=0,positions=[],share;
  for(let i=0;i<9800&&g.phase!=='outro';i++){
    const before=e.time;g.stepFrame();
    if(g.stop.active){
      frozen++;check(e.time===before&&e.time>15,'clock freeze');
      share=e.territory.frac(g.stop.side);check(share<.18,'stop threshold');
      if(frozen===6)g.render(ctx);
    }
    if(e.finalRushActive()){
      rush++;positions.push(e.getPrimary(0).x);
    }
    if(g.phase==='ko'&&g.renderer.juice.fragments.length>=9&&!impact){
      g.render(ctx);impact=g.renderer.juice.fragments.length;
    }
  }
  check(frozen===48&&impact>=9,'pause or blast');
  check(rush===180&&new Set(positions).size>90,'rush motion');
  check(QA.tally(269,.25)===0&&QA.tally(269,.65)===134&&QA.tally(269,1.05)===269,'tally');
  g.render(ctx);make().render(ctx);check(fresh(),'rematch HUD');
  return {stopAt:g.stop.at,share,frozen,rush,impact,cells:Array.from(e.territory.counts)};
 }));
}finally{await browser.close()}
