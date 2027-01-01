// Run locally with node --import tsx scripts/verify_cutout.mjs
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {FIGHTER_PAINT,rgbChannels} from '../src/theme/palette.ts';
import {CUT,castShadow,snapTurn,installCutoutStyle} from '../src/theme/cutoutStyle.ts';
import {weaponPose,BEAT} from '../src/render25d/weaponAnimator.ts';
import {preloadVfx,SpriteSheetVFXPlayer} from '../src/render25d/vfxSpritePlayer.ts';
const read=p=>readFileSync(p,'utf8');
const y=h=>rgbChannels(h).reduce((v,c,i)=>v+c*[.299,.587,.114][i],0);
const colors=Object.entries(FIGHTER_PAINT);
assert.equal(colors.length,12);
for (const key of ['base','lipShadow','topRim']){
  const values=colors.map(([id,c])=>[id,y(c[key])]).sort((a,b)=>a[1]-b[1]);
  for(let i=1;i<values.length;i++)assert.ok(values[i][1]-values[i-1][1]>=10,key+' '+values[i][0]);
  console.log(key,values.map(([id,v])=>id+' '+Math.round(v)).join(', '));
}
for(const [,p] of colors){
  assert(y(p.base)-y(p.lipShadow)>30&&y(p.topRim)-y(p.base)>30);
}
const assets=readdirSync('public/assets/weapons').filter(x=>x.endsWith('.png'));
assert.equal(assets.length,14);
for(const a of assets){
  const buf=readFileSync('public/assets/weapons/'+a);
  assert.equal(buf.readUInt32BE(16),256);assert.equal(buf.readUInt32BE(20),256);
}
const render=name=>read('src/render25d/'+name+'.ts');
const css=read('src/style.css');
const sources=readdirSync('src/render25d').filter(x=>x.endsWith('.ts')).map(x=>render(x.slice(0,-3))).join('\n');
assert.doesNotMatch(sources+css,/shadowBlur|\b(?:ctx|c)\.filter\s*=|feTurbulence|paperGrain|mix-blend-mode|captureStream|MediaRecorder/);
assert.equal(CUT.ink,'#1C1C18');
for(const name of ['territoryTiles','weaponCutoutCache','text','vfxSpritePlayer','juice','depthRenderer'])assert.match(render(name),/CUT\.line/);
const vars={};installCutoutStyle({setProperty:(k,v)=>{vars[k]=v}});
for(const key of Object.keys(vars))assert(css.includes('var('+key+')'));
for(const a of [0,-.09,.6,2.7]){
  castShadow({translate(x,y){
    assert(Math.abs(x*Math.cos(a)-y*Math.sin(a)-4)<1e-6);
    assert(Math.abs(x*Math.sin(a)+y*Math.cos(a)-5)<1e-6);
  }},a);
}
assert(BEAT.ANTICIPATION<=33);
for(const [emblem] of colors){
  const pose=ms=>weaponPose({emblem,heading:.3,weaponAngle:.4,actionDur:.3,actionT:ms/1000,tierPulse:0,uid:1},ms/1000);
  assert.equal(pose(0).phase,'windup');assert.equal(pose(33).phase,'strike');assert.equal(pose(130).phase,'recoil');
  for(let ms=0;ms<300;ms+=5)assert(Number.isFinite(pose(ms).rotation));
}
assert.equal(snapTurn(.07,7),snapTurn(.10,7));
assert.doesNotMatch(render('weaponAnimator'),/rotation\s*=\s*time\s*\*/);
for(const name of ['weaponAnimator','depthRenderer','worldRenderer','juice','vfxSpritePlayer']){
  for(const [,v] of render(name).matchAll(/globalAlpha\s*=\s*([^;]+)/g))assert.equal(Number(v),1);
}
// Exercise all five frames with a recording context, including scaled ink widths.
globalThis.Path2D=class {moveTo(){}arc(){}};
await preloadVfx();
const player=new SpriteSheetVFXPlayer();
let draws=0;
for(const id of ['slash','swing','clash','explosion','shockwave','smoke']){
  for(let f=0;f<5;f++){
    const stack=[];
    const ctx={globalAlpha:.2,s:1,save(){stack.push([this.globalAlpha,this.s])},
      restore(){[this.globalAlpha,this.s]=stack.pop()},scale(x){this.s*=x},rotate(){},translate(){},
      fill(){assert.equal(this.globalAlpha,1)},stroke(){
        assert.equal(this.globalAlpha,1);
        if(this.strokeStyle===CUT.ink){
          const w=this.lineWidth*this.s;
          assert(Math.abs(w-(id==='shockwave'?3.5:0)-2*CUT.line)<1e-6);
        }
      }};
    player.draw(ctx,id,20,30,100+f*100,-1,f/5,'#237ABC');
    assert.equal(stack.length,0);assert.equal(ctx.globalAlpha,.2);draws++;
  }
}
assert.equal(player.draws,draws);
console.log('PASS: palette, shared ink, directional shadows, 12 weapon motions and',draws,'opaque effect frames');
