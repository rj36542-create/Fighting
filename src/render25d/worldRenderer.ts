import {CELLS,cellAt} from '../physics/boardGeometry';
import {BoardCache} from './tileAtlas';
import { drawChains,orbitSprites,victorySweep } from './depthRenderer';
import { ARENA, VIEW } from '../config/layout';
import type { ArenaTheme } from '../fighters/types';
import type { MatchEngine } from '../physics/engine';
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
  particleCount=0;
  private particleBudget=40;
  private useParticle():boolean {if(this.particleBudget<=0)return false;this.particleBudget--;this.particleCount++;return true;}
  private visible:MatchEngine["bodies"]=[];
  readonly grid=new BoardCache();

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
    const W = VIEW.W;
    const H = VIEW.H;
    this.particleCount=this.juice.sparks.length+this.juice.fragments.length+this.juice.confettiPieces.length;this.particleBudget=Math.max(0,40-this.particleCount);

    // Reset to a clean logical transform and clear.
    ctx.save();
    ctx.setTransform(ctx.canvas.width/W,0,0,ctx.canvas.height/H,0,0);
    ctx.fillStyle = '#140d0a';
    ctx.fillRect(0, 0, W, H);
    ctx.restore();

    ctx.save();
    ctx.setTransform(ctx.canvas.width/W,0,0,ctx.canvas.height/H,0,0);
    // Keep the paper frame and all combat effects below the fixed HUD.
    // Draw the full backdrop first, then constrain the camera pass in screen space.
    ctx.beginPath();ctx.rect(0,0,W,ARENA.y);ctx.save();ctx.clip();this.arenaArt.drawBackground(ctx);ctx.restore();
    ctx.beginPath();ctx.rect(0,ARENA.y-17,W,H-ARENA.y+17);ctx.clip();
    this.camera.apply(ctx);
    this.arenaArt.drawBackground(ctx);

    const outer = engine.arena;

    // 2. Square Territory Grid clipped to the arena floor.
    this.drawTerritoryGrid(ctx, engine);
    if(engine.arenaSurge?.kind==='neon_blackout'){
      ctx.save();ctx.fillStyle='rgba(3,5,13,.29)';ctx.fillRect(outer.x,outer.y,outer.w,outer.h);ctx.restore();
      ctx.save();ctx.strokeStyle='#fff';ctx.shadowColor='#9deaff';ctx.lineWidth=4;
      ctx.beginPath();for(let i=0;i<engine.territory.total;i++)for(const edge of engine.territory.cells[i].edges){
        if(edge.neighbor>i&&engine.territory.owners[i]!==engine.territory.owners[edge.neighbor]){ctx.moveTo(edge.a.x,edge.a.y);ctx.lineTo(edge.b.x,edge.b.y);}
      }ctx.stroke();ctx.restore();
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
      ctx.strokeStyle = '#ffffff';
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
      // Keep the handle and blade visible when the simulation point hits a wall.
      const inset=b.isMini?12:b.radius*2.15;
      const x=clamp(b.x,ARENA.x+inset,ARENA.x+ARENA.w-inset);
      const y=clamp(b.y,ARENA.y+inset,ARENA.y+ARENA.h-inset);
      ctx.save();ctx.translate(x-b.x,y-b.y);drawFighter(ctx,b,time);ctx.restore();
      if(b.kit.wildIs&&b.kit.hitCount)drawText(ctx,String(b.kit.wildRoll),x,Math.max(ARENA.y+32,y-b.radius*2.55),{size:48,role:'display',weight:800,fill:'#ffffff',stroke:'#211332',strokeWidth:7,shadow:{dx:0,dy:3,color:'#ad88ff'}});
    }



    ctx.restore();

    // 10. Screen-space flash.
    ctx.save();
    ctx.setTransform(ctx.canvas.width/W,0,0,ctx.canvas.height/H,0,0);
    if(!engine.finished)this.juice.drawScreen(ctx, W, H);
    ctx.restore();
  }

  private drawArenaSurge(ctx:CanvasRenderingContext2D,e:MatchEngine,time:number):void{
    const o=e.frontlineOrb;
    if(o){
      ctx.save();const r=22+3*Math.sin(time*12);
      ctx.fillStyle='#fbb429';ctx.beginPath();ctx.arc(o.x,o.y,r,0,Math.PI*2);ctx.fill();
      ctx.strokeStyle='#fff7df';ctx.lineWidth=3;ctx.beginPath();ctx.arc(o.x,o.y,r,0,Math.PI*2);ctx.stroke();
      ctx.strokeStyle='#ffd65a';ctx.lineWidth=4;ctx.beginPath();ctx.arc(o.x,o.y,r+8,-Math.PI/2,-Math.PI/2+Math.PI*2*clamp((o.expires-e.time)/5,0,1));ctx.stroke();
      ctx.restore();
    }
    if(e.overdriveSide!==null)for(const b of e.bodies){
      if(!b.alive||b.side!==e.overdriveSide||b.role!=='primary')continue;
      ctx.save();ctx.strokeStyle='#ffe4a6';ctx.shadowColor='#ffc83b';ctx.lineWidth=4;ctx.setLineDash([11,9]);ctx.lineDashOffset=-time*48;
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
          const boost=(b.arenaBoost??1)*(b.surgeActive?2:1);
          const alpha=Math.max(0,1-(time-p1.t)/(.22+Math.min(.18,Math.log1p(b.baseSpeed/500)*.08)))*(i/b.trail.length);
          if(alpha<=0.02)continue;
          ctx.globalAlpha=alpha*(boost>1.05?.95:.65);ctx.lineWidth=2+alpha*(6+Math.min(8,Math.log1p(b.baseSpeed/400)*2))*Math.min(1.65,boost);
          ctx.shadowColor=b.color;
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
        const spr = getCachedSprite(spriteUrl('projectiles', 'bat'));
        if (!spr) continue;
        const flap = 0.55 + 0.45 * Math.abs(Math.sin(time * 24));
        const dir = s.angle + Math.sin(time*19+s.uid)*.12;
        const sc = (s.hijacked ? 1.08 : 1) * Math.min(3.2, 1 + (s.mega - 1) * 0.05);
        ctx.save();
        ctx.strokeStyle=s.hijacked?'#989cff':'#dc1649';ctx.lineWidth=3;
        ctx.beginPath();ctx.moveTo(s.x,s.y);ctx.lineTo(s.x-Math.cos(s.angle)*18,s.y-Math.sin(s.angle)*18);ctx.stroke();
        ctx.globalCompositeOperation='source-over';ctx.translate(s.x,s.y);ctx.rotate(dir+Math.PI/2);
        ctx.scale(sc * flap, sc);
        if(s.mega>1||s.hijacked){ctx.shadowColor=s.color;}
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
        ctx.strokeStyle='#ffd15a';ctx.lineWidth=4;ctx.beginPath();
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
        ctx.strokeStyle=f.color;ctx.lineWidth=4;ctx.stroke();
      }else if(f.kind==='spark'&&this.useParticle()){
        ctx.save();ctx.translate(f.x,f.y);ctx.rotate(7*u);
        ctx.fillStyle=f.accent;ctx.beginPath();ctx.moveTo(-5,5);ctx.lineTo(7,1);ctx.lineTo(0,-8);ctx.fill();ctx.restore();
      }
    }
    ctx.restore();
  }

  private drawTerritoryGrid(ctx: CanvasRenderingContext2D, engine: MatchEngine): void {
    this.grid.draw(ctx,engine);
    if(engine.finished)victorySweep(ctx,engine,this.koAge);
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
      ctx.strokeStyle = rgbaHex('#38bdf8', 0.42 + pulse * 0.35);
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
      ctx.strokeStyle = b.aiLocked ? '#38bdf8' : b.accent;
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
      ctx.fillStyle = b.aiLocked ? '#38bdf8' : '#ffcf3f';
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
