import { P } from '../theme/palette';
import {CELLS,cellAt} from '../physics/boardGeometry';
import {BoardCache} from './tileAtlas';
import { drawChains,orbitSprites,victorySweep } from './depthRenderer';
import { ARENA, ARENA_GRID, VIEW } from '../config/layout';
import type { ArenaTheme } from '../fighters/types';
import { BASE_LAUNCH_SPEED, type MatchEngine } from '../physics/engine';
import { clamp } from '../physics/rng';
import { ArenaArt } from './arenas';
import { CAMERA_CENTER, Camera } from './camera';
import { JuiceSystem } from './juice';
import { drawBeam, drawCrate, drawFighter, drawPillar, drawProjectile } from './spriteStack';
import { rgbaHex } from './territoryTiles';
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
  particleCount=0;
  private particleBudget=35;
  private useParticle():boolean {if(this.particleBudget<=0)return false;this.particleBudget--;this.particleCount++;return true;}
  private visible:MatchEngine["bodies"]=[];
  private cache?:BoardCache;
  get grid(){return this.cache??=new BoardCache();}

  constructor(theme: ArenaTheme, seed: number) {
    this.theme = theme;
    this.seed = seed >>> 0;
    this.juice = new JuiceSystem(this.seed);
    this.arenaArt = new ArenaArt(theme, this.seed);
  }

  updateCamera(engine: MatchEngine, _dt: number, focus: CameraFocus = {}): void {
    // Camera is locked to the arena center (540, 895) and micro-zooms 1.00 → 1.08.
    const zoomBias = clamp(focus.zoomBias ?? 0, 0, 0.08);
    let zoom = 1.0 + Math.min(zoomBias, 0.012);
    if (focus.intro) {
      zoom = 1.03 + 0.02 * clamp((focus.introT ?? 0) / 4, 0, 1);
    } else if (!engine.finished && engine.escalation.suddenDeath) {
      zoom = 1.0 + Math.max(zoomBias, 0.04);
    }

    this.camera.posLambda = focus.lambda ?? 6.2;
    this.camera.zoomLambda = focus.intro ? 4.5 : focus.lambda ? 8 : 6.5;
    this.camera.setTarget(CAMERA_CENTER.x, CAMERA_CENTER.y, zoom);
    this.camera.update(_dt, this.juice.shake, this.seed + Math.floor(engine.time * 60));
  }

  render(ctx: CanvasRenderingContext2D, engine: MatchEngine, time: number): void {
    const started=performance.now();
    const W = VIEW.W;
    const H = VIEW.H;
    this.particleCount=this.juice.sparks.length+this.juice.fragments.length+this.juice.confettiPieces.length;this.particleBudget=Math.max(0,35-this.particleCount);

    // The overscanned opaque mat covers the entire viewport, including shake.
    ctx.save();
    ctx.setTransform(ctx.canvas.width/W,0,0,ctx.canvas.height/H,0,0);
    // Lock the live tabletop projection: all layers use the same arena
    // origin, and the frame cannot shake upward into the HUD/stamp strip.
    // Intro and knockout retain their cinematic camera movement.
    // A stable projection keeps the frame, tiles and safe zones pixel-aligned.
    this.arenaArt.drawBackground(ctx);

    // Strict arena clip: no sprite, FX or juice can leak outside the board frame.
    const {boardX,boardY,boardW,boardH}=ARENA_GRID;
    ctx.beginPath();ctx.rect(boardX,boardY,boardW,boardH);ctx.clip();
    const outer = engine.arena;

    // 2. Square Territory Grid clipped to the arena floor.
    this.drawTerritoryGrid(ctx, engine);
    this.boardMs=performance.now()-started;
    if(engine.arenaSurge?.kind==='neon_blackout'){
      ctx.save();ctx.strokeStyle=P.ROOF_RUST;ctx.lineWidth=12;ctx.strokeRect(outer.x+6,outer.y+6,outer.w-12,outer.h-12);ctx.strokeStyle=P.MOON_CREAM;ctx.lineWidth=3;ctx.strokeRect(outer.x+6,outer.y+6,outer.w-12,outer.h-12);ctx.restore();
      this.grid.frontline(ctx);
    }
    this.drawTrails(ctx, engine, engine.time);
    this.drawArenaSurge(ctx,engine,time);
    drawChains(ctx,engine);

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

    // 6. Directional telegraph lines & fighter bodies, sorted by y depth.
    const bodies=this.visible; bodies.length=0; for(const b of engine.bodies)if(b.alive)bodies.push(b);bodies.sort(byHeight);
    for (const b of bodies) this.drawTelegraph(ctx, b, time);
    // Tier-up radial ring on each fighter (replaces the giant POWER DOUBLED banner).
    for (const b of bodies) {
      if (b.tierPulse <= 0) continue;
      const u = clamp(1 - b.tierPulse / 0.4,0,1);
      const r = b.radius * b.sizeMult * (1.1 + u * 1.9);
      ctx.save();
      ctx.globalAlpha = Math.max(0, 1 - u) * 0.9;
      ctx.strokeStyle = b.color;
      ctx.lineWidth = 10 * (1 - u * 0.6);
      ctx.beginPath();
      ctx.arc(b.x, b.y, r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = P.WARM_PAPER;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(b.x, b.y, r * 0.82, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
    orbitSprites(ctx,engine);
    // 7. Projectiles (arrows, homing boomerangs).
    for (const p of engine.projectiles) drawProjectile(ctx, p, time);

    // 8. Laser beams (additive).
    for (const beam of engine.beams) drawBeam(ctx, beam);

    // 8a. Summons: blood bats, arrows, return glaives, blood orbs.
    this.drawSummons(ctx, engine, time);

    // 8b. 60 FPS weapon motion FX: slash smears, muzzle flashes, beam sparks, shield arcs.
    this.drawWeaponFx(ctx, engine);

    // 9. World-space juice (rings, shards, sparks, floating numbers).
    this.juice.drawWorld(ctx);
    for (const b of bodies) {
      // The weapon pivot belongs to the simulation point. The arena clip
      // trims edge-reaching blades and trails without shifting their anchor.
      drawFighter(ctx,b,time,engine.time===0?time:undefined);
      if(b.kit.wildIs&&b.kit.hitCount)drawText(ctx,String(b.kit.wildRoll),b.x,Math.max(ARENA.y+32,b.y-b.radius*2.55),{size:48*(1+.45*Math.max(0,1-b.actionT/.18)),role:'display',weight:400,fill:P.WARM_PAPER,stroke:P.NIGHT_TEAL_DEEP,strokeWidth:7,shadow:{dx:0,dy:3,color:P.LIGHT_AQUA}});
    }



    ctx.restore();

    // 10. Screen-space flash.
    ctx.save();
    ctx.setTransform(ctx.canvas.width/W,0,0,ctx.canvas.height/H,0,0);
    ctx.beginPath();ctx.rect(boardX,boardY,boardW,boardH);ctx.clip();
    if(!engine.finished)this.juice.drawScreen(ctx, W, H);
    ctx.restore();
  }

  private drawArenaSurge(ctx:CanvasRenderingContext2D,e:MatchEngine,time:number):void{
    const o=e.frontlineOrb;
    if(o){
      ctx.save();const r=22+3*Math.sin(time*12);
      ctx.fillStyle=P.GOLD;ctx.beginPath();ctx.arc(o.x,o.y,r,0,Math.PI*2);ctx.fill();
      ctx.strokeStyle=P.WARM_PAPER;ctx.lineWidth=3;ctx.beginPath();ctx.arc(o.x,o.y,r,0,Math.PI*2);ctx.stroke();
      ctx.strokeStyle=P.GOLD;ctx.lineWidth=4;ctx.beginPath();ctx.arc(o.x,o.y,r+8,-Math.PI/2,-Math.PI/2+Math.PI*2*clamp((o.expires-e.time)/5,0,1));ctx.stroke();
      ctx.restore();
    }
    if(e.overdriveSide!==null)for(const b of e.bodies){
      if(!b.alive||b.side!==e.overdriveSide||b.role!=='primary')continue;
      ctx.save();ctx.strokeStyle=P.MOON_CREAM;ctx.lineWidth=4;ctx.setLineDash([11,9]);ctx.lineDashOffset=-time*48;
      ctx.beginPath();ctx.arc(b.x,b.y,b.radius*1.5+5*Math.sin(time*8),0,Math.PI*2);ctx.stroke();ctx.restore();
    }
  }

  /** Clean geometric neon bounce trail behind each fighter (own tiles are never painted). */
  private drawTrails(ctx: CanvasRenderingContext2D, engine: MatchEngine, time: number): void {
    for(let side=0;side<engine.sideCount;side++){
      ctx.save();
      ctx.beginPath();ctx.rect(ARENA.x,ARENA.y,ARENA.w,ARENA.h);ctx.clip();
      ctx.lineCap='round';ctx.lineJoin='round';
      for(const b of engine.bodies){
        if(!b.alive||b.side!==side||b.trail.length<2)continue;
        ctx.strokeStyle=b.color;
        for(let i=1;i<b.trail.length;i++){
          const p0=b.trail[i-1],p1=b.trail[i];
          const boost=(b.arenaBoost??1)*(b.surgeActive?2:1)*engine.impactMultiplier(b);
          // Linear speed growth brightens and widens the geometric triangle trail.
          const grow=clamp(b.baseSpeed/BASE_LAUNCH_SPEED,1,2.4);
          const bright=1+(grow-1)*.55;
          const alpha=Math.max(0,1-(time-p1.t)/(.22+Math.min(.18,Math.log1p(b.baseSpeed/500)*.08)))*(i/b.trail.length);
          if(alpha<=0.02)continue;
          ctx.globalAlpha=Math.min(1,alpha*(boost>1.05?.95:.6)*bright);ctx.lineWidth=2+alpha*(6+Math.min(8,Math.log1p(b.baseSpeed/400)*2))*Math.min(1.9,boost*bright);
          
          ctx.beginPath();ctx.moveTo(p0.x,p0.y);ctx.lineTo(p1.x,p1.y);ctx.stroke();
        }
      }
      ctx.restore();
    }
  }

  /** Animated summons: flapping blood bats, streaking arrows, ribbon-trailed glaives, blood orbs. */
  private batBuckets=new Uint8Array(4*CELLS.length);
  private drawSummons(ctx: CanvasRenderingContext2D, engine: MatchEngine, time: number): void {
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    this.batBuckets.fill(0);
    for (const s of engine.summons) {
      const tile=cellAt(s.x,s.y);
      if(tile>=0&&this.batBuckets[tile+s.side*CELLS.length]++>=2)continue;
      if (s.kind === 'bat') {
        const spr = getCachedSprite(spriteUrl('weapons','vampire_bat'));
        if (!spr) continue;
        const flap = 0.45 + 0.55 * Math.abs(Math.sin(time * 24));
        const dir = s.angle + Math.sin(time*19+s.uid)*.12;
        const sc = (s.hijacked ? 1.08 : 1) * Math.min(3.2, 1 + (s.mega - 1) * 0.05);
        ctx.save();
        ctx.strokeStyle=s.hijacked?P.MAGNET:P.VAMPIRE;ctx.lineWidth=3;
        ctx.beginPath();ctx.moveTo(s.x,s.y);ctx.lineTo(s.x-Math.cos(s.angle)*18,s.y-Math.sin(s.angle)*18);ctx.stroke();
        ctx.globalCompositeOperation='source-over';ctx.translate(s.x,s.y);ctx.rotate(dir+Math.PI/2);
        ctx.scale(sc * flap, sc);
        if(s.mega>1||s.hijacked){}
        ctx.drawImage(spr,-25,-25,50,50);
        ctx.restore();
      }
    }
    ctx.restore();
  }

  private drawWeaponFx(ctx:CanvasRenderingContext2D,e:MatchEngine):void{
    ctx.save();
    for(const f of e.fx){
      if(f.t<f.delay)continue;
      const u=(f.t-f.delay)/(f.life-f.delay||1);
      ctx.globalAlpha=1-u;
      if(f.kind==='crack'){
        ctx.strokeStyle=P.GOLD;ctx.lineWidth=4;ctx.beginPath();
        for(let i=0;i<5;i++){
          const a=f.angle+i*1.257;
          ctx.moveTo(f.x,f.y);
          for(let k=1;k<=4;k++){
            const r=k*24*(.4+u),b=a+(k%2?.13:-.13);
            ctx.lineTo(f.x+r*Math.cos(b),f.y+r*Math.sin(b));
          }
        }
        ctx.stroke();
      }else if(f.kind==='ring'||f.kind==='hijack'||f.kind==='split'){
        ctx.beginPath();ctx.arc(f.x,f.y,(8+u*48)*f.size,0,Math.PI*2);
        ctx.strokeStyle=P.DEEP_INK;ctx.lineWidth=11;ctx.stroke();
        ctx.strokeStyle=f.color;ctx.lineWidth=7;ctx.stroke();ctx.strokeStyle=P.WARM_PAPER;ctx.lineWidth=3;ctx.stroke();
      }else if(f.kind==='spark'&&this.useParticle()){
        ctx.save();ctx.translate(f.x,f.y);ctx.rotate(7*u);
        ctx.fillStyle=f.accent;ctx.beginPath();ctx.moveTo(-5,5);ctx.lineTo(7,1);ctx.lineTo(0,-8);ctx.fill();ctx.restore();
      }else if(f.kind==='imprint'){
        // Fading board imprint: scorch/crease mark on captured tiles (1.5s).
        ctx.save();ctx.translate(f.x,f.y);ctx.rotate(f.angle||0);
        ctx.globalAlpha=(1-u)*.18;ctx.fillStyle=f.color;ctx.strokeStyle=P.DEEP_INK;ctx.lineCap='round';
        if(f.accent===P.BADGE_RED){
          // Sword slash crease.
          ctx.lineWidth=7*(1-u*.6);ctx.beginPath();ctx.moveTo(-26*f.size,10*f.size);ctx.lineTo(26*f.size,-10*f.size);ctx.stroke();
          ctx.lineWidth=3*(1-u*.6);ctx.beginPath();ctx.moveTo(-16*f.size,14*f.size);ctx.lineTo(18*f.size,-2*f.size);ctx.stroke();
        }else{
          // Hammer crater / Pulsar wave rings.
          const r=20*f.size;
          ctx.beginPath();ctx.ellipse(0,0,r,r*.82,0,0,Math.PI*2);ctx.fill();
          ctx.lineWidth=3.5*(1-u*.5);ctx.beginPath();ctx.ellipse(0,0,r*1.15,r*.95,0,0,Math.PI*2);ctx.stroke();
          for(let k=0;k<6;k++){const a=k*Math.PI/3+.3;ctx.beginPath();ctx.moveTo(Math.cos(a)*r*.5,Math.sin(a)*r*.42);ctx.lineTo(Math.cos(a)*r*1.45,Math.sin(a)*r*1.2);ctx.stroke();}
        }
        ctx.restore();
      }else if(f.kind==='clashStar'){
        // Sharp 4-point comic-ink star burst with cream edge at the impact point.
        ctx.save();ctx.translate(f.x,f.y);ctx.rotate(f.angle||0);
        const R=44*f.size*(u<.4?.3+.95*u/.4:1.25*(1-u)/.6),rin=R*.26;
        ctx.globalAlpha=Math.min(1,(1-u)*1.4);
        ctx.beginPath();
        for(let k=0;k<8;k++){const a=k*Math.PI/4,rr=k%2?rin:R;const px=Math.cos(a)*rr,py=Math.sin(a)*rr;if(k===0)ctx.moveTo(px,py);else ctx.lineTo(px,py);}
        ctx.closePath();ctx.fillStyle=f.color;ctx.fill();ctx.strokeStyle=P.DEEP_INK;ctx.lineWidth=4.5;ctx.lineJoin='miter';ctx.stroke();
        ctx.beginPath();ctx.arc(0,0,R*.34,0,Math.PI*2);ctx.fillStyle=f.accent;ctx.fill();
        ctx.restore();
      }else if(f.kind==='clutchBurst'){
        // Radial ink-burst ring + fiery halo when the 6s 2x clutch ignites.
        ctx.save();ctx.translate(f.x,f.y);
        ctx.globalAlpha=1-u;ctx.strokeStyle=f.accent;ctx.lineWidth=9*(1-u)+1;
        ctx.beginPath();ctx.arc(0,0,(12+u*74)*f.size,0,Math.PI*2);ctx.stroke();
        ctx.strokeStyle=f.color;ctx.lineWidth=5*(1-u)+1;ctx.beginPath();ctx.arc(0,0,(6+u*52)*f.size,0,Math.PI*2);ctx.stroke();
        ctx.strokeStyle=P.DEEP_INK;ctx.lineCap='round';ctx.lineWidth=4;
        for(let k=0;k<12;k++){const a=k*Math.PI/6+.2,r0=(10+u*40)*f.size,r1=(26+u*66)*f.size;ctx.beginPath();ctx.moveTo(Math.cos(a)*r0,Math.sin(a)*r0);ctx.lineTo(Math.cos(a)*r1,Math.sin(a)*r1);ctx.stroke();}
        ctx.restore();
      // Domino captures already animate in the board cache, at their real
      // tile coordinates. Do not render a second, detached square FX.
      }else if(f.kind==='savedRipple'){
        // White-gold SAVED pulse ripple across the rescued tiles.
        ctx.save();ctx.translate(f.x,f.y);
        ctx.globalAlpha=1-u;
        ctx.strokeStyle=f.color;ctx.lineWidth=8*(1-u)+1.5;ctx.beginPath();ctx.arc(0,0,(14+u*86)*f.size,0,Math.PI*2);ctx.stroke();
        ctx.strokeStyle=f.accent;ctx.lineWidth=5*(1-u)+1;ctx.beginPath();ctx.arc(0,0,(6+u*60)*f.size,0,Math.PI*2);ctx.stroke();
        ctx.restore();
      }else if(f.kind==='evoRing'){
        // 0.35s upward cardstock aura ring on the evolving weapon.
        ctx.save();ctx.translate(f.x,f.y-u*40);
        const rx=(f.size*24)*(0.55+u*.75),ry=rx*.42;
        ctx.globalAlpha=Math.min(1,(1-u)*1.5);
        ctx.strokeStyle=f.accent;ctx.lineWidth=6*(1-u)+1.5;ctx.beginPath();ctx.ellipse(0,0,rx,ry,0,0,Math.PI*2);ctx.stroke();
        ctx.strokeStyle=f.color;ctx.lineWidth=4*(1-u)+1;ctx.beginPath();ctx.ellipse(0,20+u*30,rx*.78,ry*.78,0,0,Math.PI*2);ctx.stroke();
        ctx.restore();
      }else if(f.kind==='hijackSnap'){
        // Electric polarity-swap ring when Magnet steals a projectile.
        ctx.save();ctx.translate(f.x,f.y);ctx.rotate(u*2.4);
        ctx.globalAlpha=1-u;
        ctx.strokeStyle=f.color;ctx.lineWidth=5;ctx.beginPath();ctx.arc(0,0,(14+u*30)*f.size,0,Math.PI*2);ctx.stroke();
        ctx.strokeStyle=f.accent;ctx.lineWidth=3;ctx.lineJoin='miter';
        for(let k=0;k<8;k++){const a=k*Math.PI/4;ctx.beginPath();ctx.moveTo(Math.cos(a)*16,Math.sin(a)*16);ctx.lineTo(Math.cos(a+.22)*26,Math.sin(a+.22)*26);ctx.lineTo(Math.cos(a-.14)*38,Math.sin(a-.14)*38);ctx.stroke();}
        ctx.restore();
      }
    }
    ctx.restore();
  }

  private drawTerritoryGrid(ctx: CanvasRenderingContext2D, engine: MatchEngine): void {
    this.grid.draw(ctx,engine);
    if(engine.finished&&this.koAge>=.45)victorySweep(ctx,engine,this.koAge-.45);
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
      const pulse = 0.55 + 0.45 * Math.sin(time * 16);
      ctx.strokeStyle = rgbaHex(P.DAGGER, 0.42 + pulse * 0.35);
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.radius + 13 + pulse * 4, 0, Math.PI * 2);
      ctx.stroke();
    }

    const strength = Math.max(b.telegraphRatio, b.aiLocked ? 0.85 : 0);
    if (strength > 0.02) {
      const dir = b.angle;
      const len = b.radius + 54 + strength * 76;
      const x1 = b.x + Math.cos(dir) * (b.radius + 6);
      const y1 = b.y + Math.sin(dir) * (b.radius + 6);
      const x2 = b.x + Math.cos(dir) * len;
      const y2 = b.y + Math.sin(dir) * len;

      ctx.globalAlpha = Math.min(0.85, 0.28 + strength * 0.55);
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
