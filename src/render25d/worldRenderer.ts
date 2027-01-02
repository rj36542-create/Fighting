import {drawAdditionalHeads} from './tinyStamp';
import {SpriteSheetVFXPlayer} from './vfxSpritePlayer';
import { P } from '../theme/palette';
import {BoardCache} from './tileAtlas';
import { drawChains,orbitSprites,victorySweep } from './depthRenderer';
import { ARENA, ARENA_GRID, VIEW } from '../config/layout';
import { CELLS } from '../physics/boardGeometry';
import type { ArenaTheme } from '../fighters/types';
import { isKnockoutFinish, type MatchEngine } from '../physics/engine';
import { clamp } from '../physics/rng';
import { ArenaArt } from './arenas';
import { Camera } from './camera';
import { JuiceSystem } from './juice';
import { drawBeam, drawCrate, drawFighter, drawPillar, drawProjectile } from './spriteStack';
import { drawText } from './text';
import { getCachedSprite, spriteUrl } from './spriteCache';

export interface CameraFocus {
  /** Centered intro push (1.03x → 1.05x) behind the intro cards. */
  intro?: boolean;
  /** Seconds into the intro; drives the slow centered push-in. */
  introT?: number;
  /** Extra zoom from clutch / power-drop / doubling micro zooms (clamped to +0.08). */
  zoomBias?: number;
  focusX?: number;
  focusY?: number;
  /** Smoothing rate override. */
  lambda?: number;
}

/**
 * Full 2.5D battle pass: cached tabletop arena → 468-cell square territory grid →
 * power tiles & hazards → pillars → fighters & telegraphs → projectiles → beams → juice.
 */
export class WorldRenderer {
  readonly camera = new Camera();
  readonly juice: JuiceSystem;
  readonly arenaArt: ArenaArt;
  readonly theme: ArenaTheme;
  private readonly seed: number;
  koAge=0;
  boardMs=0;
  readonly vfx=new SpriteSheetVFXPlayer();
  particleCount=0;
  private visible:MatchEngine["bodies"]=[];
  private cache?:BoardCache;
  get grid(){return this.cache??=new BoardCache();}

  constructor(theme: ArenaTheme, seed: number) {
    this.theme = theme;
    this.seed = seed >>> 0;
    this.juice = new JuiceSystem(this.seed);
    this.arenaArt = new ArenaArt(theme, this.seed);
    // Fit the whole board (3p/4p boards are larger than the viewport).
    const fit = Math.min(1, VIEW.W / ARENA.w);
    this.camera.snap(ARENA.x + ARENA.w / 2, ARENA.y + ARENA.h / 2, fit);
  }

  updateCamera(engine: MatchEngine, _dt: number, focus: CameraFocus = {}): void {
    const cx = ARENA.x + ARENA.w / 2, cy = ARENA.y + ARENA.h / 2;
    const t=engine.territory;
    const fit = Math.min(1,18/t.openCols,26/t.openRows);
    const zoomBias = clamp(focus.zoomBias ?? 0, 0, 0.08);
    let zoom: number;
    if (focus.intro) {
      if (fit < 1) {
        // 3p/4p: ~0.8s opening zoom-out from the 2p framing to the whole board.
        const k = clamp(1 - (focus.introT ?? 0) / 0.8, 0, 1);
        zoom = fit + (1 - fit) * k*k*(3-2*k);
      } else {
        zoom = 1.03 + 0.02 * clamp((focus.introT ?? 0) / 4, 0, 1);
      }
    } else if (!engine.finished && engine.escalation.suddenDeath) {
      zoom = fit * (1 + Math.max(zoomBias, 0.04));
    } else {
      zoom = fit * (1 + Math.min(zoomBias, 0.012));
    }

    this.camera.posLambda = focus.lambda ?? 6.2;
    this.camera.zoomLambda = focus.intro ? 4.5 : focus.lambda ? 8 : 6.5;
    this.camera.setTarget(cx, cy, zoom);
    this.camera.update(_dt, this.juice.shake, this.seed + Math.floor(engine.time * 60));
  }

  render(ctx: CanvasRenderingContext2D, engine: MatchEngine, time: number): void {
    const started=performance.now();
    this.vfx.beginFrame(time);
    const W = VIEW.W;
    const H = VIEW.H;
    this.particleCount=this.juice.sparks.length+this.juice.fragments.length+this.juice.confettiPieces.length;

    // The overscanned opaque mat covers the entire viewport, including shake.
    ctx.save();
    ctx.setTransform(ctx.canvas.width/W,0,0,ctx.canvas.height/H,0,0);
    // Lock the live tabletop projection: all layers use the same arena
    // origin, and the frame cannot shake upward into the HUD/stamp strip.
    // Intro and knockout retain their cinematic camera movement.
    // A stable projection keeps the frame, tiles and safe zones pixel-aligned.
    // 4px tabletop micro-shake synchronized with the 30s stamp impact frame.
    const age=engine.time-(engine.arenaSurge?.start??Infinity)-.15;
    if(age>=0&&age<.22){
      const decay=1-age/.22;
      ctx.fillStyle="#A85D35";ctx.fillRect(0,0,W,H);
      ctx.translate(Math.round(4*decay*Math.cos(age*150)),Math.round(4*decay*Math.sin(age*125)));
    }
    // Full-viewport tabletop backdrop, then the fitted camera in world units.
    this.arenaArt.drawBackground(ctx);
    ctx.save();
    this.camera.apply(ctx);

    // ONE board blit: wood frame + board + frontline composite.
    this.drawTerritoryGrid(ctx, engine);
    this.boardMs=performance.now()-started;

    // Strict arena clip: no sprite, FX or juice can leak outside the board frame.
    const {boardX,boardY,boardW,boardH}=ARENA_GRID;
    ctx.save();
    ctx.beginPath();ctx.rect(boardX,boardY,boardW,boardH);ctx.clip();
    const outer = engine.arena;
    if(engine.arenaSurge?.kind==='meteor_burst'){
      const u=(time*.7)%1;
      this.vfx.draw(ctx,'shockwave',outer.x+outer.w/2,outer.y+outer.h/2,outer.w*1.35,0,u,P.BURNT_ORANGE);
    }
    this.vfx.drawPool(ctx);
    this.drawTrails(ctx, engine, engine.time);
    this.drawArenaSurge(ctx,engine,time);
    drawAdditionalHeads(ctx,engine);
    drawChains(ctx,engine,this.vfx);

    // 3. Chaos hazards + Sudden Death closing walls.
    if (engine.hazardInsetPx > 0) {
      this.arenaArt.drawHazards(
        ctx,
        { left: outer.x, right: outer.x + outer.w, top: outer.y, bottom: outer.y + outer.h },
        engine.hazardInsetPx,
        time,
      );
    }
    if (engine.escalation.wallInset > 0) {
      this.arenaArt.drawClosingWalls(ctx, outer, { left: outer.x, right: outer.x + outer.w, top: outer.y, bottom: outer.y + outer.h }, time);
    }

    // 4. Pillars (ricochet bumper crystals).
    for (const p of engine.pillars) drawPillar(ctx, p, time);

    // 5. Legacy crate compatibility (unused in V3 but safe if spawned).
    if (engine.crate && engine.crate.active) drawCrate(ctx, engine.crate, time);

    // 5b. Poison corrosion: crisp acid droplets creeping over infected tiles.
    this.drawCorrosion(ctx, engine, time);

    // 6. Directional telegraph lines & fighter bodies, sorted by y depth.
    const bodies=this.visible; bodies.length=0; for(const b of engine.bodies)if(b.alive)bodies.push(b);bodies.sort(byHeight);
    for (const b of bodies) this.drawTelegraph(ctx, b, time);
    // Tier-up burst: stepped vector shockwave (no coded rings).
    for (const b of bodies) {
      if (b.tierPulse <= 0) continue;
      const u = clamp(1 - b.tierPulse / 0.4,0,1);
      this.vfx.draw(ctx,'shockwave',b.x,b.y,b.radius*(4+u*6),0,u,b.color);
    }
    orbitSprites(ctx,engine);
    // 7. Projectiles (arrows, homing boomerangs).
    for (const p of engine.projectiles) drawProjectile(ctx, p, time);

    // 8. Laser beams (additive).
    for (const beam of engine.beams) drawBeam(ctx, beam);

    // 8a. Acid puddles + summons: every bat is drawn (no tile buckets).
    this.drawToxicPools(ctx, engine, time);
    this.drawSummons(ctx, engine, time);

    // 8b. 60 FPS weapon motion FX: slash smears, muzzle flashes, beam sparks, shield arcs.
    this.drawWeaponFx(ctx, engine);

    // 9. World-space juice (rings, shards, sparks, floating numbers).
    this.juice.drawWorld(ctx,this.vfx);
    const kAge=this.koAge;

    for (const b of bodies) {
      // Only the intro adds a count-in transform. Combat uses the legacy animator directly.
      const beat=engine.time===0&&time>=3.6&&time<5;
      if(beat){
        const pulse=time<4.5?Math.sin(((time-3.6)%.3)*Math.PI/.3):0;
        const hop=time>=4.5?34*Math.sin((time-4.5)*Math.PI*2):0;
        ctx.save();ctx.translate(b.x,b.y-hop);
        ctx.scale(1+.055*pulse,1-.09*pulse);ctx.translate(-b.x,-b.y);
      }
      drawFighter(ctx,b,time,engine.time===0?time:undefined,this.vfx);
      if(beat)ctx.restore();
      if(b.kit.wildIs&&b.kit.wildBadgeT>0)this.drawWildBadge(ctx,b);
    }
    for(const sliceLoser of engine.countLosers){
      if (kAge < 0.14) {
        // Cut beat: body still whole under the slash line.
        sliceLoser.alive = true;
        drawFighter(ctx, sliceLoser, time, undefined, this.vfx);
        sliceLoser.alive = false;
      }
      this.drawSlice(ctx, engine, sliceLoser, time, kAge);
    }
    if (engine.finished && isKnockoutFinish(engine) && engine.loserBody && kAge<1/60) {
      this.drawKoFlash(ctx, engine.loserBody.x, engine.loserBody.y, engine.loserBody.radius, kAge, engine.winnerBody?.accent ?? P.GOLD);
    }

    ctx.restore();
    ctx.restore();
    ctx.restore();
  }

  /** Final 3-2-1 slice: 0-0.14s razor cut line, 0.14-0.65s two clipped halves slide + cut edge. */
  private drawSlice(ctx:CanvasRenderingContext2D,e:MatchEngine,loser:MatchEngine['bodies'][number],time:number,kAge:number):void{
    if(kAge>=.4)return;
    const angle=-0.62;
    const dx=Math.cos(angle),dy=Math.sin(angle);
    const nx=-dy,ny=dx;
    const accent=e.winnerBody?.color??P.GOLD;
    const px=loser.x,py=loser.y;
    const reach=Math.max(loser.radius*3.6,120);
    ctx.save();
    ctx.lineCap='round';
    if(kAge<0.14){
      // The Cut: opaque white core, thick ink border, winner-accent streak.
      const u=clamp(kAge/0.08,0,1);
      const x0=px-dx*reach,x1=px+dx*reach*(0.15+0.85*u);
      const y0=py-dy*reach,y1=py+dy*reach*(0.15+0.85*u);
      const fall=clamp((kAge-0.1)/0.04,0,1);
      if(fall<1){
        ctx.strokeStyle=P.DEEP_INK;ctx.lineWidth=18;ctx.beginPath();ctx.moveTo(x0,y0);ctx.lineTo(x1,y1);ctx.stroke();
        ctx.strokeStyle=accent;ctx.lineWidth=11;ctx.beginPath();ctx.moveTo(x0,y0);ctx.lineTo(x1,y1);ctx.stroke();
        ctx.strokeStyle=P.WARM_PAPER;ctx.lineWidth=4.5;ctx.beginPath();ctx.moveTo(x0,y0);ctx.lineTo(x1,y1);ctx.stroke();
      }
      // Impact glint at the cut midpoint.
      if(u>=1){
        const r=loser.radius*0.9;
        ctx.translate(px,py);ctx.rotate(angle);
        ctx.fillStyle=P.GOLD;ctx.beginPath();
        for(let i=0;i<8;i++){const a=i*Math.PI/4,rr=i%2?r*.32:r;ctx.lineTo(Math.cos(a)*rr,Math.sin(a)*rr);}
        ctx.closePath();ctx.fill();ctx.lineWidth=5;ctx.strokeStyle=P.DEEP_INK;ctx.stroke();
      }
    }else{
      // Split & Shatter: clip each half, slide along the cut normal, draw crisp cut edges.
      const split=clamp((kAge-0.14)/0.25,0,1);
      const slide=48*(1-(1-split)*(1-split));
      const fade=clamp((kAge-0.46)/0.19,0,1);
      for(const sign of [-1,1]){
        ctx.save();
        ctx.beginPath();
        ctx.translate(nx*sign*slide,ny*sign*slide);
        const fx=px+nx*sign*2000,fy=py+ny*sign*2000;
        ctx.moveTo(px-dx*2000,py-dy*2000);
        ctx.lineTo(px+dx*2000,py+dy*2000);
        ctx.lineTo(px+dx*2000+fx-px,py+dy*2000+fy-py);
        ctx.lineTo(px-dx*2000+fx-px,py-dy*2000+fy-py);
        ctx.closePath();ctx.clip();

        loser.alive = true;
        drawFighter(ctx,loser,time,undefined,this.vfx);
        loser.alive = false;
        ctx.beginPath();ctx.moveTo(px-dx*reach*.5,py-dy*reach*.5);
        ctx.lineTo(px+dx*reach*.5,py+dy*reach*.5);
        ctx.strokeStyle=P.DEEP_INK;ctx.lineWidth=6;ctx.stroke();
        ctx.restore();
      }
      // Sharp cut edge between the halves (ink + cream + winner accent).
      const alphaStep=Math.ceil((1-fade)*4)/4;
      if(alphaStep>0){
        const r=reach*(0.55+0.45*split);
        ctx.strokeStyle=P.DEEP_INK;ctx.lineWidth=15*alphaStep;ctx.beginPath();ctx.moveTo(px-dx*r,py-dy*r);ctx.lineTo(px+dx*r,py+dy*r);ctx.stroke();
        ctx.strokeStyle=P.WARM_PAPER;ctx.lineWidth=7*alphaStep;ctx.beginPath();ctx.moveTo(px-dx*r,py-dy*r);ctx.lineTo(px+dx*r,py+dy*r);ctx.stroke();
        ctx.strokeStyle=accent;ctx.lineWidth=3*alphaStep;ctx.beginPath();ctx.moveTo(px-dx*r,py-dy*r);ctx.lineTo(px+dx*r,py+dy*r);ctx.stroke();
      }
    }
    ctx.restore();
  }

  /** Knockout Shatter: 1-frame opaque white-gold vector flash + starburst at the loser. */
  private drawKoFlash(ctx:CanvasRenderingContext2D,x:number,y:number,radius:number,t:number,accent:string):void{
    const p=clamp(t/0.12,0,1);
    const step=Math.ceil((1-p)*4)/4;
    const grow=0.72+0.4*p;
    ctx.save();ctx.translate(x,y);
    // Opaque cream disc with ink border.
    ctx.fillStyle=P.WARM_PAPER;ctx.beginPath();ctx.arc(0,0,radius*grow*1.25,0,Math.PI*2);ctx.fill();
    ctx.lineWidth=7;ctx.strokeStyle=P.DEEP_INK;ctx.stroke();
    // Gold starburst spikes.
    const spikes=10;
    ctx.beginPath();
    for(let i=0;i<spikes*2;i++){
      const a=i*Math.PI/spikes+p*0.5;
      const rr=(i%2?radius*1.35:radius*(2.15+0.35*Math.sin(i*2.1)))*grow;
      ctx.lineTo(Math.cos(a)*rr,Math.sin(a)*rr);
    }
    ctx.closePath();
    ctx.fillStyle=P.GOLD;ctx.fill();ctx.lineWidth=6;ctx.strokeStyle=P.DEEP_INK;ctx.lineJoin='miter';ctx.stroke();
    ctx.strokeStyle=accent;ctx.lineWidth=3;ctx.beginPath();
    for(let i=0;i<spikes*2;i++){
      const a=i*Math.PI/spikes+p*0.5;
      const rr=(i%2?radius*1.35:radius*(2.15+0.35*Math.sin(i*2.1)))*grow*0.84;
      ctx.lineTo(Math.cos(a)*rr,Math.sin(a)*rr);
    }
    ctx.closePath();ctx.stroke();
    ctx.fillStyle=P.WARM_PAPER;ctx.beginPath();ctx.arc(0,0,radius*0.62*step*grow,0,Math.PI*2);ctx.fill();
    ctx.restore();
  }

  private drawArenaSurge(ctx:CanvasRenderingContext2D,e:MatchEngine,time:number):void{
    const o=e.frontlineOrb;
    if(o){
      ctx.save();const r=22+3*Math.sin(time*12);
      ctx.fillStyle=P.GOLD;ctx.beginPath();ctx.arc(o.x,o.y,r,0,Math.PI*2);ctx.fill();
      ctx.strokeStyle=P.WARM_PAPER;ctx.lineWidth=3;ctx.beginPath();ctx.arc(o.x,o.y,r,0,Math.PI*2);ctx.stroke();
      ctx.restore();
      const left=clamp((o.expires-e.time)/5,0,1);
      this.vfx.draw(ctx,'shockwave',o.x,o.y,120+40*(1-left),0,1-left,P.GOLD);
    }
    if(e.overdriveSide!==null)for(const b of e.bodies){
      if(!b.alive||b.side!==e.overdriveSide||b.role!=='primary')continue;
      const u=(time*.9+b.uid*.17)%1;
      this.vfx.draw(ctx,'shockwave',b.x,b.y,b.radius*6.5,0,u,b.color);
    }
  }

  /** Crisp fading 2-segment straight-line bounce trail behind each carrier puck
   * center (current position -> latest wall vertex -> previous vertex), with tiny
   * spark dots on the bounce vertices. Own tiles are never painted. */
  /** Short local motion smear + bounce dust, pre-made flipbooks only.
   * No coded straight-line trails (zero spiderweb). */
  private drawTrails(ctx: CanvasRenderingContext2D, engine: MatchEngine, time: number): void {
    for(const b of engine.bodies){
      if(!b.alive||b.actionDur<=0||!b.trail.length)continue;
      const v=b.trail[b.trail.length-1];
      const age=clamp((time-v.t)/.4,0,1);
      if(age<1)this.vfx.draw(ctx,'smoke',v.x,v.y,70+b.radius*1.4,0,age,'');
      const tailLen=Math.min(72,b.baseSpeed*.15);
      this.vfx.draw(ctx,'swing',b.x-Math.cos(b.heading)*tailLen*.45,b.y-Math.sin(b.heading)*tailLen*.45,
        86+tailLen*1.3,b.heading,(time*2.6+b.uid*.13)%1,b.color);
    }
  }

  /** 0.8s cutout Wildcard roll badge: icon + exact number rolled. */
  private drawWildBadge(ctx: CanvasRenderingContext2D, b: MatchEngine['bodies'][number]): void {
    const id=b.kit.defId.startsWith('wild')?'wildcard':b.kit.wildIs?'wildcard':b.kit.defId;
    const spr=getCachedSprite(spriteUrl('weapons','wildcard'));
    const pop = 1 + .22 * clamp((b.kit.wildBadgeT-.62)/.18,0,1);
    const x=clamp(b.x,ARENA.x+105,ARENA.x+ARENA.w-105), y=Math.max(ARENA.y+54,b.y-b.radius*2.9-26);
    ctx.save();ctx.translate(x,y);ctx.scale(pop,pop);
    const w=168,h=70;
    ctx.fillStyle=P.DEEP_INK;this.roundBox(ctx,-w/2+4,-h/2+6,w,h,13);ctx.fill();
    ctx.fillStyle=P.WARM_PAPER;this.roundBox(ctx,-w/2,-h/2,w,h,13);ctx.fill();
    ctx.strokeStyle=P.DEEP_INK;ctx.lineWidth=4;this.roundBox(ctx,-w/2,-h/2,w,h,13);ctx.stroke();
    ctx.fillStyle=P.WILDCARD;this.roundBox(ctx,-w/2+6,-h/2+6,w-12,21,7);ctx.fill();
    drawText(ctx,'WILD ROLL',0,-h/2+16,{size:11,role:'ui',weight:800,fill:P.WARM_PAPER});
    if(spr)ctx.drawImage(spr,-w/2+9,-h/2+32,30,30);
    drawText(ctx,b.kit.wildLabel||String(b.kit.wildRoll),spr?15:4,12,{size:34,role:'display',weight:900,fill:P.DEEP_INK,maxWidth:114});
    ctx.restore();
    void id;
  }
  private roundBox(ctx:CanvasRenderingContext2D,x:number,y:number,w:number,h:number,r:number):void{
    ctx.beginPath();ctx.moveTo(x+r,y);ctx.arcTo(x+w,y,x+w,y+h,r);ctx.arcTo(x+w,y+h,x,y+h,r);ctx.arcTo(x,y+h,x,y,r);ctx.arcTo(x,y,x+w,y,r);ctx.closePath();
  }

  /** Hard-edged acid droplets crawling over every infected tile (cutout, opaque). */
  private drawCorrosion(ctx: CanvasRenderingContext2D, e: MatchEngine, time: number): void {
    const t=e.territory;let any=false;
    ctx.save();ctx.globalAlpha=1;
    ctx.beginPath();
    const rad=Math.min(t.tileW,t.tileH);
    for(let i=0;i<t.total;i++){
      if(!t.infected[i])continue;
      const p=CELLS[i].center,phase=(time*1.35+(i%7)*.17)%1;
      const r=rad*(.075+.05*phase);
      const x=p.x+Math.sin(i*2.3)*rad*.18,y=p.y+Math.cos(i*1.7)*rad*.16;
      ctx.moveTo(x+r,y);ctx.arc(x,y,r,0,Math.PI*2);
      const r2=r*.42,x2=x+rad*.14,y2=y-rad*.12;
      ctx.moveTo(x2+r2,y2);ctx.arc(x2,y2,r2,0,Math.PI*2);
      any=true;
    }
    if(any){ctx.fillStyle=P.POISON;ctx.fill();ctx.strokeStyle=P.DEEP_INK;ctx.lineWidth=3;ctx.stroke();}
    ctx.restore();
  }

  /** Acid puddles: ink-outlined cutout blobs, rising bubbles and corrosion ticks. */
  private drawToxicPools(ctx: CanvasRenderingContext2D, e: MatchEngine, time: number): void {
    for (const p of e.territory.toxicPools) {
      const lifeFrac=clamp(p.life/Math.max(.01,p.maxLife),0,1);
      const grow=1-Math.pow(1-clamp(1-lifeFrac,0,1),.35);
      const r=p.radius*Math.max(.2,grow);
      ctx.save();ctx.globalAlpha=1;ctx.translate(p.x,p.y);
      ctx.beginPath();ctx.ellipse(0,0,r,r*.82,0,0,Math.PI*2);
      ctx.fillStyle=P.DEEP_INK;ctx.save();ctx.translate(4,5);ctx.fill();ctx.restore();
      ctx.fillStyle=P.POISON;ctx.fill();
      ctx.strokeStyle=P.DEEP_INK;ctx.lineWidth=4.5;ctx.stroke();
      ctx.beginPath();ctx.ellipse(0,0,r*.78,r*.6,0,0,Math.PI*2);ctx.strokeStyle=P.WARM_PAPER;ctx.lineWidth=2;ctx.setLineDash([7,6]);ctx.stroke();ctx.setLineDash([]);
      for(let i=0;i<5;i++){
        const ph=(time*1.25+i*.21+p.id*.13)%1;
        const bx=Math.sin(i*2.1+p.id)*(r*.6),by=r*.3-ph*r*.75;
        const br=Math.max(2,3.2*(1-ph)+i%2*1.5);
        ctx.beginPath();ctx.arc(bx,by,br,0,Math.PI*2);
        ctx.fillStyle=P.MOON_CREAM;ctx.fill();ctx.strokeStyle=P.DEEP_INK;ctx.lineWidth=2;ctx.stroke();
      }
      ctx.restore();
    }
  }

  /** Animated summons: every blood bat is drawn (pooled stamps, zero hiding). */
  private drawSummons(ctx: CanvasRenderingContext2D, engine: MatchEngine, time: number): void {
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    const spr = getCachedSprite(spriteUrl('weapons','vampire_bat'));
    if (!spr) { ctx.restore(); return; }
    for (const s of engine.summons) {
      if (s.kind !== 'bat' || s.life <= 0) continue;
      const flap = 0.45 + 0.55 * Math.abs(Math.sin(time * 24));
      const dir = s.angle + Math.sin(time*19+s.uid)*.12;
      const sc = (s.hijacked ? 1.08 : 1) * Math.min(3.2, 1 + (s.mega - 1) * 0.05);
      ctx.save();
      ctx.translate(s.x,s.y);ctx.rotate(dir+Math.PI/2);
      ctx.scale(sc * flap, sc);
      ctx.drawImage(spr,-25,-25,50,50);
      ctx.restore();
    }
    ctx.restore();
  }

  private drawWeaponFx(ctx:CanvasRenderingContext2D,e:MatchEngine):void{
    ctx.save();
    for(const f of e.fx){
      if(f.t<f.delay)continue;
      const u=(f.t-f.delay)/(f.life-f.delay||1);
      ctx.globalAlpha=1;
      if(f.kind==='meteorBurst'){
        this.vfx.draw(ctx,'explosion',f.x,f.y,170*f.size,0,u);
        this.vfx.draw(ctx,'smoke',f.x,f.y,160*f.size,0,u,'');
      }else if(f.kind==='crack'||f.kind==='ring'){
        this.vfx.draw(ctx,'shockwave',f.x,f.y,Math.max(100,150*f.size),0,u,f.color);
      }else if(f.kind==='spark'||f.kind==='hijack'||f.kind==='split'||f.kind==='clashStar'){
        this.vfx.draw(ctx,'clash',f.x,f.y,Math.max(68,95*f.size),f.angle||0,u,f.color);
      }else if(f.kind==='imprint'){
        // Fading board imprint: vector cutout, tinted by fighter color.
        this.vfx.draw(ctx,f.accent===P.BADGE_RED?'slash':'shockwave',f.x,f.y,96*f.size,f.angle||0,u,f.color);
      }else if(f.kind==='savedRipple'||f.kind==='evoRing'){
        this.vfx.draw(ctx,'shockwave',f.x,f.y,190*f.size,0,u,f.color);
      }else if(f.kind==='hijackSnap'){
        this.vfx.draw(ctx,'clash',f.x,f.y,130*f.size,u*2.4,u,f.color);
      }

    }
    ctx.restore();
  }

  private drawTerritoryGrid(ctx: CanvasRenderingContext2D, engine: MatchEngine): void {
    // Single full-screen composite blit (wood frame + board + frontline).
    this.grid.drawScene(ctx,engine,this.arenaArt);
    // True KO only (0 tiles left): Final Count keeps the real final board.
    if(engine.finished&&isKnockoutFinish(engine)&&this.koAge>=.6){
      const {boardX,boardY,boardW,boardH}=ARENA_GRID;
      ctx.save();ctx.beginPath();ctx.rect(boardX,boardY,boardW,boardH);ctx.clip();
      victorySweep(ctx,engine,this.koAge-.6);ctx.restore();
    }
  }

  private drawTelegraph(
    ctx: CanvasRenderingContext2D,
    b: MatchEngine['bodies'][number],
    time: number,
  ): void {
    if (!b.alive) return;
    if (b.telegraphRatio <= 0.02 && !b.aiLocked && b.overclockTimer <= 0) return;

    ctx.save();
    if (b.overclockTimer > 0) {
      const u = (time * 1.6) % 1;
      this.vfx.draw(ctx, 'shockwave', b.x, b.y, b.radius * 4.2, 0, u, P.DAGGER);
    }

    const strength = Math.max(b.telegraphRatio, b.aiLocked ? 0.85 : 0);
    if (strength > 0.02) {
      const dir = b.angle;
      const len = b.radius + 54 + strength * 76;
      const x1 = b.x + Math.cos(dir) * (b.radius + 6);
      const y1 = b.y + Math.sin(dir) * (b.radius + 6);
      const x2 = b.x + Math.cos(dir) * len;
      const y2 = b.y + Math.sin(dir) * len;

      ctx.globalAlpha = 1;
      ctx.strokeStyle = b.aiLocked ? P.DAGGER : b.accent;
      ctx.lineWidth = 4.5;
      ctx.lineCap = 'round';
      ctx.setLineDash([12, 9]);
      ctx.lineDashOffset = -time * 140;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();

      // Aim chevron tip.
      ctx.setLineDash([]);
      ctx.fillStyle = b.aiLocked ? P.DAGGER : P.GOLD;
      ctx.beginPath();
      const head = 11;
      ctx.moveTo(x2 + Math.cos(dir) * head, y2 + Math.sin(dir) * head);
      ctx.lineTo(x2 + Math.cos(dir + 2.4) * head, y2 + Math.sin(dir + 2.4) * head);
      ctx.lineTo(x2 + Math.cos(dir - 2.4) * head, y2 + Math.sin(dir - 2.4) * head);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }
}

function byHeight(a:{y:number,isMini:boolean},b:{y:number,isMini:boolean}){return Number(b.isMini)-Number(a.isMini)||a.y-b.y;}
