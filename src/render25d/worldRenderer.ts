import {SpriteSheetVFXPlayer} from './vfxSpritePlayer';
import { P } from '../theme/palette';
import {CELLS,cellAt} from '../physics/boardGeometry';
import {BoardCache} from './tileAtlas';
import { drawChains,orbitSprites,victorySweep } from './depthRenderer';
import { ARENA, ARENA_GRID, VIEW } from '../config/layout';
import type { ArenaTheme } from '../fighters/types';
import { isKnockoutFinish, type MatchEngine } from '../physics/engine';
import { clamp } from '../physics/rng';
import { ArenaArt } from './arenas';
import { CAMERA_CENTER, Camera } from './camera';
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
    const age=engine.time-30.15;
    if(engine.surgeOrdinal===1&&age>=0&&age<.14){
      ctx.fillStyle="#A85D35";ctx.fillRect(0,0,W,H);
      ctx.translate(0,Math.round(4*(1-age/.14)*Math.cos(age*110)));
    }
    // ONE full-screen blit: wood frame + board + frontline composite.
    this.drawTerritoryGrid(ctx, engine);
    this.boardMs=performance.now()-started;

    // Strict arena clip: no sprite, FX or juice can leak outside the board frame.
    const {boardX,boardY,boardW,boardH}=ARENA_GRID;
    ctx.save();
    ctx.beginPath();ctx.rect(boardX,boardY,boardW,boardH);ctx.clip();
    const outer = engine.arena;
    if(engine.arenaSurge?.kind==='meteor_burst'){
      const u=(time*.7)%1;
      this.vfx.draw(ctx,'shockwave',outer.x+outer.w/2,outer.y+outer.h/2,outer.w*1.35,0,u,P.BURNT_ORANGE,Math.sin(Math.PI*u)*.85);
    }
    this.vfx.drawPool(ctx);
    this.drawTrails(ctx, engine, engine.time);
    this.drawArenaSurge(ctx,engine,time);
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

    // 6. Directional telegraph lines & fighter bodies, sorted by y depth.
    const bodies=this.visible; bodies.length=0; for(const b of engine.bodies)if(b.alive)bodies.push(b);bodies.sort(byHeight);
    for (const b of bodies) this.drawTelegraph(ctx, b, time);
    // Tier-up burst: stepped vector shockwave (no coded rings).
    for (const b of bodies) {
      if (b.tierPulse <= 0) continue;
      const u = clamp(1 - b.tierPulse / 0.4,0,1);
      this.vfx.draw(ctx,'shockwave',b.x,b.y,b.radius*(4+u*6),0,u,b.color,Math.max(0,1-u)*.9);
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
    this.juice.drawWorld(ctx,this.vfx);
    for (const b of bodies) {
      // The weapon pivot belongs to the simulation point. The arena clip
      // trims edge-reaching blades and trails without shifting their anchor.
      drawFighter(ctx,b,time,engine.time===0?time:undefined,this.vfx);
      if(b.kit.wildIs&&b.kit.hitCount)drawText(ctx,String(b.kit.wildRoll),b.x,Math.max(ARENA.y+32,b.y-b.radius*2.55),{size:48*(1+.45*Math.max(0,1-b.actionT/.18)),role:'display',weight:400,fill:P.WARM_PAPER,stroke:P.NIGHT_TEAL_DEEP,strokeWidth:7,shadow:{dx:0,dy:3,color:P.LIGHT_AQUA}});
    }

    ctx.restore();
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
      this.vfx.draw(ctx,'shockwave',o.x,o.y,120+40*(1-left),0,1-left,P.GOLD,.8);
    }
    if(e.overdriveSide!==null)for(const b of e.bodies){
      if(!b.alive||b.side!==e.overdriveSide||b.role!=='primary')continue;
      const u=(time*.9+b.uid*.17)%1;
      this.vfx.draw(ctx,'shockwave',b.x,b.y,b.radius*6.5,0,u,b.color,Math.sin(Math.PI*u)*.8);
    }
  }

  /** Crisp fading 2-segment straight-line bounce trail behind each carrier puck
   * center (current position -> latest wall vertex -> previous vertex), with tiny
   * spark dots on the bounce vertices. Own tiles are never painted. */
  /** Short local motion smear + bounce dust, pre-made flipbooks only.
   * No coded straight-line trails (zero spiderweb). */
  private drawTrails(ctx: CanvasRenderingContext2D, engine: MatchEngine, time: number): void {
    for(const b of engine.bodies){
      if(!b.alive||!b.trail.length)continue;
      const v=b.trail[b.trail.length-1];
      const age=clamp((time-v.t)/.4,0,1);
      if(age<1)this.vfx.draw(ctx,'smoke',v.x,v.y,70+b.radius*1.4,0,age,'',(1-age)*.5);
      const tailLen=Math.min(72,b.baseSpeed*.15);
      this.vfx.draw(ctx,'swing',b.x-Math.cos(b.heading)*tailLen*.45,b.y-Math.sin(b.heading)*tailLen*.45,
        86+tailLen*1.3,b.heading,(time*2.6+b.uid*.13)%1,b.color,b.surgeActive?.5:.28);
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
      if(f.kind==='meteorBurst'){
        this.vfx.draw(ctx,'explosion',f.x,f.y,170*f.size,0,u);
        this.vfx.draw(ctx,'smoke',f.x,f.y,160*f.size,0,u,'',.72);
      }else if(f.kind==='crack'||f.kind==='ring'||f.kind==='clutchBurst'){
        this.vfx.draw(ctx,'shockwave',f.x,f.y,Math.max(100,150*f.size),0,u,f.color);
      }else if(f.kind==='spark'||f.kind==='hijack'||f.kind==='split'||f.kind==='clashStar'){
        this.vfx.draw(ctx,'clash',f.x,f.y,Math.max(68,95*f.size),f.angle||0,u,f.color);
      }else if(f.kind==='imprint'){
        // Fading board imprint: vector cutout, tinted by fighter color.
        this.vfx.draw(ctx,f.accent===P.BADGE_RED?'slash':'shockwave',f.x,f.y,96*f.size,f.angle||0,u,f.color,.55*(1-u));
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
      this.vfx.draw(ctx, 'shockwave', b.x, b.y, b.radius * 4.2, 0, u, P.DAGGER, Math.sin(Math.PI * u) * 0.9);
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
