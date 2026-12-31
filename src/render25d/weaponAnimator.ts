// Upgrade A + B + Spec 04 — 3-beat weapon animation measured in real milliseconds,
// drawn from pre-baked matte papercraft cutouts (handle-pivot anchored, cached shadow,
// zero per-frame blur / filter / shadowColor).
import { BASE_LAUNCH_SPEED, evolutionStage, type FighterBody } from '../physics/engine';
import { getCachedSprite, spriteUrl } from './spriteCache';
import { weaponCutout, WEAPON_PIVOTS } from './weaponCutoutCache';

// 3-beat timing (ms): Anticipation 65 → Execution 85 → Hitstop 35 → Recovery 120.
export const BEAT = { ANTICIPATION: 65, EXECUTION: 85, HITSTOP: 35, RECOVERY: 120 } as const;
const BEAT_STRIKE = BEAT.ANTICIPATION + BEAT.EXECUTION;            // 150ms
const BEAT_RECOVER = BEAT_STRIKE + BEAT.HITSTOP;                   // 185ms

const expo = (t: number) => (t >= 1 ? 1 : 1 - 2 ** (-10 * t));
const back = (t: number) => t * t * (2.7 * t - 1.7);
const easeInBack = (t: number) => 2.70158 * t * t * t - 1.70158 * t * t;
const elastic = (t: number) => 1 - back(1 - t);
const DEG = Math.PI / 180;
type Phase = 'idle' | 'windup' | 'strike' | 'hitstop' | 'recoil';
export interface WeaponPose { z: number; phase: Phase; rotation: number; sx: number; sy: number; kick: number; intensity: number; pivot: number; scaleSnap: number }
const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

/** Pure time-based animation: no extra simulation steps, allocations of sprites, or DOM work. */
export function weaponPose(b: FighterBody, time: number): WeaponPose {
  const id = b.isMini ? 'clone' : b.emblem;
  const active = b.actionDur > 0;
  const ms = active ? Math.min(b.actionT, .305) * 1000 : 0;
  const phase: Phase = !active ? 'idle' : ms < BEAT.ANTICIPATION ? 'windup' : ms < BEAT_STRIKE ? 'strike' : ms < BEAT_RECOVER ? 'hitstop' : 'recoil';
  const wind = phase === 'windup' ? clamp01(ms / BEAT.ANTICIPATION) : 0;
  const exec = phase === 'strike' ? clamp01((ms - BEAT.ANTICIPATION) / BEAT.EXECUTION) : phase === 'hitstop' ? 1 : 0;
  const recover = phase === 'recoil' ? clamp01((ms - BEAT_RECOVER) / BEAT.RECOVERY) : 0;
  const attack = phase === 'recoil' ? elastic(1 - recover) : exec;
  const glow = active ? Math.max(0, 1 - ms / Math.max(180, b.actionDur * 1000)) : 0;
  const aim = (active || b.aimTimer > 0 ? b.weaponAngle : b.heading) + Math.PI / 2;
  const pivotDef = WEAPON_PIVOTS[id as keyof typeof WEAPON_PIVOTS];
  let rotation = aim, sx = 1, sy = 1, kick = 0, pivot = pivotDef ? pivotDef.y - 0.5 : 0;
  const sway = Math.sin(time * 5 + b.uid);

  // Anticipation: pull back ~-35° with easeInBack (overshoots slightly before the hit).
  const windAngle = -35 * DEG * easeInBack(wind);
  const swing = easeOutExpoLocal(exec);

  switch (id) {
    case 'hammer': rotation = aim + windAngle + 78 * DEG * swing + sway * .07; pivot = .38; sx = 1 + .18 * wind + .25 * swing; sy = 1 + .18 * wind - .22 * swing; break;
    case 'sword': rotation = aim + (wind ? windAngle : exec ? (-35 + 105 * swing) * DEG : 0) + (phase === 'recoil' ? 70 * DEG * attack : 0); pivot = .34; sx = 1 + .08 * swing; break;
    case 'vampire': rotation = aim + windAngle + 100 * DEG * swing; pivot = .36; break;
    case 'laser': rotation = aim; kick = -18 * swing; sy = 1 - .18 * swing; sx = 1 + .08 * wind; break;
    case 'clone': rotation = time * 3.9 + b.uid; sx = 1 + .045 * sway + .35 * swing; sy = 1 + .045 * sway - .30 * swing; break;
    case 'shield': rotation = aim; sx = 1 - .22 * swing; sy = 1 + .24 * swing; kick = 14 * swing; break;
    case 'poison': rotation = aim + Math.max(-.26, Math.min(.26, b.vx / 2000)) + .50 * swing; sx = 1 + .12 * swing; sy = 1 - .12 * swing; break;
    case 'bow': rotation = aim + Math.PI / 2; sx = 1 - .14 * wind; sy = 1 + .12 * wind; kick = -12 * wind + 10 * swing; break;
    case 'boomerang': rotation = time * 17 + b.uid + swing * 2; break;
    case 'dagger': rotation = aim + DEG * 45 * Math.sin(ms * .064) * swing; kick = 10 * swing; pivot = .30; break;
    case 'magnet': rotation = aim + Math.sin(time * 70) * .13 * swing; kick = 8 * swing; break;
    default: rotation = time * .65 + sway * .16 + swing * Math.PI * 3; sx = 1 + .15 * swing; sy = 1 - .11 * swing; break;
  }

  // Z-lift: cruise 4 + sin(t*4)*1.2 → Anticipation rises to 12 → Execution slams to 0 → Recovery eases back.
  const cruise = 4 + Math.sin(time * 4) * 1.2;
  const z = phase === 'windup' ? cruise + (12 - 4) * easeInBack(wind)
    : phase === 'strike' ? (cruise + 8) * (1 - swing) - 1.2 * swing
    : phase === 'hitstop' ? 0
    : phase === 'recoil' ? cruise * back(recover)
    : cruise;
  // Execution squash: scaleX 1.18, scaleY 0.86; hitstop holds the pressed pose.
  const press = phase === 'hitstop' ? 1 : phase === 'strike' ? Math.sin(clamp01(exec) * Math.PI) * 0.85 : 0;
  if (press > 0 && id !== 'laser') { sx = sx * (1 + 0.18 * press); sy = sy * (1 - 0.14 * press); }
  // Evolution stage-up scale-snap 1.22 → 1.0.
  const snap = clamp01(b.tierPulse / .35);
  const scaleSnap = 1 + 0.22 * snap * snap;
  return { z, phase, rotation, sx, sy, kick, intensity: glow, pivot, scaleSnap };
}

function easeOutExpoLocal(t: number): number { return expo(clamp01(t)); }

/** Standalone transparent weapon cutout; effects remain separate from the physical body. */
export function drawAnimatedWeapon(ctx: CanvasRenderingContext2D, b: FighterBody, time: number): void {
  const arch = b.isMini ? 'clone' : b.emblem;
  const cut = weaponCutout(arch);
  const sprite: CanvasImageSource | null = cut ? cut.canvas : getCachedSprite(spriteUrl('weapons', arch));
  if (!sprite) return;
  const p = weaponPose(b, time);

  // Clutch/Last Stand: fiery-paper speed halo around the desperate fighter (no solid puck).
  if (b.surge > .01) {
    ctx.save(); const r = b.radius * 3.9;
    ctx.globalAlpha = b.surge * .32; ctx.fillStyle = '#ffb424'; ctx.beginPath(); ctx.arc(b.x, b.y, r, 0, Math.PI * 2); ctx.fill();
    if (!b.isMini) {
      ctx.strokeStyle = '#fff0ab'; ctx.lineWidth = 2.5;
      ctx.beginPath();
      for (let i = 0; i <= 24; i++) {
        const a = i * Math.PI / 12 + time * 2.2, rad = r * (.68 + .12 * Math.sin(i * 5 + time * 23));
        const x = b.x + Math.cos(a) * rad, y = b.y + Math.sin(a) * rad;
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.closePath(); ctx.stroke();
    }
    ctx.restore();
  }

  if (b.isMini) {
    const size = b.radius * 5.32 * b.sizeMult;
    ctx.save(); ctx.translate(b.x, b.y); ctx.rotate(p.rotation); ctx.scale(p.scaleSnap, p.scaleSnap);
    if (cut) { ctx.save(); ctx.globalAlpha *= .32; ctx.translate(4, 6); ctx.drawImage(cut.shadow, -size / 2, -size / 2, size, size); ctx.restore(); }
    else { ctx.shadowColor = '#130e13b0'; ctx.shadowOffsetX = 4; ctx.shadowOffsetY = 6; }
    ctx.drawImage(sprite, -size / 2, -size / 2, size, size);
    if (b.megaStacks > 0) { ctx.strokeStyle = b.color; ctx.beginPath(); ctx.arc(0, 0, b.radius * 2.05, 0, Math.PI * 2); ctx.stroke(); }
    ctx.restore(); return;
  }
  const stage = evolutionStage(b.evolutionHits);
  const size = b.radius * 5.32;
  const ang = b.aimTimer > 0 ? b.weaponAngle : b.heading;
  const px = cut ? (cut.pivotX - 0.5) * size : 0;
  const py = cut ? (cut.pivotY - 0.5) * size : size * p.pivot;
  const draw = (x: number, y: number, alpha: number, rot: number, ghost = false) => {
    ctx.save(); ctx.translate(x, y - p.z);
    ctx.globalAlpha *= alpha;
    if (cut) {
      // Pre-cached unified directional ground shadow: zero per-frame shadow blurs.
      if (!ghost) { ctx.save(); ctx.globalAlpha *= .34; ctx.translate(5, 7 + p.z * .4); ctx.drawImage(cut.shadow, -size / 2, -size / 2, size, size); ctx.restore(); }
    } else if (!ghost) { ctx.shadowColor = '#130e13b0'; ctx.shadowOffsetX = 4; ctx.shadowOffsetY = 6; }
    ctx.rotate(rot); ctx.scale(p.sx * p.scaleSnap, p.sy * p.scaleSnap);
    // True handle/hilt pivot: rotate around the grip, not the sticker centre.
    ctx.translate(px, py); ctx.rotate((p.rotation - rot) * .2); ctx.translate(-px, -py);
    ctx.drawImage(sprite, -size / 2, -size / 2, size, size);
    ctx.restore();
  };
  if (arch === 'dagger') {
    // Position ghosts in the actual traveled path, not ahead into enemy land.
    for (let i = 4; i > 0; i--) { const old = b.trail[Math.max(0, b.trail.length - i - 1)]; if (old) draw(old.x, old.y, .07 + i * .025, p.rotation, true); }
  }
  if (arch === 'hammer' && p.intensity > 0 && b.kit.hitCount >= 3) {
    for (let i = 2; i >= 1; i--) draw(b.x - Math.cos(ang) * i * 10, b.y - Math.sin(ang) * i * 10, .11 * p.intensity, p.rotation - i * .20, true);
  }
  if (p.intensity > .1) {
    ctx.save(); ctx.globalAlpha = p.intensity * .35;
    ctx.translate(b.x, b.y); ctx.rotate(p.rotation); ctx.drawImage(sprite, -size * .52, -size * .52, size * 1.04, size * 1.04); ctx.restore();
  }
  if (stage > 0) {
    // Linear speed growth brightens the evolution aura and its outer ring.
    const auraBoost = 1 + Math.min(1.5, Math.max(0, b.baseSpeed / BASE_LAUNCH_SPEED - 1)) * .45;
    ctx.save(); ctx.translate(b.x, b.y); ctx.rotate(p.rotation);
    ctx.globalAlpha = Math.min(.95, (.35 + stage * .10 + Math.sin(time * 5) * .07) * auraBoost);
    ctx.drawImage(sprite, -size * .53, -size * .53, size * 1.06, size * 1.06);
    if (stage >= 3) { ctx.globalAlpha = Math.min(.95, .55 * auraBoost); ctx.drawImage(sprite, -size * .51, -size * .51, size * 1.02, size * 1.02); }
    ctx.restore();
    if (stage === 4) { ctx.save(); ctx.strokeStyle = b.color; ctx.globalAlpha = Math.min(.9, (.34 + .12 * Math.sin(time * 5)) * auraBoost); ctx.lineWidth = 3 * auraBoost; ctx.beginPath(); ctx.arc(b.x, b.y, size * .48 + 7 * Math.sin(time * 3), 0, Math.PI * 2); ctx.stroke(); ctx.restore(); }
  }
  draw(b.x + Math.cos(ang) * p.kick, b.y + Math.sin(ang) * p.kick, b.alive ? 1 : .4, p.rotation);
  if (arch === 'clone' && !b.isMini) {
    ctx.save(); ctx.translate(b.x, b.y); ctx.strokeStyle = '#e6ffff'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(0, 0, size * .37, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-13, -size * .48); ctx.lineTo(-7, -size * .40); ctx.lineTo(0, -size * .51); ctx.lineTo(7, -size * .40); ctx.lineTo(13, -size * .48); ctx.stroke(); ctx.restore();
  }
  // Specific accent strokes are short-lived and don't introduce permanent pucks.
  if (p.intensity <= 0) return;
  ctx.save(); ctx.translate(b.x, b.y); ctx.rotate(ang);
  ctx.globalAlpha = .7 * p.intensity; ctx.strokeStyle = b.color; ctx.lineWidth = 5; ctx.lineCap = 'round';
  if (arch === 'sword' || arch === 'vampire') {
    ctx.beginPath(); ctx.arc(0, 0, size * .49, -1.31, 1.31); ctx.stroke(); ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.stroke();
  } else if (arch === 'dagger') {
    for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.moveTo(12 + i * 13, -27); ctx.lineTo(54 + i * 13, 27); ctx.moveTo(12 + i * 13, 27); ctx.lineTo(54 + i * 13, -27); ctx.stroke(); }
  } else if (arch === 'magnet') {
    for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.moveTo(0, 12 * i - 12); for (let k = 1; k < 6; k++) ctx.lineTo(k * 12, 12 * i - 12 + Math.sin(k * 21 + time * 60) * 12); ctx.stroke(); }
  } else if (arch === 'shield') {
    ctx.beginPath(); for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3; const x = Math.cos(a) * size * .30, y = Math.sin(a) * size * .30; if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y); } ctx.closePath(); ctx.stroke();
  } else if (arch === 'bow') {
    ctx.strokeStyle = '#ffe5a0'; ctx.beginPath(); ctx.moveTo(0, -size * .34); ctx.lineTo(-size * .18 * p.intensity, 0); ctx.lineTo(0, size * .34); ctx.stroke();
  } else if (arch === 'laser') {
    ctx.beginPath(); ctx.arc(size * .37, 0, 6 + 12 * p.intensity, 0, Math.PI * 2); ctx.stroke();
  }
  ctx.restore();
}
