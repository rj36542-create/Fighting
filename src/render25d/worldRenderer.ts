import { VIEW } from '../config/layout';
import type { ArenaTheme } from '../fighters/types';
import type { MatchEngine } from '../physics/engine';
import { clamp } from '../physics/rng';
import { ArenaArt } from './arenas';
import { CAMERA_CENTER, Camera } from './camera';
import { JuiceSystem } from './juice';
import { drawBeam, drawCrate, drawFighter, drawPillar, drawProjectile } from './spriteStack';
import { FLIP_TIME } from '../physics/territory';
import { drawPowerTile, rgbaHex, shadeHex } from './territoryTiles';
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
 * Full 2.5D battle pass: cached tabletop arena → 224-cell Voronoi territory grid →
 * power tiles & hazards → pillars → fighters & telegraphs → projectiles → beams → juice.
 */
export class WorldRenderer {
  readonly camera = new Camera();
  readonly juice: JuiceSystem;
  readonly arenaArt: ArenaArt;
  readonly theme: ArenaTheme;
  private readonly seed: number;
  private boardPaths: Path2D[] | null = null;
  particleCount=0;
  private particleBudget=60;
  private useParticle():boolean {if(this.particleBudget<=0)return false;this.particleBudget--;this.particleCount++;return true;}
  private boardLayer:HTMLCanvasElement|null=null;
  private boardTileKeys:Uint8Array|null=null;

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
    this.particleCount=this.juice.sparks.length;this.particleBudget=Math.max(0,60-this.particleCount);

    // Reset to a clean logical transform and clear.
    ctx.save();
    ctx.setTransform(ctx.canvas.width/W,0,0,ctx.canvas.height/H,0,0);
    ctx.fillStyle = '#140d0a';
    ctx.fillRect(0, 0, W, H);
    ctx.restore();

    ctx.save();
    ctx.setTransform(ctx.canvas.width/W,0,0,ctx.canvas.height/H,0,0);
    this.camera.apply(ctx);

    // 1. Cached table + arena floor.
    this.arenaArt.drawBackground(ctx);

    const outer = engine.arena;

    // 2. Voronoi Territory Grid clipped to the arena floor.
    this.drawTerritoryGrid(ctx, engine, time);
    if(engine.arenaSurge?.kind==='neon_blackout'){
      ctx.save();ctx.fillStyle='rgba(3,5,13,.64)';ctx.fillRect(outer.x,outer.y,outer.w,outer.h);ctx.restore();
      ctx.save();ctx.strokeStyle='#fff';ctx.shadowColor='#9deaff';ctx.shadowBlur=11;ctx.lineWidth=4;
      ctx.beginPath();for(let i=0;i<engine.territory.total;i++)for(const edge of engine.territory.cells[i].edges){
        if(edge.neighbor>i&&engine.territory.owners[i]!==engine.territory.owners[edge.neighbor]){ctx.moveTo(edge.a.x,edge.a.y);ctx.lineTo(edge.b.x,edge.b.y);}
      }ctx.stroke();ctx.restore();
    }
    this.drawTrails(ctx, engine, time);
    this.drawArenaSurge(ctx,engine,time);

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
    const bodies = engine.bodies.filter((b) => b.alive).sort((p, q) => p.y - q.y);
    for (const b of bodies) this.drawTelegraph(ctx, b, time);
    // Tier-up radial ring on each fighter (replaces the giant POWER DOUBLED banner).
    for (const b of bodies) {
      if (b.tierPulse <= 0) continue;
      const u = 1 - b.tierPulse / 0.5;
      const r = b.radius * b.sizeMult * (1.1 + u * 1.9);
      ctx.save();
      ctx.globalAlpha = Math.max(0, 1 - u) * 0.9;
      ctx.strokeStyle = '#ffcf3f';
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
    for (const b of bodies) {
      drawFighter(ctx,b,time);
      if(b.kit.wildIs)drawText(ctx,String(b.kit.wildRoll),b.x,b.y,{size:27,role:'mono',weight:800,fill:'#ffffff',stroke:'#10121c',strokeWidth:5,shadow:null});
    }

    // 7. Projectiles (arrows, homing boomerangs).
    for (const p of engine.projectiles) drawProjectile(ctx, p, time);

    // 8. Laser beams (additive).
    for (const beam of engine.beams) drawBeam(ctx, beam);

    // 8a. Summons: blood bats, arrows, return glaives, blood orbs.
    this.drawSummons(ctx, engine, time);

    // 8b. 60 FPS weapon motion FX: slash smears, muzzle flashes, beam sparks, shield arcs.
    this.drawWeaponFx(ctx, engine, time);

    // 9. World-space juice (rings, shards, sparks, floating numbers).
    this.juice.drawWorld(ctx);

    ctx.restore();

    // 10. Screen-space flash.
    ctx.save();
    ctx.setTransform(ctx.canvas.width/W,0,0,ctx.canvas.height/H,0,0);
    this.juice.drawScreen(ctx, W, H);
    ctx.restore();
  }

  private drawArenaSurge(ctx:CanvasRenderingContext2D,e:MatchEngine,time:number):void{
    const o=e.frontlineOrb;
    if(o){
      ctx.save();const r=22+3*Math.sin(time*12);
      const glow=ctx.createRadialGradient(o.x,o.y,1,o.x,o.y,r*2.3);
      glow.addColorStop(0,'#fff');glow.addColorStop(.3,'#ffecae');glow.addColorStop(.55,'#ffc83b');glow.addColorStop(1,'rgba(255,188,46,0)');
      ctx.fillStyle=glow;ctx.beginPath();ctx.arc(o.x,o.y,r*2.3,0,Math.PI*2);ctx.fill();
      ctx.strokeStyle='#fff7df';ctx.lineWidth=3;ctx.beginPath();ctx.arc(o.x,o.y,r,0,Math.PI*2);ctx.stroke();
      ctx.strokeStyle='#ffd65a';ctx.lineWidth=4;ctx.beginPath();ctx.arc(o.x,o.y,r+8,-Math.PI/2,-Math.PI/2+Math.PI*2*clamp((o.expires-e.time)/5,0,1));ctx.stroke();
      ctx.restore();
    }
    if(e.overdriveSide!==null)for(const b of e.bodies){
      if(!b.alive||b.side!==e.overdriveSide||b.role!=='primary')continue;
      ctx.save();ctx.strokeStyle='#ffe4a6';ctx.shadowColor='#ffc83b';ctx.shadowBlur=15;ctx.lineWidth=4;ctx.setLineDash([11,9]);ctx.lineDashOffset=-time*48;
      ctx.beginPath();ctx.arc(b.x,b.y,b.radius*1.5+5*Math.sin(time*8),0,Math.PI*2);ctx.stroke();ctx.restore();
    }
  }

  /** Clean geometric neon bounce trail behind each fighter (own tiles are never painted). */
  private drawTrails(ctx: CanvasRenderingContext2D, engine: MatchEngine, time: number): void {
    const t=engine.territory;
    for(let side=0;side<engine.sideCount;side++){
      ctx.save();
      const clip=new Path2D();
      for(let i=0;i<t.total;i++)if(t.owners[i]===side && this.boardPaths)clip.addPath(this.boardPaths[i]);
      ctx.clip(clip);
      ctx.lineCap='round';ctx.lineJoin='round';ctx.shadowBlur=0;
      for(const b of engine.bodies){
        if(!b.alive||b.side!==side||b.trail.length<2)continue;
        ctx.strokeStyle=b.color;
        for(let i=1;i<b.trail.length;i++){
          const p0=b.trail[i-1],p1=b.trail[i];
          const boost=b.arenaBoost??1;
          const alpha=Math.max(0,1-(time-p1.t)/(0.34+Math.log1p(b.baseSpeed/400)*.22+(boost-1)*.25))*(i/b.trail.length);
          if(alpha<=0.02)continue;
          ctx.globalAlpha=alpha*(boost>1.05?.95:.65);ctx.lineWidth=3+alpha*(7+Math.log1p(b.baseSpeed/400)*2)*boost;
          ctx.shadowColor=b.color;ctx.shadowBlur=boost>1.05?12:0;
          ctx.beginPath();ctx.moveTo(p0.x,p0.y);ctx.lineTo(p1.x,p1.y);ctx.stroke();
        }
      }
      ctx.restore();
    }
  }

  /** Animated summons: flapping blood bats, streaking arrows, ribbon-trailed glaives, blood orbs. */
  private drawSummons(ctx: CanvasRenderingContext2D, engine: MatchEngine, time: number): void {
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const s of engine.summons) {
      if (s.kind === 'bat') {
        const spr = getCachedSprite(spriteUrl('projectiles', 'bat'));
        if (!spr) continue;
        const flap = 0.52 + 0.48 * Math.abs(Math.sin(time * 26 + s.uid * 1.3));
        const dir = s.angle + Math.sin(time*19+s.uid)*.12;
        const sc = (s.hijacked ? 1.08 : 1) * Math.min(3.2, 1 + (s.mega - 1) * 0.05);
        ctx.save();
        ctx.translate(s.x, s.y);
        ctx.rotate(dir + Math.PI / 2);
        ctx.scale(sc * flap, sc);
        if(s.mega>1||s.hijacked){ctx.shadowColor=s.color;ctx.shadowBlur=12;}
        ctx.drawImage(spr,-25,-25,50,50);
        ctx.restore();
      } else if (s.kind === 'arrow') {
        const spr = getCachedSprite(spriteUrl('projectiles', 'arrow'));
        const dir = Math.atan2(s.vy, s.vx);
        const msc = Math.min(2.8, 1 + (s.mega - 1) * 0.07);
        ctx.save();
        ctx.translate(s.x, s.y);
        ctx.rotate(dir);
        const g = ctx.createLinearGradient(-64 * msc, 0, 8 * msc, 0);
        g.addColorStop(0, 'rgba(251,191,36,0)');
        g.addColorStop(1, s.color);
        ctx.globalAlpha = 0.85;
        ctx.strokeStyle = g;
        ctx.lineWidth = 6;
        ctx.beginPath(); ctx.moveTo(-64 * msc, 0); ctx.lineTo(4, 0); ctx.stroke();
        ctx.globalAlpha = 1;
        if (spr) {
          ctx.rotate(Math.PI / 2);
          const size = 52 * msc;
          ctx.drawImage(spr, -size / 2, -size / 2, size, size);
        }
        ctx.restore();
      } else if (s.kind === 'glaive') {
        const spr = getCachedSprite(spriteUrl('projectiles', 'glaive'));
        const cxp = s.cpx, cyp = s.cpy;
        const steps = 14;
        ctx.save();
        ctx.globalAlpha = 0.75;
        for (let pass = 0; pass < 2; pass++) {
          ctx.strokeStyle = pass === 0 ? s.color : '#ffffff';
          ctx.lineWidth = pass === 0 ? 7 : 2;
          ctx.beginPath();
          for (let k = 0; k <= steps; k++) {
            const tt = Math.max(0, (s.state === 'out' ? s.t / Math.max(0.01, s.dur) : 1) - (steps - k) * 0.035);
            if (tt < 0 || s.state === 'back') continue;
            const inv = 1 - tt;
            const px = inv * inv * s.sx + 2 * inv * tt * cxp + tt * tt * s.tx;
            const py = inv * inv * s.sy + 2 * inv * tt * cyp + tt * tt * s.ty;
            if (k === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
          }
          if (s.state === 'back') {
            ctx.moveTo(s.x, s.y);
            ctx.lineTo(s.x - s.vx * 0.09, s.y - s.vy * 0.09);
          }
          ctx.stroke();
        }
        ctx.restore();
        ctx.save();
        ctx.translate(s.x, s.y);
        ctx.rotate(s.angle+s.spin);
        const gsc = Math.min(2.8, 1 + (s.mega - 1) * 0.07);
        if (spr) {
          const size = 54 * gsc;
          ctx.drawImage(spr, -size / 2, -size / 2, size, size);
        } else {
          ctx.fillStyle = s.color;
          ctx.beginPath(); ctx.arc(0, 0, 19, -1.15, 1.15); ctx.fill();
        }
        ctx.restore();
      } else if (s.kind === 'orb') {
        const inv = 1 - clamp(s.t / Math.max(0.01, s.dur), 0, 1);
        const px = inv * inv * s.sx + 2 * inv * (1 - inv) * s.cpx + (1 - inv) * (1 - inv) * s.tx;
        const py = inv * inv * s.sy + 2 * inv * (1 - inv) * s.cpy + (1 - inv) * (1 - inv) * s.ty;
        const spr = getCachedSprite(spriteUrl('projectiles', 'orb'));
        ctx.save();
        if (spr) {
          const size = 38 * Math.min(2.8, 1 + (s.mega - 1) * 0.07);
          ctx.globalAlpha = 0.95;
          const pulse = 1 + 0.08 * Math.sin(time * 18 + s.uid);
          ctx.translate(px, py);
          ctx.scale(pulse, pulse);
          ctx.drawImage(spr, -size / 2, -size / 2, size, size);
        } else {
          ctx.globalAlpha = 0.9;
          const g = ctx.createRadialGradient(px, py, 1, px, py, 13);
          g.addColorStop(0, '#ffffff'); g.addColorStop(0.45, s.color); g.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.fillStyle = g;
          ctx.beginPath(); ctx.arc(px, py, 13, 0, 6.283); ctx.fill();
        }
        ctx.restore();
      }
    }
    ctx.restore();
  }

  /** 60 FPS weapon action FX driven by engine.fx (wind-ups, slams, slashes, waves, arcs). */
  private drawWeaponFx(ctx: CanvasRenderingContext2D, engine: MatchEngine, time: number): void {
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const f of engine.fx) {
      const pre = f.t < f.delay;
      const u = clamp((f.t - f.delay) / Math.max(0.001, f.life - f.delay), 0, 1);
      const fade = Math.max(0, 1 - u);
      const S = Math.min(f.size, 7); // cosmetic footprint only, actual capture/power unchanged
      switch (f.kind) {
        case 'slam': {
          if (pre) {
            // Wind-up: warhammer rises high above the impact point, tilting back, glowing hotter.
            const wu = clamp(f.t / Math.max(0.001, f.delay), 0, 1);
            ctx.save();
            ctx.translate(f.x - Math.cos(f.angle) * 18 * wu, f.y - (12 + 58 * wu) * S);
            ctx.rotate(f.angle - 1.05 * (1 - wu));
            ctx.shadowColor = '#ffb020';
            ctx.shadowBlur = 0;
            ctx.fillStyle = '#4a2c17';
            ctx.strokeStyle = '#2a160b';
            ctx.lineWidth = 3;
            ctx.beginPath(); ctx.roundRect(-5 * S, -16 * S, 10 * S, 64 * S, 4 * S); ctx.fill(); ctx.stroke();
            const hg = ctx.createLinearGradient(-24 * S, -48 * S, 24 * S, -12 * S);
            hg.addColorStop(0, '#fff3c4');
            hg.addColorStop(0.45, '#f59e0b');
            hg.addColorStop(1, '#7c2d12');
            ctx.fillStyle = hg;
            ctx.beginPath(); ctx.roundRect(-24 * S, -50 * S, 48 * S, 32 * S, 8 * S); ctx.fill(); ctx.stroke();
            ctx.fillStyle = `rgba(255,236,179,${0.5 + 0.5 * wu})`;
            ctx.beginPath(); ctx.roundRect(-18 * S, -46 * S, 14 * S, 8 * S, 4 * S); ctx.fill();
            ctx.restore();
            // Growing bullseye on the impact point.
            ctx.globalAlpha = 0.35 + 0.55 * wu;
            ctx.strokeStyle = '#ffb020';
            ctx.lineWidth = 3;
            ctx.beginPath(); ctx.arc(f.x, f.y, 14 + 20 * (1 - wu), 0, 6.283); ctx.stroke();
          } else {
            const e = 1 - fade * fade;
            const R = (26 + 130 * e) * Math.max(0.8, S);
            // Molten flash core.
            const g = ctx.createRadialGradient(f.x, f.y, 2, f.x, f.y, R * 0.7);
            g.addColorStop(0, `rgba(255,255,255,${0.95 * fade})`);
            g.addColorStop(0.35, `rgba(255,176,32,${0.8 * fade})`);
            g.addColorStop(1, 'rgba(255,90,0,0)');
            ctx.globalAlpha = 1;
            ctx.fillStyle = g;
            ctx.beginPath(); ctx.arc(f.x, f.y, R * 0.7, 0, 6.283); ctx.fill();
            // Expanding shockwave ring (double).
            ctx.globalAlpha = 0.9 * fade;
            ctx.strokeStyle = f.accent;
            ctx.lineWidth = 11 * fade * Math.max(0.8, S);
            ctx.beginPath(); ctx.arc(f.x, f.y, R, 0, 6.283); ctx.stroke();
            ctx.globalAlpha = fade;
            ctx.strokeStyle = '#ffffff';
            ctx.lineWidth = 3.5;
            ctx.beginPath(); ctx.arc(f.x, f.y, R * 0.86, 0, 6.283); ctx.stroke();
            // Impact spikes.
            ctx.strokeStyle = '#ffe08a';
            ctx.lineWidth = 4;
            for (let k = 0; k < 8; k++) {
              const a = f.angle + (k * Math.PI) / 4;
              const r0 = R * 0.55;
              const r1 = R * (0.95 + (k % 2) * 0.2);
              ctx.beginPath();
              ctx.moveTo(f.x + Math.cos(a) * r0, f.y + Math.sin(a) * r0);
              ctx.lineTo(f.x + Math.cos(a) * r1, f.y + Math.sin(a) * r1);
              ctx.stroke();
            }
          }
          break;
        }
        case 'crack': {
          // Molten orange-gold ground cracks radiating from the impact.
          const grow = Math.min(1, f.t / Math.max(0.001, f.life * 0.55));
          ctx.globalAlpha = fade;
          ctx.shadowColor = '#ff8a00';
          ctx.shadowBlur = 0;
          const R = 26 * S * grow;
          for (let k = 0; k < 9; k++) {
            const a = f.angle + (k * Math.PI * 2) / 9 + Math.sin(k * 7.3) * 0.22;
            ctx.strokeStyle = k % 2 === 0 ? '#ffd166' : '#ff8a00';
            ctx.lineWidth = 4.2 - k * 0.22;
            ctx.beginPath();
            ctx.moveTo(f.x, f.y);
            let px = f.x, py = f.y;
            for (let seg = 1; seg <= 3; seg++) {
              const rr = (R * seg) / 3;
              const wob = ((k * 13 + seg * 29) % 9 - 4) * 3.2 * grow;
              px = f.x + Math.cos(a) * rr + Math.cos(a + 1.57) * wob;
              py = f.y + Math.sin(a) * rr + Math.sin(a + 1.57) * wob;
              ctx.lineTo(px, py);
            }
            ctx.stroke();
          }
          ctx.globalAlpha = fade * 0.9;
          ctx.strokeStyle = '#fff7cc';
          ctx.lineWidth = 2;
          ctx.beginPath(); ctx.arc(f.x, f.y, 10 + 8 * grow, 0, 6.283); ctx.stroke();
          break;
        }
        case 'ring': {
          const e = 1 - fade * fade;
          const R = (10 + 74 * S * e);
          ctx.globalAlpha = 0.85 * fade;
          ctx.strokeStyle = f.color;
          ctx.lineWidth = 8 * fade * Math.min(1.4, S) + 1.5;
          ctx.beginPath(); ctx.arc(f.x, f.y, R, 0, 6.283); ctx.stroke();
          ctx.globalAlpha = fade;
          ctx.strokeStyle = f.accent;
          ctx.lineWidth = 2.6;
          ctx.beginPath(); ctx.arc(f.x, f.y, R * 0.82, 0, 6.283); ctx.stroke();
          break;
        }
        case 'scythe': {
          // Curved crimson scythe smear across the border.
          const e = Math.min(1, f.t / Math.max(0.001, f.life * 0.5));
          const R = 44 * S;
          const a0 = f.angle - 1.75;
          const a1 = f.angle + 0.85;
          const head = a0 + (a1 - a0) * e;
          const tail = a0 + (a1 - a0) * Math.max(0, e - 0.55);
          ctx.globalAlpha = 0.9 * fade;
          const lg = ctx.createLinearGradient(f.x + Math.cos(tail) * R, f.y + Math.sin(tail) * R, f.x + Math.cos(head) * R, f.y + Math.sin(head) * R);
          lg.addColorStop(0, 'rgba(255,60,60,0)');
          lg.addColorStop(1, f.accent);
          ctx.strokeStyle = lg;
          ctx.lineWidth = 15 * S;
          ctx.beginPath(); ctx.arc(f.x, f.y, R, tail, head); ctx.stroke();
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 3;
          ctx.beginPath(); ctx.arc(f.x, f.y, R * 0.9, tail, head); ctx.stroke();
          // Blood droplets flung off the tip.
          ctx.fillStyle = f.color;
          for (let k = 0; k < 4 && this.useParticle(); k++) {
            const aa = head + 0.25 + k * 0.16;
            const rr = R * (1.05 + k * 0.12) * (0.7 + 0.3 * e);
            ctx.globalAlpha = fade * (0.8 - k * 0.12);
            ctx.beginPath(); ctx.arc(f.x + Math.cos(aa) * rr, f.y + Math.sin(aa) * rr, 4.5 - k * 0.7, 0, 6.283); ctx.fill();
          }
          break;
        }
        case 'cleave': {
          const e=Math.min(1,f.t/Math.max(.001,f.life*.55));
          const cellSize=Math.max(engine.territory.tileW,engine.territory.tileH);
          const len=cellSize*f.value*e,wide=cellSize*1.25;
          ctx.translate(f.x,f.y);ctx.rotate(f.angle);
          ctx.globalAlpha=.5*fade;ctx.fillStyle=f.color;
          ctx.beginPath();ctx.moveTo(0,-wide);ctx.quadraticCurveTo(len*.72,-wide*1.25,len,0);
          ctx.quadraticCurveTo(len*.72,wide*1.25,0,wide);ctx.quadraticCurveTo(len*.33,0,0,-wide);ctx.fill();
          ctx.globalAlpha=.95*fade;ctx.strokeStyle='#ffbbc2';ctx.shadowColor=f.color;ctx.shadowBlur=14;ctx.lineWidth=7;
          ctx.beginPath();ctx.moveTo(0,-wide);ctx.quadraticCurveTo(len*.72,-wide*1.25,len,0);ctx.quadraticCurveTo(len*.72,wide*1.25,0,wide);ctx.stroke();
          break;
        }
        case 'beamCharge': {
          // Converging charge rings on the emitter, then a flash.
          const e = clamp(f.t / Math.max(0.001, f.life), 0, 1);
          const R = 42 * (1 - e) + 8;
          ctx.globalAlpha = 0.9;
          for (let k = 0; k < 3; k++) {
            ctx.strokeStyle = k === 1 ? '#ffffff' : f.color;
            ctx.lineWidth = 4;
            ctx.beginPath(); ctx.arc(f.x, f.y, Math.max(2, R - k * 9), 0, 6.283); ctx.stroke();
          }
          ctx.fillStyle = `rgba(255,255,255,${0.35 + 0.6 * e})`;
          if(this.useParticle()){ctx.beginPath(); ctx.arc(f.x, f.y, 4 + 7 * e, 0, 6.283); ctx.fill();}
          break;
        }
        case 'muzzle': {
          const e = 1 - fade;
          const R = (16 + 34 * e) * S;
          const a = f.angle;
          ctx.globalAlpha = fade;
          const g = ctx.createRadialGradient(f.x, f.y, 1, f.x, f.y, R);
          g.addColorStop(0, '#ffffff'); g.addColorStop(0.45, f.color); g.addColorStop(1, 'rgba(255,255,255,0)');
          ctx.fillStyle = g;
          ctx.beginPath(); ctx.arc(f.x, f.y, R, 0, 6.283); ctx.fill();
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 3.5;
          for (let k = -2; k <= 2; k++) {
            const aa = a + k * 0.3;
            ctx.beginPath();
            ctx.moveTo(f.x + Math.cos(aa) * 8, f.y + Math.sin(aa) * 8);
            ctx.lineTo(f.x + Math.cos(aa) * R * (1.25 - Math.abs(k) * 0.15), f.y + Math.sin(aa) * R * (1.25 - Math.abs(k) * 0.15));
            ctx.stroke();
          }
          break;
        }
        case 'split': {
          const e = 1 - fade;
          const R = (8 + 46 * e) * S;
          ctx.globalAlpha = 0.9 * fade;
          ctx.fillStyle = f.color;
          ctx.globalAlpha = 0.35 * fade;
          ctx.beginPath(); ctx.arc(f.x, f.y, R * 0.7, 0, 6.283); ctx.fill();
          ctx.globalAlpha = 0.95 * fade;
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 5;
          ctx.beginPath(); ctx.arc(f.x, f.y, R, 0, 6.283); ctx.stroke();
          ctx.strokeStyle = f.color;
          ctx.lineWidth = 10 * fade;
          ctx.beginPath(); ctx.arc(f.x, f.y, R * 1.15, 0, 6.283); ctx.stroke();
          // Two daughter cells pinching apart.
          const sep = 14 * e * S;
          for (const sgn of [-1, 1]) {
            if(!this.useParticle())break;
            ctx.fillStyle = f.color;
            ctx.globalAlpha = 0.85 * fade;
            ctx.beginPath(); ctx.ellipse(f.x + sgn * sep, f.y - sep * 0.4, 11 * e, 9 * e, sgn * 0.4, 0, 6.283); ctx.fill();
            ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2.5;
            ctx.beginPath(); ctx.arc(f.x + sgn * sep - 3 * sgn, f.y - sep * 0.4 - 3, 2.6, 0, 6.283); ctx.stroke();
          }
          break;
        }
        case 'gong': {
          const e = 1 - fade;
          const R = 24 + 72 * e;
          ctx.save();
          ctx.translate(f.x, f.y);
          ctx.rotate(f.angle);
          ctx.globalAlpha = fade;
          ctx.strokeStyle = f.color;
          ctx.shadowColor = f.color;
          ctx.shadowBlur = 0;
          ctx.lineWidth = 6;
          ctx.beginPath();
          for (let k = 0; k <= 6; k++) {
            const a = (k * Math.PI) / 3;
            const px = Math.cos(a) * R, py = Math.sin(a) * R * 0.8;
            if (k === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
          }
          ctx.closePath(); ctx.stroke();
          ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2.5;
          ctx.beginPath();
          for (let k = 0; k <= 6; k++) {
            const a = (k * Math.PI) / 3;
            const px = Math.cos(a) * R * 0.55, py = Math.sin(a) * R * 0.55 * 0.8;
            if (k === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
          }
          ctx.closePath(); ctx.stroke();
          ctx.restore();
          break;
        }
        case 'shieldWave': {
          // Wide glowing cyan hex energy wall shoved across the frontline.
          const e = 1 - fade;
          const reach = 28 + 78 * e;
          const dx = Math.cos(f.angle), dy = Math.sin(f.angle);
          const nx = -dy, ny = dx;
          const span = 4.2; // half-width in tiles
          const tw = engine.territory.tileW;
          const half = tw * span;
          const segs = 9;
          ctx.save();
          ctx.globalAlpha = 0.9 * fade;
          ctx.strokeStyle = f.color;
          ctx.shadowColor = f.color;
          ctx.shadowBlur = 0;
          ctx.lineWidth = 10 * fade + 3;
          ctx.beginPath();
          for (let k = 0; k <= segs; k++) {
            const off = -half + (2 * half * k) / segs;
            const bulge = (1 - Math.pow((off / half), 2)) * reach * 0.4;
            const px = f.x + nx * off + dx * (reach + bulge);
            const py = f.y + ny * off + dy * (reach + bulge);
            if (k === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
          }
          ctx.stroke();
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 3;
          ctx.stroke();
          // Hexagon cells along the wall.
          ctx.fillStyle = 'rgba(103,232,249,0.28)';
          ctx.lineWidth = 2;
          for (let k = 0; k < segs; k++) {
            const off = -half + (2 * half * (k + 0.5)) / segs;
            const bulge = (1 - Math.pow((off / half), 2)) * reach * 0.4;
            const px = f.x + nx * off + dx * (reach + bulge);
            const py = f.y + ny * off + dy * (reach + bulge);
            ctx.beginPath();
            for (let h = 0; h <= 6; h++) {
              const a = f.angle + (h * Math.PI) / 3;
              const hx = px + Math.cos(a) * 13, hy = py + Math.sin(a) * 13;
              if (h === 0) ctx.moveTo(hx, hy); else ctx.lineTo(hx, hy);
            }
            ctx.closePath(); ctx.fill(); ctx.stroke();
          }
          ctx.restore();
          break;
        }
        case 'venom': {
          // Emerald acid splash: droplets arc outward + bubbling pool.
          const e = 1 - fade;
          const R = (28 + 16 * S) * e;
          ctx.globalAlpha = 0.55 * fade;
          const g = ctx.createRadialGradient(f.x, f.y, 2, f.x, f.y, R);
          g.addColorStop(0, 'rgba(190,242,100,0.8)');
          g.addColorStop(1, 'rgba(132,204,22,0)');
          ctx.fillStyle = g;
          ctx.beginPath(); ctx.arc(f.x, f.y, R, 0, 6.283); ctx.fill();
          for (let k = 0; k < 9 && this.useParticle(); k++) {
            const a = f.angle + (k - 4) * 0.35 + Math.sin(k * 9.1) * 0.1;
            const rr = (14 + 46 * e) * S * (0.7 + (k % 3) * 0.18);
            const px = f.x + Math.cos(a) * rr;
            const py = f.y + Math.sin(a) * rr - Math.sin(e * Math.PI) * 14;
            ctx.globalAlpha = fade * 0.95;
            ctx.fillStyle = k % 2 === 0 ? '#bef264' : '#65a30d';
            ctx.beginPath(); ctx.arc(px, py, 5.5 - (k % 3) * 1.1, 0, 6.283); ctx.fill();
          }
          // Bubble rings.
          ctx.strokeStyle = '#ecfccb'; ctx.lineWidth = 2;
          ctx.globalAlpha = 0.7 * fade;
          for (let k = 0; k < 3; k++) {
            const rr = 10 + ((k + e * 2) % 3) * 12;
            ctx.beginPath(); ctx.arc(f.x + (k - 1) * 10, f.y + (k - 1) * 5, rr, 0, 6.283); ctx.stroke();
          }
          break;
        }
        case 'flurry': {
          // Blistering 0.2 s crisscross of twin-blade mini-slashes.
          const count = Math.max(2, Math.min(10, f.value || 4));
          const e = 1 - fade;
          ctx.globalAlpha = 0.95 * fade;
          for (let k = 0; k < count; k++) {
            const ang = f.angle + (k % 2 === 0 ? 1 : -1) * (0.5 + (k % 3) * 0.3) + k * 0.12;
            const len = 30 + (k % 3) * 15;
            const ox = f.x + Math.cos(k * 2.3) * 20 * f.size * (0.5 + e);
            const oy = f.y + Math.sin(k * 2.3) * 20 * f.size * (0.5 + e);
            const dx = Math.cos(ang) * len, dy = Math.sin(ang) * len;
            ctx.strokeStyle = k % 3 === 0 ? '#ffffff' : '#67e8f9';
            ctx.lineWidth = k % 3 === 0 ? 3 : 6.5 * fade + 1;
            ctx.shadowColor = '#22d3ee';
            ctx.shadowBlur = 0;
            ctx.beginPath(); ctx.moveTo(ox - dx, oy - dy); ctx.lineTo(ox + dx, oy + dy); ctx.stroke();
          }
          ctx.restore();
          ctx.save();
          break;
        }
        case 'lightning': {
          // Jagged blue-and-red lightning arc from fighter to impact (or radial rip).
          ctx.globalAlpha = 0.95 * fade;
          const bolts = 2;
          const fromX = f.x, fromY = f.y;
          const rip = Math.hypot(f.tx - f.x, f.ty - f.y) < 2;
          for (let b = 0; b < bolts; b++) {
            ctx.strokeStyle = b === 0 ? f.color : f.accent;
            ctx.shadowColor = b === 0 ? f.color : f.accent;
            ctx.shadowBlur = 0;
            ctx.lineWidth = b === 0 ? 6.5 : 3;
            const segs = rip ? 8 : 7;
            ctx.beginPath();
            for (let k = 0; k <= segs; k++) {
              const tt = k / segs;
              let px: number, py: number;
              if (rip) {
                const a = (k / segs) * Math.PI * 2 + f.uid * 0.7 + b * 0.5;
                const rr = 26 + 12 * Math.max(1, f.value) * (0.75 + (k % 2) * 0.3);
                px = fromX + Math.cos(a) * rr;
                py = fromY + Math.sin(a) * rr;
              } else {
                const jitter = k === 0 || k === segs ? 0 : (Math.sin(k * 19.7 + f.uid * 3.1 + b * 5.3 + time * 40) * 22 * (0.4 + 0.6 * (1 - fade)));
                px = fromX + (f.tx - fromX) * tt - (f.ty - fromY) * 0.001 * jitter + (f.tx - fromX) * 0.0 + jitter * -(f.ty - fromY) / (Math.hypot(f.tx - fromX, f.ty - fromY) || 1);
                py = fromY + (f.ty - fromY) * tt + jitter * (f.tx - fromX) / (Math.hypot(f.tx - fromX, f.ty - fromY) || 1);
              }
              if (k === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
            }
            ctx.stroke();
          }
          ctx.fillStyle = '#ffffff';
          if(this.useParticle()){ctx.beginPath(); ctx.arc(f.tx, f.ty, 6 * fade + 2, 0, 6.283); ctx.fill();}
          break;
        }
        case 'hijack': {
          const e = 1 - fade;
          const R = 20 + 44 * e;
          ctx.globalAlpha = 0.9 * fade;
          ctx.strokeStyle = f.color;
          ctx.shadowColor = f.color;
          ctx.shadowBlur = 0;
          ctx.lineWidth = 6 * fade + 2;
          ctx.beginPath(); ctx.arc(f.x, f.y, R, 0, 6.283); ctx.stroke();
          ctx.strokeStyle = f.accent; ctx.lineWidth = 2.5;
          for (let k = 0; k < 3; k++) {
            const a = k * 2.1 + e * 2.4;
            ctx.beginPath();
            ctx.moveTo(f.x + Math.cos(a) * 8, f.y + Math.sin(a) * 8);
            ctx.lineTo(f.x + Math.cos(a + 0.5) * R * 0.6, f.y + Math.sin(a + 0.5) * R * 0.6);
            ctx.lineTo(f.x + Math.cos(a + 0.35) * R, f.y + Math.sin(a + 0.35) * R);
            ctx.stroke();
          }
          break;
        }
        case 'arrowFire': {
          const count = Math.max(1, Math.min(12, f.value || 1));
          const spread = Math.min(1.5, 0.22 * count);
          ctx.globalAlpha = 0.95 * fade;
          for (let k = 0; k < count; k++) {
            const off = count === 1 ? 0 : -spread + (2 * spread * k) / (count - 1);
            const a = f.angle + off;
            const r0 = 10, r1 = (20 + 26 * (1 - fade) + (k % 2) * 4) * S;
            ctx.strokeStyle = k % 2 === 0 ? '#fff7cc' : f.color;
            ctx.lineWidth = 4;
            ctx.shadowColor = f.color;
            ctx.shadowBlur = 0;
            ctx.beginPath();
            ctx.moveTo(f.x + Math.cos(a) * r0, f.y + Math.sin(a) * r0);
            ctx.lineTo(f.x + Math.cos(a) * r1, f.y + Math.sin(a) * r1);
            ctx.stroke();
          }
          break;
        }
        case 'glaiveCatch': {
          const e = 1 - fade;
          const R = 14 + 38 * e;
          ctx.globalAlpha = 0.95 * fade;
          ctx.strokeStyle = f.color;
          ctx.lineWidth = 5 * fade + 1.5;
          ctx.beginPath(); ctx.arc(f.x, f.y, R, 0, 6.283); ctx.stroke();
          ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2;
          ctx.beginPath(); ctx.arc(f.x, f.y, R * 0.6, 0, 6.283); ctx.stroke();
          ctx.fillStyle = `rgba(255,247,204,${0.8 * fade})`;
          if(this.useParticle()){ctx.beginPath(); ctx.arc(f.x, f.y, 5 + 6 * e, 0, 6.283); ctx.fill();}
          break;
        }
        case 'morph': {
          // Iridescent prism star-dice + holographic morph ring.
          const e = 1 - fade;
          const R = 30 + 46 * e;
          ctx.save();
          ctx.translate(f.x, f.y - 30 * e);
          ctx.globalAlpha = fade;
          const hues = ['#ff4d8d', '#ffd23f', '#3df5ff', '#9b5cff', '#4dff88'];
          ctx.strokeStyle = hues[Math.floor(f.t * 20) % hues.length];
          ctx.shadowColor = ctx.strokeStyle as string;
          ctx.shadowBlur = 0;
          ctx.lineWidth = 5;
          // Morph ring.
          ctx.beginPath(); ctx.arc(0, 0, R, 0, 6.283); ctx.stroke();
          ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2;
          ctx.beginPath(); ctx.arc(0, 0, R * 0.8, 0, 6.283); ctx.stroke();
          // Star-dice (two rotating triangles).
          const rot = f.t * 9 + f.uid;
          for (const sgn of [1, -1]) {
            ctx.strokeStyle = hues[(Math.floor(f.t * 24) + (sgn > 0 ? 0 : 2)) % hues.length];
            ctx.lineWidth = 4;
            ctx.beginPath();
            for (let k = 0; k <= 3; k++) {
              const a = rot * sgn + (k * Math.PI * 2) / 3;
              const rr = 20 * S;
              if (k === 0) ctx.moveTo(Math.cos(a) * rr, Math.sin(a) * rr);
              else ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
            }
            ctx.closePath(); ctx.stroke();
          }
          ctx.fillStyle = '#ffffff';
          if(this.useParticle()){ctx.beginPath(); ctx.arc(0, 0, 4, 0, 6.283); ctx.fill();}
          ctx.restore();
          break;
        }
        case 'batBite': {
          const e = 1 - fade;
          const R = 12 + 34 * e;
          ctx.globalAlpha = 0.85 * fade;
          const g = ctx.createRadialGradient(f.x, f.y, 1, f.x, f.y, R);
          g.addColorStop(0, f.accent);
          g.addColorStop(0.4, f.color);
          g.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.fillStyle = g;
          ctx.beginPath(); ctx.arc(f.x, f.y, R, 0, 6.283); ctx.fill();
          ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2.5; ctx.globalAlpha = 0.85 * fade;
          for (let k = 0; k < 3; k++) {
            const a = f.angle + (k * 2.094);
            ctx.beginPath();
            ctx.moveTo(f.x, f.y);
            ctx.lineTo(f.x + Math.cos(a) * R, f.y + Math.sin(a) * R);
            ctx.stroke();
          }
          break;
        }
        case 'spark':
        default: {
          if(!this.useParticle())break;
          const e = 1 - fade;
          const R = 10 + 28 * e * S;
          ctx.globalAlpha = fade;
          ctx.fillStyle = '#ffffff';
          ctx.beginPath(); ctx.arc(f.x, f.y, 5 * fade + 1.5, 0, 6.283); ctx.fill();
          ctx.strokeStyle = f.accent;
          ctx.lineWidth = 3;
          for (let k = 0; k < 4; k++) {
            const a = f.angle + (k * Math.PI) / 2 + 0.4;
            ctx.beginPath();
            ctx.moveTo(f.x + Math.cos(a) * R * 0.3, f.y + Math.sin(a) * R * 0.3);
            ctx.lineTo(f.x + Math.cos(a) * R, f.y + Math.sin(a) * R);
            ctx.stroke();
          }
          ctx.fillStyle = f.color;
          ctx.globalAlpha = fade * 0.6;
          ctx.beginPath(); ctx.arc(f.x, f.y, R * 0.5, 0, 6.283); ctx.fill();
          break;
        }
      }
    }
    ctx.restore();
  }

  private drawTerritoryGrid(ctx: CanvasRenderingContext2D, engine: MatchEngine, time: number): void {
    const t=engine.territory, a=engine.arena, tw=t.tileW, th=t.tileH;
    if(!this.boardPaths)this.boardPaths=t.cells.map(cell=>{
      const path=new Path2D();
      cell.polygon.forEach((p,i)=>i===0?path.moveTo(p.x,p.y):path.lineTo(p.x,p.y));
      path.closePath();return path;
    });
    const paths=this.boardPaths;
    ctx.save();
    ctx.beginPath();ctx.rect(a.x,a.y,a.w,a.h);ctx.clip();
    ctx.shadowBlur=0;
    ctx.fillStyle='#090c16';ctx.fillRect(a.x,a.y,a.w,a.h);
    const base=engine.sideTiles;
    const locked=engine.sideColors.map(color=>shadeHex(color,0.58));
    const accents=engine.sideColors.map(color=>rgbaHex(color,0.38));
    // Cache the static polygon texture. Only changed owner/armor/lock tiles
    // are repainted; warning, contagion, hit flashes and frontline stay live.
    if(!this.boardLayer){
      this.boardLayer=document.createElement('canvas');this.boardLayer.width=VIEW.W;this.boardLayer.height=VIEW.H;
      this.boardTileKeys=new Uint8Array(t.total).fill(255);
    }
    const layer=this.boardLayer.getContext('2d')!,keys=this.boardTileKeys!;
    for(let idx=0;idx<t.total;idx++){
      const path=paths[idx],owner=t.owners[idx],p=t.cells[idx].center;
      const key=owner*8+t.armor[idx]+(t.locked[idx]?4:0);
      if(keys[idx]===key)continue;keys[idx]=key;
      layer.save();layer.clip(path);
      layer.fillStyle=t.locked[idx]?locked[owner]:base[owner];layer.fill(path);
      layer.lineWidth=3.2;layer.strokeStyle='#111523';layer.stroke(path);
      layer.save();layer.globalAlpha=.25;layer.fillStyle=accents[owner];
      layer.translate(p.x,p.y);layer.scale(.82,.82);layer.translate(-p.x,-p.y);layer.fill(path);layer.restore();
      // Cached, low-alpha owner-specific geometric pattern. Never follows
      // the corner slot or swapped weapon: territory identity stays permanent.
      layer.save();layer.translate(p.x,p.y);layer.strokeStyle='rgba(255,255,255,.13)';layer.fillStyle='rgba(255,255,255,.12)';layer.lineWidth=2;
      const arch=engine.defs[owner].archetype;
      layer.beginPath();
      for(let xx=-42;xx<=42;xx+=21)for(let yy=-42;yy<=42;yy+=21){
        const x=xx,y=yy;
        switch(arch){
          case 'sword':layer.moveTo(x-6,y+8);layer.lineTo(x+6,y-8);break;
          case 'hammer':layer.moveTo(x-7,y-7);layer.lineTo(x+1,y);layer.lineTo(x-3,y+6);layer.lineTo(x+8,y+9);break;
          case 'vampire':layer.moveTo(x-7,y-4);layer.lineTo(x,y+3);layer.lineTo(x+7,y-4);break;
          case 'laser':layer.moveTo(x-9,y-7);layer.lineTo(x,y-7);layer.lineTo(x,y+5);layer.lineTo(x+7,y+5);break;
          case 'clone':for(let q=0;q<=6;q++){const a=q*Math.PI/3;const tx=x+6*Math.cos(a),ty=y+6*Math.sin(a);if(!q)layer.moveTo(tx,ty);else layer.lineTo(tx,ty);}break;
          case 'shield':layer.rect(x-8,y-7,16,14);break;
          case 'poison':layer.moveTo(x+5,y);layer.arc(x,y,5,0,2*Math.PI);break;
          case 'bow':layer.moveTo(x-6,y-5);layer.lineTo(x+5,y);layer.lineTo(x-6,y+5);break;
          case 'boomerang':layer.moveTo(x-8,y);layer.quadraticCurveTo(x,y-10,x+8,y);break;
          case 'dagger':layer.moveTo(x-7,y+2);layer.lineTo(x+5,y-4);layer.moveTo(x-3,y+7);layer.lineTo(x+9,y+1);break;
          case 'magnet':layer.moveTo(x-9,y);layer.bezierCurveTo(x-4,y-8,x+4,y+8,x+9,y);break;
          default:layer.moveTo(x,y-8);layer.lineTo(x+7,y);layer.lineTo(x,y+8);layer.lineTo(x-7,y);layer.closePath();
        }
      }
      layer.stroke();layer.restore();
      if(t.locked[idx]){
        layer.save();layer.translate(p.x,p.y);layer.scale(.82,.82);layer.translate(-p.x,-p.y);
        layer.strokeStyle=rgbaHex(engine.sideAccents[owner],.88);layer.lineWidth=2.7;layer.stroke(path);layer.restore();
        layer.strokeStyle='rgba(0,0,0,.28)';layer.lineWidth=6;layer.beginPath();
        for(let q=-70;q<90;q+=15){layer.moveTo(p.x+q,p.y-65);layer.lineTo(p.x+q+100,p.y+65);}layer.stroke();
        layer.strokeStyle='rgba(255,255,255,.78)';layer.lineWidth=2.4;
        layer.beginPath();layer.moveTo(p.x-6,p.y);layer.lineTo(p.x-1,p.y+5);layer.lineTo(p.x+8,p.y-6);layer.stroke();
      }else if(t.armor[idx]){
        layer.save();layer.translate(p.x,p.y);layer.scale(.85,.85);layer.translate(-p.x,-p.y);
        layer.strokeStyle=t.armor[idx]>1?'#67e8f9':'#528b9e';layer.lineWidth=2;layer.stroke(path);layer.restore();
      }
      layer.restore();
    }
    ctx.drawImage(this.boardLayer,0,0);
    for(let idx=0;idx<t.total;idx++){
      const path=paths[idx],p=t.cells[idx].center;
      if(t.cutSince[idx]>=0&&!t.locked[idx]){
        const age=Math.max(0,time-t.cutSince[idx]);
        ctx.fillStyle=`rgba(255,230,190,${.08+.12*(.5+.5*Math.sin(age*16+idx*.25))})`;ctx.fill(path);
      }
      if(t.infected[idx]){
        ctx.fillStyle=`rgba(132,204,22,${0.2+0.14*Math.sin(time*8+idx)})`;ctx.fill(path);
      }
      const flash=t.flipTimers[idx]/FLIP_TIME;
      if(flash>0){
        ctx.save();ctx.clip(path);ctx.translate(p.x,p.y);ctx.scale(0.9+0.2*flash,0.9+0.2*flash);ctx.translate(-p.x,-p.y);
        ctx.fillStyle=`rgba(255,255,255,${0.55*flash})`;ctx.fill(path);ctx.restore();
      }
    }
    // Draw each shared edge exactly once. No outline on the external wall.
    const border=new Path2D();
    const frontier: {a:{x:number,y:number},b:{x:number,y:number}}[]=[];
    for(let i=0;i<t.total;i++)for(const edge of t.cells[i].edges){
      if(edge.neighbor<=i || t.owners[edge.neighbor]===t.owners[i])continue;
      border.moveTo(edge.a.x,edge.a.y);border.lineTo(edge.b.x,edge.b.y);frontier.push(edge);
    }
    ctx.lineCap='round';ctx.lineJoin='round';
    ctx.strokeStyle='rgba(255,255,255,.12)';ctx.lineWidth=13;ctx.stroke(border);
    ctx.strokeStyle='rgba(255,255,255,.35)';ctx.lineWidth=7;ctx.stroke(border);
    ctx.strokeStyle='#fff';ctx.lineWidth=2.8;ctx.stroke(border);
    // Warning follows the actual perimeter, not the grid or every internal edge.
    ctx.save();ctx.setLineDash([10,8]);ctx.lineDashOffset=-time*40;
    ctx.strokeStyle=`rgba(255,205,76,${.72+.28*Math.sin(time*13)})`;
    ctx.lineWidth=5;ctx.shadowColor='#ffbc32';ctx.shadowBlur=10;ctx.beginPath();
    for(let i=0;i<t.total;i++)if(t.cutKind[i]===2)for(const edge of t.cells[i].edges){
      const n=edge.neighbor;
      if(n>=0&&t.cutKind[n]===2&&t.owners[n]===t.owners[i]&&t.cutBy[n]===t.cutBy[i])continue;
      ctx.moveTo(edge.a.x,edge.a.y);ctx.lineTo(edge.b.x,edge.b.y);
    }
    ctx.stroke();ctx.restore();
    // Electric pulse travels across nearby frontier segments, not outer walls.
    for(const ripple of engine.ripples){
      const u=(time-ripple.t)/.3;if(u<0||u>1)continue;
      const radius=u*3.8*Math.max(tw,th);
      ctx.beginPath();
      for(const e of frontier){
        const d=Math.hypot((e.a.x+e.b.x)/2-ripple.x,(e.a.y+e.b.y)/2-ripple.y);
        if(Math.abs(d-radius)>tw*.8)continue;
        ctx.moveTo(e.a.x,e.a.y);ctx.lineTo(e.b.x,e.b.y);
      }
      ctx.strokeStyle=`rgba(170,235,255,${1-u})`;ctx.lineWidth=8*(1-u)+2;ctx.stroke();
    }

    // Bubbling Toxic/Acid Pools left by Poison & Overclocked trails.
    for (const pool of t.toxicPools) {
      const fade = Math.min(1, pool.life / 0.6);
      const pulse = 0.85 + 0.15 * Math.sin(time * 8 + pool.id);
      ctx.save();
      ctx.globalAlpha = fade * 0.72;
      const rg = ctx.createRadialGradient(pool.x, pool.y, 4, pool.x, pool.y, pool.radius * pulse);
      rg.addColorStop(0, 'rgba(190, 242, 100, 0.88)');
      rg.addColorStop(0.65, 'rgba(132, 204, 22, 0.5)');
      rg.addColorStop(1, 'rgba(132, 204, 22, 0)');
      ctx.fillStyle = rg;
      ctx.beginPath();
      ctx.arc(pool.x, pool.y, pool.radius * pulse, 0, Math.PI * 2);
      ctx.fill();
      for (let k = 0; k < 3 && this.useParticle(); k++) {
        const ba = pool.id * 1.7 + k * 2.1 + time * 1.8;
        const br = pool.radius * (0.25 + ((k * 0.23 + time * 0.4) % 0.5));
        ctx.fillStyle = '#ecfccb';
        ctx.beginPath();
        ctx.arc(pool.x + Math.cos(ba) * br, pool.y + Math.sin(ba) * br, 3.5, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // In-grid Power-Up Tiles (unused in V3 but safe if present).
    for (const pt of t.powerTiles) {
      const tx = a.x + pt.col * tw;
      const ty = a.y + pt.row * th;
      drawPowerTile(ctx, tx, ty, tw, th, pt.kind, time);
    }

    ctx.restore();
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
