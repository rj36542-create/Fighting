import type { Archetype } from '../fighters/types';
import type { FighterBody } from './engine';
import { clamp, type Rng } from './rng';
import type { TerritoryGrid } from './territory';

export type SteeringKind =
  | 'dash'
  | 'zigzag'
  | 'wall_charge'
  | 'edge_kite'
  | 'lock_sweep'
  | 'swarm_split'
  | 'bulldoze'
  | 'figure8'
  | 'center_anchor'
  | 'border_snake'
  | 'predator'
  | 'chaos_shift';

export interface SteeringBounds {
  left: number;
  right: number;
  top: number;
  bottom: number;
  cx: number;
  cy: number;
}

export interface SteeringState {
  kind: SteeringKind;
  timer: number;
  phase: 'move' | 'telegraph' | 'commit';
  dirX: number;
  dirY: number;
  zigzagSign: 1 | -1;
  targetX: number;
  targetY: number;
  wildIndex: number;
  scanAt: number;
}

const TAU = Math.PI * 2;

export function steeringKindForArchetype(arch: Archetype): SteeringKind {
  switch (arch) {
    case 'sword':
      return 'dash';
    case 'dagger':
      return 'zigzag';
    case 'hammer':
      return 'wall_charge';
    case 'bow':
      return 'edge_kite';
    case 'laser':
      return 'lock_sweep';
    case 'clone':
      return 'swarm_split';
    case 'shield':
      return 'bulldoze';
    case 'boomerang':
      return 'figure8';
    case 'magnet':
      return 'center_anchor';
    case 'poison':
      return 'border_snake';
    case 'vampire':
      return 'predator';
    case 'wildcard':
    default:
      return 'chaos_shift';
  }
}

export function createSteeringState(arch: Archetype, rng: Rng): SteeringState {
  const ang = rng.range(0, TAU);
  return {
    kind: steeringKindForArchetype(arch),
    timer: rng.range(0.1, 0.4),
    phase: 'move',
    dirX: Math.cos(ang),
    dirY: Math.sin(ang),
    zigzagSign: rng.sign() > 0 ? 1 : -1,
    targetX: 540,
    targetY: 895,
    wildIndex: 0,
    scanAt: -1,
  };
}

const WILD_CYCLE: readonly SteeringKind[] = ['dash', 'edge_kite', 'bulldoze', 'swarm_split'];

function steerToward(
  body: FighterBody,
  tx: number,
  ty: number,
  desiredSpeed: number,
  turnForce: number,
  dt: number,
): void {
  let dx = tx - body.x;
  let dy = ty - body.y;
  const d = Math.hypot(dx, dy);
  if (d < 1e-4) return;
  dx /= d;
  dy /= d;
  const tvx = dx * desiredSpeed;
  const tvy = dy * desiredSpeed;
  const blend = clamp(turnForce * dt, 0, 1);
  body.vx += (tvx - body.vx) * blend;
  body.vy += (tvy - body.vy) * blend;
}

/**
 * V3 Telegraphed Momentum-Based Directional Steering AI.
 * Replaces identical circular orbiting with 12 signature directional movement behaviors.
 */
export function applyDirectionalSteering(
  body: FighterBody,
  enemy: FighterBody | null,
  territory: TerritoryGrid,
  bounds: SteeringBounds,
  time: number,
  dt: number,
  powerTier: number,
  rng: Rng,
  clampSpeed: (b: FighterBody) => void,
): void {
  const st = body.steering;
  st.timer += dt;

  // Hard separation window: after a clash or hit, no seek force is applied. The body only tumbles.
  if (body.seekLockTimer > 0) {
    body.telegraphRatio = 0;
    clampSpeed(body);
    return;
  }

  // Mini-clones / swarm units always use divergent flanking vectors toward enemy corners (cached every 0.3s).
  if (body.role === 'clone' || body.role === 'swarm') {
    if (st.scanAt < 0 || time - st.scanAt >= 0.3) {
      st.scanAt = time;
      const corner = territory.findEnemyCorner(body.side, body.uid);
      st.targetX = corner.x;
      st.targetY = corner.y;
    }
    const desiredSp = body.baseSpeed * body.speedMult * (1 + 0.04 * Math.min(6, powerTier));
    steerToward(body, st.targetX, st.targetY, desiredSp, 5.2, dt);
    clampSpeed(body);
    return;
  }

  const effectiveKind: SteeringKind =
    st.kind === 'chaos_shift' ? WILD_CYCLE[(powerTier + st.wildIndex) % WILD_CYCLE.length] : st.kind;

  const multSpeed = 1 + 0.045 * Math.min(7, powerTier);
  const baseSp = body.baseSpeed * body.speedMult * multSpeed * (body.overclockTimer > 0 ? 1.32 : 1);
  const ex = enemy ? enemy.x : bounds.cx;
  const ey = enemy ? enemy.y : bounds.cy;

  body.aiLocked = false;
  body.telegraphRatio = 0;

  // Late-game press: a side that already owns most of the board attacks the enemy's
  // remaining tiles directly. Without this, kite/sniper steering keeps its distance
  // forever and the last enemy corner never gets swept.
  if (territory.pct(body.side) >= 80) {
    if (st.scanAt < 0 || time - st.scanAt >= 0.2) {
      st.scanAt = time;
      const cluster = territory.findDensestEnemyCluster(body.side, ex, ey);
      st.targetX = cluster.x;
      st.targetY = cluster.y;
    }
    body.telegraphRatio = 0;
    steerToward(body, st.targetX, st.targetY, baseSp * 1.1, 6.0, dt);
    clampSpeed(body);
    return;
  }

  switch (effectiveKind) {
    /* 1. SWORD: Relentless Straight-Line Dasher */
    case 'dash': {
      const windupDur = 0.16;
      const dashDur = Math.max(0.42, 0.72 - powerTier * 0.03);
      if (st.phase === 'move') {
        st.phase = 'telegraph';
        st.timer = 0;
        const cluster = territory.findDensestEnemyCluster(body.side, ex, ey);
        const useEnemy = enemy && rng.chance(0.42);
        const tx = useEnemy ? ex : cluster.x;
        const ty = useEnemy ? ey : cluster.y;
        const dx = tx - body.x;
        const dy = ty - body.y;
        const d = Math.hypot(dx, dy) || 1;
        st.dirX = dx / d;
        st.dirY = dy / d;
        st.targetX = tx;
        st.targetY = ty;
      } else if (st.phase === 'telegraph') {
        // Brief brake + telegraph glint before lunging.
        body.telegraphRatio = clamp(st.timer / windupDur, 0, 1);
        const sp = baseSp * 0.65;
        body.vx += (st.dirX * sp - body.vx) * clamp(10 * dt, 0, 1);
        body.vy += (st.dirY * sp - body.vy) * clamp(10 * dt, 0, 1);
        if (st.timer >= windupDur) {
          st.phase = 'commit';
          st.timer = 0;
          const lunge = Math.min(960, baseSp * 1.65);
          body.vx = st.dirX * lunge;
          body.vy = st.dirY * lunge;
        }
      } else {
        // Straight-line momentum lunge!
        const lunge = Math.min(960, baseSp * 1.55);
        body.vx += (st.dirX * lunge - body.vx) * clamp(4 * dt, 0, 1);
        body.vy += (st.dirY * lunge - body.vy) * clamp(4 * dt, 0, 1);
        if (st.timer >= dashDur) {
          st.phase = 'move';
          st.timer = 0;
        }
      }
      break;
    }

    /* 2. DAGGER: Zig-Zag Blitz Assassin (sharp 45° / 90° cuts, never circular) */
    case 'zigzag': {
      const cutInterval = Math.max(0.18, 0.38 - powerTier * 0.025);
      if (st.timer >= cutInterval || st.phase !== 'commit') {
        st.phase = 'commit';
        st.timer = 0;
        st.zigzagSign = st.zigzagSign > 0 ? -1 : 1;
        const cluster = territory.findDensestEnemyCluster(body.side, ex, ey);
        const tx = enemy && rng.chance(0.45) ? ex : cluster.x;
        const ty = enemy && rng.chance(0.45) ? ey : cluster.y;
        const baseAng = Math.atan2(ty - body.y, tx - body.x);
        const cutAng = baseAng + st.zigzagSign * (Math.PI * 0.28); // sharp ~50° zig-zag
        st.dirX = Math.cos(cutAng);
        st.dirY = Math.sin(cutAng);
        const blitzSp = Math.min(960, baseSp * 1.35);
        body.vx = st.dirX * blitzSp;
        body.vy = st.dirY * blitzSp;
      }
      break;
    }

    /* 3. HAMMER: Heavy Charge & Wall-Ricochet Juggernaut */
    case 'wall_charge': {
      const windup = 0.22;
      const chargeDur = 1.15;
      if (st.phase === 'move') {
        st.phase = 'telegraph';
        st.timer = 0;
        const tx = enemy ? ex : bounds.cx;
        const ty = enemy ? ey : bounds.cy;
        const dx = tx - body.x;
        const dy = ty - body.y;
        const d = Math.hypot(dx, dy) || 1;
        st.dirX = dx / d;
        st.dirY = dy / d;
      } else if (st.phase === 'telegraph') {
        body.telegraphRatio = clamp(st.timer / windup, 0, 1);
        const slow = baseSp * 0.7;
        body.vx += (st.dirX * slow - body.vx) * clamp(8 * dt, 0, 1);
        body.vy += (st.dirY * slow - body.vy) * clamp(8 * dt, 0, 1);
        if (st.timer >= windup) {
          st.phase = 'commit';
          st.timer = 0;
          const chargeSp = Math.min(950, baseSp * 1.55);
          body.vx = st.dirX * chargeSp;
          body.vy = st.dirY * chargeSp;
        }
      } else {
        if (st.timer >= chargeDur) {
          st.phase = 'move';
          st.timer = 0;
        }
      }
      break;
    }

    /* 4. BOW: Edge-Strafing Sniper (rides perimeter rails, keeps distance) */
    case 'edge_kite': {
      const pad = 96;
      const dx = body.x - ex;
      const dy = body.y - ey;
      const dist = Math.hypot(dx, dy) || 1;
      const perpX = -dy / dist;
      const perpY = dx / dist;
      const railSign = Math.floor(time / 2.2) % 2 === 0 ? 1 : -1;
      let tx = bounds.cx + (dx / dist) * 320 + perpX * 220 * railSign;
      let ty = bounds.cy + (dy / dist) * 340 + perpY * 220 * railSign;
      tx = clamp(tx, bounds.left + pad, bounds.right - pad);
      ty = clamp(ty, bounds.top + pad, bounds.bottom - pad);
      if (dist < 240) {
        tx = ex < bounds.cx ? bounds.right - pad : bounds.left + pad;
        ty = ey < bounds.cy ? bounds.bottom - pad : bounds.top + pad;
      }
      steerToward(body, tx, ty, baseSp * 1.08, 4.8, dt);
      break;
    }

    /* 5. LASER: Tactical Stop-Lock-Sweep Turret */
    case 'lock_sweep': {
      const kit = body.kit;
      const prog = kit.chargeTimer / Math.max(0.1, kit.laserChargeTime);
      if (prog >= 0.68 && kit.chargeTimer >= 0) {
        body.aiLocked = true;
        body.telegraphRatio = clamp((prog - 0.68) / 0.32, 0, 1);
        body.vx *= Math.exp(-16 * dt);
        body.vy *= Math.exp(-16 * dt);
      } else {
        const pad = 115;
        const vxTarget = ex < bounds.cx ? bounds.right - pad : bounds.left + pad;
        const vyTarget = ey < bounds.cy ? bounds.bottom - pad : bounds.top + pad;
        const sweepY = lerpPos(vyTarget, bounds.cy, 0.35 + 0.3 * Math.sin(time * 1.3));
        steerToward(body, vxTarget, sweepY, baseSp * 1.12, 4.2, dt);
      }
      break;
    }

    /* 6. CLONE: Flanking Swarm Splitter (main core evades flanks) */
    case 'swarm_split': {
      if (st.scanAt < 0 || time - st.scanAt >= 0.35) {
        st.scanAt = time;
        const corner = territory.findEnemyCorner(body.side, Math.floor(time / 2.6) + body.side);
        st.targetX = corner.x;
        st.targetY = corner.y;
      }
      const dist = Math.hypot(ex - body.x, ey - body.y);
      if (dist < 210) {
        const awayX = body.x + (body.x - ex) * 1.6;
        const awayY = body.y + (body.y - ey) * 1.6;
        steerToward(body, clamp(awayX, bounds.left + 80, bounds.right - 80), clamp(awayY, bounds.top + 80, bounds.bottom - 80), baseSp * 1.15, 5.5, dt);
      } else {
        steerToward(body, st.targetX, st.targetY, baseSp * 1.05, 4.4, dt);
      }
      break;
    }

    /* 7. SHIELD: Frontline Bulldozer / Phalanx */
    case 'bulldoze': {
      if (st.scanAt < 0 || time - st.scanAt >= 0.25) {
        st.scanAt = time;
        const cluster = territory.findDensestEnemyCluster(body.side, ex, ey);
        st.targetX = cluster.x;
        st.targetY = cluster.y;
      }
      steerToward(body, st.targetX, st.targetY, baseSp * 0.96, 3.6, dt);
      break;
    }

    /* 8. BOOMERANG: Figure-8 / S-Curve Flanker */
    case 'figure8': {
      const w = (bounds.right - bounds.left) * 0.34;
      const h = (bounds.bottom - bounds.top) * 0.34;
      const omega = 1.45 + powerTier * 0.08;
      const phaseOffset = body.side * Math.PI;
      const tx = bounds.cx + Math.sin(time * omega + phaseOffset) * w;
      const ty = bounds.cy + Math.sin(time * omega * 2 + phaseOffset) * h;
      steerToward(body, tx, ty, baseSp * 1.15, 5.2, dt);
      break;
    }

    /* 9. MAGNET: Center-Control Anchor */
    case 'center_anchor': {
      const distCenter = Math.hypot(bounds.cx - body.x, bounds.cy - body.y);
      const tx = bounds.cx + Math.cos(time * 1.6) * 58;
      const ty = bounds.cy + Math.sin(time * 1.6) * 58;
      const sp = distCenter > 130 ? baseSp * 1.15 : baseSp * 0.88;
      steerToward(body, tx, ty, sp, 5.4, dt);
      break;
    }

    /* 10. POISON: Borderline Trail-Layer (snakes directly along the Red/Cyan frontier) */
    case 'border_snake': {
      if (st.scanAt < 0 || time - st.scanAt >= 0.22) {
        st.scanAt = time;
        const borderPt = territory.findBorderTarget(body.side, body.x, body.y, time * 1.8 + body.side * Math.PI);
        st.targetX = borderPt.x;
        st.targetY = borderPt.y;
      }
      const dx = st.targetX - body.x;
      const dy = st.targetY - body.y;
      const d = Math.hypot(dx, dy) || 1;
      const nx = -dy / d;
      const ny = dx / d;
      const slither = Math.sin(time * 6.5) * 95;
      steerToward(body, st.targetX + nx * slither, st.targetY + ny * slither, baseSp * 1.08, 6.0, dt);
      break;
    }

    /* 11. VAMPIRE: Predatory Hunter (Stalk & Pounce) */
    case 'predator': {
      const cycle = st.timer % 1.4;
      const lead = 0.22;
      const tx = enemy ? ex + enemy.vx * lead : bounds.cx;
      const ty = enemy ? ey + enemy.vy * lead : bounds.cy;
      if (cycle < 0.22) {
        // Brief stalk crouch before pouncing!
        body.telegraphRatio = cycle / 0.22;
        steerToward(body, tx, ty, baseSp * 0.78, 8.0, dt);
      } else if (cycle < 0.65) {
        // Pounce burst!
        steerToward(body, tx, ty, Math.min(960, baseSp * 1.52), 9.0, dt);
      } else {
        steerToward(body, tx, ty, baseSp * 1.08, 6.2, dt);
      }
      break;
    }

    default: {
      steerToward(body, ex, ey, baseSp, 4.5, dt);
      break;
    }
  }

  if (!body.aiLocked) {
    clampSpeed(body);
  }
}

function lerpPos(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}
