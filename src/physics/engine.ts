import { ARENA, DT } from '../config/layout';
import { getFighter } from '../fighters/registry';
import {
  type Archetype,
  type BehaviorKind,
  type ChaosRuleId,
  type FighterDef,
  type FighterTuning,
  type PowerBuffId,
  type Rect,
  type ScalingSpec,
  type WeaponSpec,
} from '../fighters/types';
import { resolveTerritoryColors, shadeHex } from '../render25d/territoryTiles';
import { Escalation, type CrateState, type EscalationHost } from './escalation';
import { Rng, clamp, hashSeed } from './rng';
import { applyDirectionalSteering, createSteeringState, type SteeringState } from './steering';
import { TerritoryGrid } from './territory';

/* ------------------------------------------------------------------ */
/* V3 Physics Limits & Territory Conquest Constants                    */
/* ------------------------------------------------------------------ */

export const MIN_SPEED = 240; // px/s kinetic energy floor (when unlocked)
export const MAX_SPEED = 980; // px/s kinetic energy ceiling
export const ANTI_VERTICAL_THRESHOLD = 95; // px/s
export const ANTI_VERTICAL_IMPULSE = 110; // px/s
export const WALL_RESTITUTION = 1.0;
export const SPEED_DOUBLES_STEP = 1.04;
export const SPEED_DOUBLES_CAP = 1.85;
export const SEEK_LOCK_SECONDS = 0.55; // no seek force for this long after a body-body clash
export const ELASTIC_MIN_SPEED = 520; // px/s minimum separation speed after a clash
export const TUMBLE_SECONDS = 0.35; // knockback tumble time
export const DOUBLE_INTERVAL_SECONDS = 5.0;
export const MAX_POWER_TIER = 7; // 2^7 = 128x max
export const WIN_TERRITORY_PCT = 96.0;
export const MAX_ACTIVE_PROJECTILES = 32;
export const MAX_CLONES_PER_SIDE = 16;
export const LAVA_STEP_SECONDS = 8;
export const LAVA_STEP_PX = 24;
export const LAVA_STEP_CAP = 220;
export const WEAPON_SWAP_SECONDS = 10;
export const PILLAR_SPEED_MULT = 1.85;

export const WILD_FORMS: Archetype[] = [
  'sword',
  'dagger',
  'hammer',
  'bow',
  'boomerang',
  'laser',
  'magnet',
  'poison',
  'vampire',
  'clone',
  'shield',
];

export const PARRY_HITSTOP_FRAMES = 3;
/** 35 ms hit stop at 60 FPS: 35 ms / 16.67 ms = 2 frames. */
export const HITSTOP_35MS_FRAMES = 2;

/* ------------------------------------------------------------------ */
/* Types                                                               */
/* ------------------------------------------------------------------ */

export type BodyRole = 'primary' | 'boss' | 'swarm' | 'clone';
export type HitKind = 'melee' | 'scythe' | 'projectile' | 'beam' | 'shock' | 'slam' | 'lava' | 'aura' | 'venom';

export interface Pillar {
  x: number;
  y: number;
  r: number;
}

export interface FighterKit {
  defId: string;
  archetype: Archetype;
  behavior: BehaviorKind;
  weapon: WeaponSpec;
  tuning: FighterTuning;
  scaling: ScalingSpec;
  hitCount: number;
  bonusDamage: number;
  speedStacks: number;
  bowHits: number;
  bowBonusArrows: number;
  cloneHits: number;
  cloneSpawnTimer: number;
  boomCatches: number;
  venomApplied: number;
  poisonDropTimer: number;
  siphonTimer: number;
  laserChargeTime: number;
  fireTimer: number;
  chargeTimer: number;
  magnetTimer: number;
  magnetMode: 'pull' | 'repel';
  parryTimer: number;
  auraAccum: number;
  auraSfxT: number;
  bladeGrow: number;
  charge: number;
  laserShots: number;
  parryCharge: number;
  boomGlaives: number;
  boomHits: number;
  pulseCount: number;
  wildIs: boolean;
  wildForm: Archetype | null;
  wildTimer: number;
  wildSwaps: number;
  cooldowns: Map<number, number>;
}

export interface FighterBody {
  uid: number;
  side: 0 | 1;
  defId: string;
  name: string;
  role: BodyRole;
  emblem: Archetype;
  color: string;
  accent: string;
  kit: FighterKit;
  steering: SteeringState;
  aiLocked: boolean;
  telegraphRatio: number;
  overclockTimer: number;
  x: number;
  y: number;
  prevX: number;
  prevY: number;
  vx: number;
  vy: number;
  radius: number;
  angle: number;
  weaponAngle: number;
  hp: number;
  maxHp: number;
  shield: number;
  baseSpeed: number;
  speedMult: number;
  damageMult: number;
  sizeMult: number;
  spinMult: number;
  buffs: PowerBuffId[];
  venomStacks: number;
  venomSourceSide: 0 | 1 | null;
  venomAccum: number;
  venomSfxT: number;
  lavaAccum: number;
  lavaSfxT: number;
  hammerMark: { byUid: number; bySide: 0 | 1; expires: number; bonus: number } | null;
  stunTimer: number;
  flashFrames: number;
  squashFrames: number;
  squashNx: number;
  squashNy: number;
  bounceCooldown: number;
  pillarCooldown: number;
  lastHitTime: number;
  alive: boolean;
  isMini: boolean;
  lastStandUsed: boolean;
  lastStandTimer: number;
  lastStandFlash: number;
  weaponCount: number;
  seekLockTimer: number;
  tierPulse: number;
}

export interface Projectile {
  uid: number;
  side: 0 | 1;
  ownerUid: number;
  kind: 'arrow' | 'boomerang';
  x: number;
  y: number;
  prevX: number;
  prevY: number;
  vx: number;
  vy: number;
  radius: number;
  damage: number;
  life: number;
  maxLife: number;
  age: number;
  bouncesLeft: number;
  homingDelay: number;
  homingSpeed: number;
  returning: boolean;
  reflected: boolean;
  angle: number;
  spin: number;
  color: string;
  accent: string;
  hitUids: Set<number>;
}

export interface Beam {
  uid: number;
  side: 0 | 1;
  ownerUid: number;
  x: number;
  y: number;
  angle: number;
  width: number;
  range: number;
  life: number;
  maxLife: number;
  color: string;
  accent: string;
}

export type EngineEventType =
  | 'hit'
  | 'wall_slam'
  | 'parry'
  | 'reflect'
  | 'wall_bounce'
  | 'clash'
  | 'ricochet'
  | 'shoot'
  | 'clone_spawn'
  | 'mini_ko'
  | 'crate_spawn'
  | 'crate_collect'
  | 'buff'
  | 'power_double'
  | 'power_tile_spawn'
  | 'power_tile_collect'
  | 'territory_burst'
  | 'sudden_death'
  | 'damage_scale'
  | 'lava_spread'
  | 'weapon_swap'
  | 'scale'
  | 'clutch'
  | 'repel'
  | 'heal'
  | 'dot'
  | 'last_stand'
  | 'shockwave'
  | 'ko';

export interface EngineEvent {
  id: number;
  t: number;
  type: EngineEventType;
  side?: number;
  otherSide?: number;
  uid?: number;
  targetUid?: number;
  x?: number;
  y?: number;
  damage?: number;
  kind?: string;
  label?: string;
  value?: string;
  buff?: PowerBuffId;
  auto?: boolean;
  both?: boolean;
  heavy?: boolean;
  toX?: number;
  toY?: number;
}

export interface MatchOptions {
  arena?: string;
  collectEvents?: boolean;
}

export interface MatchSummary {
  seed: number;
  chaos: ChaosRuleId;
  fighterA: string;
  fighterB: string;
  duration: number;
  frames: number;
  finished: boolean;
  timedOut: boolean;
  winnerSide: 0 | 1 | null;
  winnerId: string;
  winnerName: string;
  loserId: string;
  loserName: string;
  hits: [number, number];
  firstHitSide: number | null;
  firstHitTime: number | null;
  firstHitName: string;
  firstHitScaleLabel: string;
  overtimeTriggered: boolean;
  overtimeTime: number | null;
  crateWinnerSide: number | null;
  crateWinAuto: boolean;
  crateWinBoth: boolean;
  crateBuff: PowerBuffId | null;
  crateSpawnTime: number | null;
  suddenDeath: boolean;
  suddenDeathTime: number | null;
  damageScale: number;
  /** V3 Territory metrics */
  finalTerritoryPct: [number, number];
  lowestTerritoryPct: [number, number];
  powerTierReached: number;
  maxMultiplier: number;
  powerTilesClaimed: [number, number];
  comebackWinner: boolean;
  /** Legacy compatibility fields */
  lowestHp: [number, number];
  clutchSide: number | null;
  clutchHp: number | null;
  clutchTime: number | null;
  lastStandSide: 0 | 1 | null;
  lastStandTime: number | null;
  lowHpSeen: [boolean, boolean];
  lowHpRecovered: [boolean, boolean];
  sub15ComebackSides: [boolean, boolean];
  clutchWinner: boolean;
  wallSlams: [number, number];
  parries: number;
  clonesSpawned: number;
  swaps: number;
  koTime: number | null;
  finalHp: [number, number];
  maxObservedSpeed: number;
  minObservedSpeed: number;
}

export interface ScalePill {
  label: string;
  value: string;
}

const TAU = Math.PI * 2;

function normAngle(a: number): number {
  const r = a % TAU;
  return r < 0 ? r + TAU : r;
}

function angleDiff(a: number, b: number): number {
  return Math.atan2(Math.sin(a - b), Math.cos(a - b));
}

function makeKit(def: FighterDef, overrides: Partial<FighterKit> = {}): FighterKit {
  return {
    defId: def.id,
    archetype: def.archetype,
    behavior: def.behavior,
    weapon: { ...def.weapon },
    tuning: { ...def.tuning },
    scaling: { ...def.scaling },
    hitCount: 0,
    bonusDamage: 0,
    speedStacks: 0,
    bowHits: 0,
    bowBonusArrows: 0,
    cloneHits: 0,
    cloneSpawnTimer: 1.2,
    boomCatches: 0,
    venomApplied: 0,
    poisonDropTimer: 0.4,
    siphonTimer: 0.7,
    laserChargeTime: def.tuning.chargeBase ?? 1.15,
    fireTimer: 0,
    chargeTimer: 0,
    magnetTimer: 0,
    magnetMode: 'pull',
    parryTimer: 0,
    auraAccum: 0,
    auraSfxT: 0,
    bladeGrow: 1,
    charge: 0,
    laserShots: 0,
    parryCharge: 0,
    boomGlaives: 1,
    boomHits: 0,
    pulseCount: 0,
    wildIs: def.behavior === 'wildcard',
    wildForm: null,
    wildTimer: 0,
    wildSwaps: 0,
    cooldowns: new Map(),
    ...overrides,
  };
}

const MELEE_BEHAVIORS: ReadonlySet<BehaviorKind> = new Set(['melee', 'scythe', 'clone', 'poison', 'shield', 'magnet']);

/** Legacy no-op overdrive shim (V3 uses 5-second doubling + territory comeback instead of HP overdrive). */
export function overdriveFor(_body: FighterBody) {
  return { tier: 0 as const, speed: 1, power: 1, crit: false, frac: 1, lastStand: false };
}

export function slamMultFor(kit: FighterKit): number {
  return (kit.tuning.slamMult ?? 1.8) + (kit.tuning.slamStep ?? 0.7) * Math.min(2, Math.floor(kit.hitCount / 4));
}

export function arrowCountFor(weaponCount: number, bowHits = 0): number {
  return clamp(weaponCount + Math.floor(bowHits / 28), 1, 16);
}

export function vampireLifestealFor(hitCount: number): number {
  return hitCount >= 8 ? 0.65 : hitCount >= 4 ? 0.45 : 0.25;
}

/* ------------------------------------------------------------------ */
/* MatchEngine (V3 Territory Conquest + 5s Doubling + Directional AI)  */
/* ------------------------------------------------------------------ */

export class MatchEngine implements EscalationHost {
  readonly defs: [FighterDef, FighterDef];
  readonly chaos: ChaosRuleId;
  readonly seed: number;
  readonly rng: Rng;
  readonly escalation = new Escalation();
  readonly territory: TerritoryGrid;
  readonly sideColors: [string, string];
  readonly sideAccents: [string, string];
  readonly arena: Rect = { ...ARENA };

  bodies: FighterBody[] = [];
  projectiles: Projectile[] = [];
  beams: Beam[] = [];
  pillars: Pillar[] = [];
  crate: CrateState | null = null;

  time = 0;
  frame = 0;
  finished = false;
  timedOut = false;
  winnerSide: 0 | 1 | null = null;
  koTime: number | null = null;
  hitstopFrames = 0;

  /** V3 5-second synchronized exponential doubling state (1x -> 2x -> 4x ... -> 128x). */
  powerTier = 0;
  nextDoubleAt = DOUBLE_INTERVAL_SECONDS;

  events: EngineEvent[] = [];
  private eventSeq = 0;
  private collectEvents: boolean;
  private nextUid = 1;
  private nextProjUid = 1;
  private nextBeamUid = 1;

  // Chaos state
  private hazardStep = 0;
  private nextHazardAt = LAVA_STEP_SECONDS;
  private hazardInset = 0;
  private nextSwapAt = WEAPON_SWAP_SECONDS;
  private swaps = 0;
  private speedBoost = 1;
  private clashCounter = 0;

  // Stats
  private hits: [number, number] = [0, 0];
  private firstHitSide: 0 | 1 | null = null;
  private firstHitTime: number | null = null;
  private firstHitName = '';
  private firstHitScaleLabel = '';
  private lowestTerritoryPct: [number, number] = [50, 50];
  private powerTilesClaimed: [number, number] = [0, 0];
  private wallSlams: [number, number] = [0, 0];
  private parries = 0;
  private clonesSpawned = 0;
  private maxObservedSpeed = 0;
  private minObservedSpeed = Number.POSITIVE_INFINITY;
  private speedObserved = false;
  private hitstopPending = 0;

  constructor(defA: FighterDef, defB: FighterDef, chaos: ChaosRuleId, seed: number, opts: MatchOptions = {}) {
    this.defs = [defA, defB];
    this.chaos = chaos;
    this.seed = seed >>> 0;
    this.collectEvents = opts.collectEvents ?? true;
    this.territory = new TerritoryGrid(this.collectEvents);
    this.rng = new Rng(hashSeed(this.seed, 0x51f15e));

    const [colA, colB] = resolveTerritoryColors(defA.color, defB.color);
    this.sideColors = [colA, colB];
    this.sideAccents = [
      colA === defA.color ? defA.accent : shadeHex(colA, 1.35),
      colB === defB.color ? defB.accent : shadeHex(colB, 1.35),
    ];

    const cx = this.arena.x + this.arena.w / 2;
    const cy = this.arena.y + this.arena.h / 2;

    if (chaos === 'boss_vs_minis') {
      this.setupBossMode(defA, defB, cx, cy);
    } else {
      this.setupDuel(defA, defB, cx, cy);
    }

    if (chaos === 'ricochet_madness') {
      this.pillars = [
        { x: cx - 145, y: cy - 135, r: 34 },
        { x: cx + 145, y: cy - 135, r: 34 },
        { x: cx, y: cy + 145, r: 34 },
      ];
    }

    // Wildcard starts in a deterministic random weapon form.
    for (const b of this.bodies) {
      if (b.kit.wildIs && !b.kit.wildForm) {
        const form = this.rng.pick(WILD_FORMS);
        this.setWildForm(b, form, false);
      }
    }
  }

  get powerMult(): number {
    // Physical power: real weapon instances double each tier, capped at 16 (Hammer 8).
    return Math.min(16, Math.pow(2, Math.min(4, this.powerTier)));
  }

  /** Sublinear geometric territory scale factor derived from 5-second powerTier (locked 60 FPS). */
  captureScaleFor(body: FighterBody): number {
    const t = Math.min(MAX_POWER_TIER, this.powerTier);
    // Small linear growth only. All territory comes from physical footprint, weapons, beams and projectiles.
    const tierScale = 1 + 0.35 * t;
    const overclock = body.overclockTimer > 0 ? 1.35 : 1.0;
    const roleBoost = body.role === 'boss' ? 1.2 : body.isMini ? 0.55 : 1.0;
    // Physical momentum: sweep reach follows the ground a side holds.
    // At 50/50 the multiplier is 1.0; a side near 96% sweeps ~1.7x wider, a cornered side ~0.3x.
    const share = this.territory.pct(body.side) / 100;
    const leadReach = 0.25 + 1.5 * share;
    return clamp(tierScale * overclock * roleBoost * leadReach, 0.42, 6.0);
  }

  /* ----------------------- Wildcard morphing ----------------------- */

  private setWildForm(body: FighterBody, form: Archetype, announce: boolean): void {
    const src = getFighter(form);
    if (!src) return;
    const old = body.kit;
    const fresh = makeKit(src, {
      wildIs: true,
      wildForm: form,
      wildTimer: 0,
      wildSwaps: old.wildSwaps,
      hitCount: old.hitCount,
      cooldowns: old.cooldowns,
      tuning: { ...src.tuning, wildBonus: old.tuning.wildBonus ?? 0.04, wildEvery: old.tuning.wildEvery ?? 5 },
    });
    fresh.fireTimer = fresh.weapon.fireInterval * 0.45;
    fresh.chargeTimer = 0;
    fresh.magnetMode = 'pull';
    body.kit = fresh;
    if (announce) {
      body.spinMult = Math.min(2.4, body.spinMult * 1.05);
      this.emit('weapon_swap', { side: body.side, uid: body.uid, x: body.x, y: body.y, value: src.name });
    }
  }

  /** Laser beam count scales asymmetrically with 5s doubling (1 -> 2 -> 3). */
  laserBeamCount(body: FighterBody): number {
    return clamp(body.weaponCount + (body.overclockTimer > 0 ? 1 : 0), 1, 16);
  }

  /* ---------------------------- setup ---------------------------- */

  private createBody(def: FighterDef, side: 0 | 1, role: BodyRole, kit: FighterKit, init: Partial<FighterBody>): FighterBody {
    const x = init.x ?? 540;
    const y = init.y ?? 895;
    return {
      uid: this.nextUid++,
      side,
      defId: def.id,
      name: def.name,
      role,
      emblem: def.archetype,
      color: this.sideColors[side],
      accent: this.sideAccents[side],
      kit,
      steering: createSteeringState(def.archetype, this.rng),
      aiLocked: false,
      telegraphRatio: 0,
      overclockTimer: 0,
      x,
      y,
      prevX: x,
      prevY: y,
      vx: 0,
      vy: 0,
      radius: def.radius,
      angle: this.rng.range(0, TAU),
      weaponAngle: this.rng.range(0, TAU),
      hp: 100,
      maxHp: 100,
      shield: 0,
      baseSpeed: def.baseSpeed,
      speedMult: 1,
      damageMult: 1,
      sizeMult: 1,
      spinMult: 1,
      buffs: [],
      venomStacks: 0,
      venomSourceSide: null,
      venomAccum: 0,
      venomSfxT: 0,
      lavaAccum: 0,
      lavaSfxT: 0,
      hammerMark: null,
      stunTimer: 0,
      flashFrames: 0,
      squashFrames: 0,
      squashNx: 0,
      squashNy: 0,
      bounceCooldown: 0,
      pillarCooldown: 0,
      lastHitTime: -10,
      alive: true,
      isMini: role === 'clone' || role === 'swarm',
      lastStandUsed: false,
      lastStandTimer: 0,
      lastStandFlash: 0,
      weaponCount: 1,
      seekLockTimer: 0,
      tierPulse: 0,
      ...init,
    };
  }

  private setupDuel(defA: FighterDef, defB: FighterDef, cx: number, cy: number): void {
    const jitter = 28;
    // Side A spawns inside its top 50% territory; Side B spawns inside its bottom 50% territory.
    const ax = cx + this.rng.range(-160, 160);
    const ay = cy - 260 + this.rng.range(-jitter, jitter);
    const bx = cx + this.rng.range(-160, 160);
    const by = cy + 260 + this.rng.range(-jitter, jitter);

    const angA = this.rng.range(0.35, Math.PI - 0.35);
    const angB = this.rng.range(Math.PI + 0.35, TAU - 0.35);
    const spA = defA.baseSpeed;
    const spB = defB.baseSpeed;

    const bodyA = this.createBody(defA, 0, 'primary', makeKit(defA), {
      x: ax,
      y: ay,
      prevX: ax,
      prevY: ay,
      vx: Math.cos(angA) * spA,
      vy: Math.sin(angA) * spA,
      baseSpeed: defA.baseSpeed,
    });
    const bodyB = this.createBody(defB, 1, 'primary', makeKit(defB), {
      x: bx,
      y: by,
      prevX: bx,
      prevY: by,
      vx: Math.cos(angB) * spB,
      vy: Math.sin(angB) * spB,
      baseSpeed: defB.baseSpeed,
    });

    this.initRangedTimers([bodyA, bodyB]);
    this.bodies = [bodyA, bodyB];
  }

  private setupBossMode(defA: FighterDef, defB: FighterDef, cx: number, cy: number): void {
    const bossKit = makeKit(defA, {
      weapon: {
        ...defA.weapon,
        hitInterval: defA.weapon.hitInterval * 0.85,
        knockback: defA.weapon.knockback * 0.9,
        fireInterval: defA.weapon.fireInterval * 0.85,
        projectileSpeed: defA.weapon.projectileSpeed * 0.95,
      },
      laserChargeTime: (defA.tuning.chargeBase ?? 1.15) * 0.85,
    });
    const bossAngle = this.rng.range(0, TAU);
    const boss = this.createBody(defA, 0, 'boss', bossKit, {
      x: cx,
      y: cy - 210,
      prevX: cx,
      prevY: cy - 210,
      vx: Math.cos(bossAngle) * 340,
      vy: Math.sin(bossAngle) * 340,
      radius: 54,
      baseSpeed: 340,
      damageMult: 1.45,
      sizeMult: 1.45,
    });
    this.initRangedTimers([boss]);
    this.bodies.push(boss);

    const offset = this.rng.range(0, TAU);
    for (let i = 0; i < 12; i++) {
      const a = offset + (i / 12) * TAU;
      const x = clamp(cx + Math.cos(a) * 260, this.arena.x + 40, this.arena.x + this.arena.w - 40);
      const y = clamp(cy + 200 + Math.sin(a) * 180, this.arena.y + 40, this.arena.y + this.arena.h - 40);
      const miniKit = makeKit(defB, {
        weapon: {
          ...defB.weapon,
          hitInterval: Math.max(0.55, defB.weapon.hitInterval * 1.35),
          knockback: defB.weapon.knockback * 0.5,
          fireInterval: defB.weapon.fireInterval * 1.8,
          projectileSpeed: defB.weapon.projectileSpeed * 0.9,
        },
        laserChargeTime: (defB.tuning.chargeBase ?? 1.15) * 2.2,
      });
      const mini = this.createBody(defB, 1, 'swarm', miniKit, {
        x,
        y,
        prevX: x,
        prevY: y,
        vx: Math.cos(a + 1.5) * 420,
        vy: Math.sin(a + 1.5) * 420,
        radius: 18,
        baseSpeed: 480,
        damageMult: 0.45,
        sizeMult: 0.72,
        spinMult: 1.25,
      });
      this.initRangedTimers([mini]);
      this.bodies.push(mini);
    }
  }

  private initRangedTimers(bodies: FighterBody[]): void {
    for (const b of bodies) {
      const kit = b.kit;
      if (kit.behavior === 'bow' || kit.behavior === 'boomerang') {
        kit.fireTimer = kit.weapon.fireInterval * this.rng.range(0.25, 0.7);
      }
      if (kit.behavior === 'laser') {
        kit.chargeTimer = 0;
      }
      if (kit.behavior === 'magnet') {
        kit.magnetMode = 'pull';
        kit.magnetTimer = 0;
      }
    }
  }

  /* ------------------------- public helpers ------------------------ */

  getPrimary(side: number): FighterBody | null {
    return this.bodies.find((b) => b.side === side && (b.role === 'primary' || b.role === 'boss')) ?? null;
  }

  bodyByUid(uid: number): FighterBody | null {
    return this.bodies.find((b) => b.uid === uid) ?? null;
  }

  aliveCount(side: 0 | 1): number {
    return this.bodies.filter((b) => b.alive && b.side === side && (b.role === 'primary' || b.role === 'boss' || b.role === 'swarm')).length;
  }

  teamHp(side: 0 | 1): number {
    return Math.round(this.territory.pct(side) * 10);
  }

  teamMaxHp(_side: 0 | 1): number {
    return 1000;
  }

  get bounds(): { left: number; right: number; top: number; bottom: number; cx: number; cy: number } {
    const inset = this.escalation.wallInset;
    const left = this.arena.x + inset;
    const right = this.arena.x + this.arena.w - inset;
    const top = this.arena.y + inset;
    const bottom = this.arena.y + this.arena.h - inset;
    return { left, right, top, bottom, cx: (left + right) / 2, cy: (top + bottom) / 2 };
  }

  get crateSpawnedAt(): number | null {
    return null;
  }

  get hazardInsetPx(): number {
    return this.hazardInset;
  }

  get hazardStepCount(): number {
    return this.hazardStep;
  }

  get speedBoostFactor(): number {
    return this.speedBoost;
  }

  get clashCount(): number {
    return this.clashCounter;
  }

  drainEvents(): EngineEvent[] {
    const out = this.events;
    this.events = [];
    return out;
  }

  private emit(type: EngineEventType, data: Omit<EngineEvent, 'id' | 't' | 'type'> = {}): void {
    if (!this.collectEvents) return;
    this.events.push({ id: ++this.eventSeq, t: this.time, type, ...data });
  }

  /* ---------------- EscalationHost stubs (V3 uses 5s doubling + Power Tiles) ---------------- */

  spawnCrate(): void {}
  forceSpawnCrate(): boolean {
    return false;
  }
  trailingSide(): 0 | 1 | null {
    const p0 = this.territory.pct(0);
    const p1 = this.territory.pct(1);
    if (Math.abs(p0 - p1) < 0.01) return null;
    return p0 < p1 ? 0 : 1;
  }
  grantCrate(): void {}
  onSuddenDeath(): void {}
  onDamageScale(): void {}
  onCrateExpire(): void {}

  /* ----------------------- Territory Capture Helpers ----------------------- */

  private claimTerritoryCircle(side: 0 | 1, x: number, y: number, r: number): number {
    return this.territory.claimCircle(x, y, r, side);
  }

  private claimTerritoryLine(side: 0 | 1, x0: number, y0: number, x1: number, y1: number, hw: number): number {
    return this.territory.claimLine(x0, y0, x1, y1, hw, side);
  }

  /* ------------------------------ step ----------------------------- */

  step(): void {
    if (this.finished) return;
    if (this.hitstopFrames > 0) {
      this.hitstopFrames--;
      return;
    }

    this.time += DT;
    this.frame++;
    this.hitstopPending = 0;

    // 1. Per-body timers & cooldowns.
    for (const b of this.bodies) {
      b.prevX = b.x;
      b.prevY = b.y;
      if (b.bounceCooldown > 0) b.bounceCooldown--;
      if (b.pillarCooldown > 0) b.pillarCooldown--;
      // Snap countdown timers to 0 when they expire: float residue (e.g. 4.9e-17) would keep
      // the timer "> 0" and skip the MIN_SPEED clamp for one frame after the lock ends.
      if (b.stunTimer > 0) b.stunTimer = Math.max(0, b.stunTimer - DT) < 1e-6 ? 0 : b.stunTimer - DT;
      if (b.seekLockTimer > 0) b.seekLockTimer = Math.max(0, b.seekLockTimer - DT) < 1e-6 ? 0 : b.seekLockTimer - DT;
      if (b.tierPulse > 0) b.tierPulse = Math.max(0, b.tierPulse - DT);
      if (b.overclockTimer > 0) b.overclockTimer = Math.max(0, b.overclockTimer - DT);
      if (b.flashFrames > 0) b.flashFrames--;
      if (b.squashFrames > 0) b.squashFrames--;
      for (const [key, cd] of b.kit.cooldowns) {
        const next = cd - DT;
        if (next <= 0) b.kit.cooldowns.delete(key);
        else b.kit.cooldowns.set(key, next);
      }
      if (b.kit.parryTimer > 0) b.kit.parryTimer = Math.max(0, b.kit.parryTimer - DT);
    }

    // 2. Synchronized 5-Second Exponential Power Doubling + Chaos Timers.
    this.updateFiveSecondDoubling();
    this.updateChaosTimers();

    // 3. Tick Territory Grid (flip-pop animations, toxic pool bleed, Power-Up Tiles).
    const poisonBleedRate = 2.35 * Math.pow(1.52, Math.min(6, this.powerTier));
    const { spawnedPowerTile } = this.territory.step(this.time, this.rng, poisonBleedRate);
    if (spawnedPowerTile) {
      this.emit('power_tile_spawn', {
        x: this.territory.tileCenterX(spawnedPowerTile.col),
        y: this.territory.tileCenterY(spawnedPowerTile.row),
        kind: spawnedPowerTile.kind,
      });
    }

    // 4. Continuous forces (Magnet pull/repel rings, shrinking lava inward push) + Directional AI Steering.
    this.applyContinuousForces();
    const bounds = this.bounds;
    for (const b of this.bodies) {
      if (!b.alive) continue;
      const enemy = this.getPrimary(1 - b.side) ?? this.bodies.find((e) => e.alive && e.side !== b.side) ?? null;
      applyDirectionalSteering(b, enemy, this.territory, bounds, this.time, DT, this.powerTier, this.rng, (bd) =>
        this.clampSpeed(bd),
      );
    }

    // 5. Integrate positions & spin weapons.
    for (const b of this.bodies) {
      if (!b.alive) continue;
      b.x += b.vx * DT;
      b.y += b.vy * DT;
      b.angle = normAngle(b.angle + b.kit.weapon.spin * 0.14 * DT * b.spinMult);
    }

    // 6. Wall collisions, pillars & body-body collisions (with Territory Shockwave on collision).
    for (const b of this.bodies) {
      if (b.alive) this.resolveWalls(b);
    }
    for (let iter = 0; iter < 24; iter++) {
      for (const b of this.bodies) {
        if (b.alive) this.resolvePillars(b);
      }
      const hadOverlap = this.resolveBodyCollisions();
      for (const b of this.bodies) {
        if (b.alive) this.constrainOnly(b);
      }
      if (!hadOverlap && !this.hasAnyOverlap()) break;
    }

    // 7. Footprint territory painting + Power-Up Tile triggers + Weapon territory painting.
    for (const b of this.bodies) {
      if (!b.alive) continue;
      this.paintBodyFootprint(b);
      this.checkPowerTilePickup(b);
      this.updateSpecial(b);
    }
    for (const b of this.bodies) {
      if (!b.alive) continue;
      if (MELEE_BEHAVIORS.has(b.kit.behavior)) this.updateMelee(b);
    }
    this.updateProjectiles();
    this.updateBeams();

    // 8. Lava hazard territory burn (in shrinking_lava chaos rule).
    this.updateLavaTerritory();

    // 9. Speed clamps.
    for (const b of this.bodies) {
      if (b.alive) this.clampSpeed(b);
    }

    // 10. Hitstop & territory low-water tracking.
    if (this.hitstopPending > 0) {
      // 35 ms freeze at 60 FPS (2 frames); heavy hammer slam gets a hard 4 frames.
      this.hitstopFrames = Math.min(4, Math.max(this.hitstopPending, HITSTOP_35MS_FRAMES));
    }
    for (const side of [0, 1] as const) {
      const p = this.territory.pct(side);
      if (p < this.lowestTerritoryPct[side]) this.lowestTerritoryPct[side] = p;
    }

    // 11. Win condition: 100% Territory Conquest!
    this.checkMatchEnd();
  }

  private updateFiveSecondDoubling(): void {
    while (this.time >= this.nextDoubleAt && this.powerTier < MAX_POWER_TIER) {
      this.powerTier++;
      this.nextDoubleAt = this.powerTier >= MAX_POWER_TIER ? Number.POSITIVE_INFINITY : this.nextDoubleAt + DOUBLE_INTERVAL_SECONDS;
      const mult = this.powerMult;
      this.emit('power_double', { value: `${mult}x`, damage: mult, x: this.bounds.cx, y: this.bounds.cy });
      this.applyTierDoubling();
    }
  }

  /** Physical 5-second doubling: every primary gains real weapon instances (1 -> 2 -> 4 -> 8 -> 16). */
  private applyTierDoubling(): void {
    const cap = Math.min(16, Math.pow(2, Math.min(4, this.powerTier)));
    for (const b of this.bodies) {
      if (!b.alive || b.isMini) continue;
      const arch = b.kit.archetype;
      const hammer = arch === 'hammer';
      b.weaponCount = Math.min(hammer ? 8 : 16, cap);
      b.tierPulse = 0.5;
      b.flashFrames = Math.max(b.flashFrames, 2);

      if (arch === 'sword') {
        b.sizeMult = Math.min(1.52, b.sizeMult * 1.05);
      } else if (arch === 'dagger') {
        b.spinMult = Math.min(3.4, b.spinMult * 1.18);
        b.speedMult = Math.min(1.45, b.speedMult * 1.06);
      } else if (arch === 'hammer') {
        b.sizeMult = Math.min(1.78, b.sizeMult * 1.08);
      } else if (arch === 'shield') {
        b.sizeMult = Math.min(1.68, b.sizeMult * 1.07);
      } else if (arch === 'boomerang') {
        b.sizeMult = Math.min(1.82, b.sizeMult * 1.08);
        b.kit.boomGlaives = b.weaponCount;
      } else if (arch === 'vampire') {
        b.sizeMult = Math.min(1.65, b.sizeMult * 1.06);
      } else if (b.kit.wildIs) {
        let next = this.rng.pick(WILD_FORMS);
        for (let i = 0; i < 5 && next === b.kit.wildForm; i++) next = this.rng.pick(WILD_FORMS);
        b.kit.wildSwaps++;
        b.steering.wildIndex++;
        this.setWildForm(b, next, true);
        b.weaponCount = Math.min(16, cap);
      }
    }
  }

  private updateChaosTimers(): void {
    if (this.chaos === 'shrinking_lava') {
      while (this.time >= this.nextHazardAt) {
        this.hazardStep++;
        this.hazardInset = Math.min(LAVA_STEP_CAP, this.hazardInset + LAVA_STEP_PX);
        this.emit('lava_spread', { value: String(this.hazardInset), x: this.bounds.cx, y: this.bounds.cy });
        this.nextHazardAt += LAVA_STEP_SECONDS;
      }
    } else if (this.chaos === 'weapon_swap') {
      while (this.time >= this.nextSwapAt) {
        this.nextSwapAt += WEAPON_SWAP_SECONDS;
        this.performWeaponSwap();
      }
    }
  }

  private performWeaponSwap(): void {
    const a = this.getPrimary(0);
    const b = this.getPrimary(1);
    if (!a || !b || !a.alive || !b.alive) return;
    const oldArchA = a.kit.archetype;
    const oldArchB = b.kit.archetype;
    const srcA = getFighter(oldArchB) ?? this.defs[1];
    const srcB = getFighter(oldArchA) ?? this.defs[0];
    const freshA = makeKit(srcA);
    const freshB = makeKit(srcB);
    freshA.fireTimer = freshA.weapon.fireInterval * 0.45;
    freshB.fireTimer = freshB.weapon.fireInterval * 0.45;
    a.kit = freshA;
    b.kit = freshB;
    a.steering = createSteeringState(srcA.archetype, this.rng);
    b.steering = createSteeringState(srcB.archetype, this.rng);
    this.swaps++;
    this.emit('weapon_swap', { side: 0, x: a.x, y: a.y, value: srcA.name });
    this.emit('weapon_swap', { side: 1, x: b.x, y: b.y, value: srcB.name });
  }

  private paintBodyFootprint(body: FighterBody): void {
    if (body.stunTimer > 0) return;
    const cap = this.captureScaleFor(body);
    const footR =
      body.role === 'clone'
        ? body.radius * (1.24 + 0.22 * Math.sqrt(cap))
        : body.isMini
          ? body.radius * 0.65
          : body.radius * (0.76 + 0.14 * Math.sqrt(cap));
    const flipped = this.claimTerritoryCircle(body.side, body.x, body.y, footR);

    // Shield Bulldozer pushes a focused frontline phalanx wave ahead of its facing.
    if (body.kit.behavior === 'shield' && !body.isMini) {
      const ang = Math.hypot(body.vx, body.vy) > 20 ? Math.atan2(body.vy, body.vx) : body.weaponAngle;
      const wx = body.x + Math.cos(ang) * (body.radius + 22);
      const wy = body.y + Math.sin(ang) * (body.radius + 22);
      const waveR = clamp(26 + 7.5 * cap, 26, 98);
      this.claimTerritoryCircle(body.side, wx, wy, waveR);
    }

    if (flipped > 0 && this.firstHitSide === null) {
      this.recordFirstStrike(body.side, body);
    }
  }

  private checkPowerTilePickup(body: FighterBody): void {
    const res = this.territory.triggerPowerTileNear(body.x, body.y, body.radius, body.side);
    if (!res) return;
    this.powerTilesClaimed[body.side]++;
    const cx = this.territory.tileCenterX(res.tile.col);
    const cy = this.territory.tileCenterY(res.tile.row);
    if (res.tile.kind === 'overclock') {
      body.overclockTimer = 3.5;
    }
    this.emit('power_tile_collect', {
      side: body.side,
      x: cx,
      y: cy,
      kind: res.tile.kind,
      damage: res.flipped,
    });
  }

  private recordFirstStrike(side: 0 | 1, body?: FighterBody | null): void {
    if (this.firstHitSide !== null) return;
    this.firstHitSide = side;
    this.firstHitTime = this.time;
    const p = body ?? this.getPrimary(side);
    this.firstHitName = p ? p.name : this.defs[side].name;
    this.firstHitScaleLabel = p ? p.kit.scaling.label : '';
  }

  /* ------------------------- continuous forces --------------------- */

  private applyContinuousForces(): void {
    for (const m of this.bodies) {
      if (!m.alive || m.kit.behavior !== 'magnet' || m.stunTimer > 0) continue;
      const kit = m.kit;
      const t = kit.tuning;
      const cap = this.captureScaleFor(m);
      kit.magnetTimer += DT * (1 + 0.15 * this.powerTier);
      const pullS = Math.max(0.55, (t.pullSeconds ?? 1.45) - 0.1 * this.powerTier);
      const repelS = Math.max(0.32, (t.repelSeconds ?? 0.5) - 0.03 * this.powerTier);

      if (kit.magnetMode === 'pull' && kit.magnetTimer >= pullS) {
        kit.magnetMode = 'repel';
        kit.magnetTimer = 0;
        kit.pulseCount++;
        // Magnet concentric tile-flipping ring wave!
        const outerR = clamp((140 + 36 * cap) * (m.isMini ? 0.6 : 1), 98, 380);
        const innerR = Math.max(0, outerR - (55 + 12 * cap));
        const flipped = this.territory.claimRing(m.x, m.y, innerR, outerR, m.side);
        this.territory.claimCircle(m.x, m.y, m.radius * (1.28 + 0.26 * cap), m.side);
        if (flipped > 0) this.recordFirstStrike(m.side, m);

        for (const e of this.bodies) {
          if (!e.alive || e.side === m.side) continue;
          let dx = e.x - m.x;
          let dy = e.y - m.y;
          let d = Math.hypot(dx, dy);
          if (d < 1e-4) {
            dx = 1;
            dy = 0;
            d = 1;
          }
          const imp = (t.magnetRepel ?? 480) * (1 + 0.06 * this.powerTier);
          e.vx += (dx / d) * imp;
          e.vy += (dy / d) * imp;
          this.clampSpeed(e);
          this.setSquash(e, dx / d, dy / d);
          this.hits[m.side]++;
        }
        this.emit('repel', { side: m.side, x: m.x, y: m.y, damage: outerR });
      } else if (kit.magnetMode === 'repel' && kit.magnetTimer >= repelS) {
        kit.magnetMode = 'pull';
        kit.magnetTimer = 0;
      }

      if (kit.magnetMode === 'pull') {
        const accel = (t.magnetPull ?? 640) * (1 + 0.05 * this.powerTier);
        for (const e of this.bodies) {
          if (!e.alive || e.side === m.side) continue;
          let dx = m.x - e.x;
          let dy = m.y - e.y;
          const d = Math.hypot(dx, dy);
          if (d < 1e-4) continue;
          e.vx += (dx / d) * accel * DT;
          e.vy += (dy / d) * accel * DT;
        }
      }
    }

    // Lava hazard inward push.
    if (this.chaos === 'shrinking_lava' && this.hazardInset > 0) {
      const b = this.bounds;
      const l = b.left + this.hazardInset;
      const r = b.right - this.hazardInset;
      const t = b.top + this.hazardInset;
      const bt = b.bottom - this.hazardInset;
      for (const body of this.bodies) {
        if (!body.alive || !this.inHazard(body)) continue;
        const tx = clamp(body.x, l, r);
        const ty = clamp(body.y, t, bt);
        let dx = tx - body.x;
        let dy = ty - body.y;
        const d = Math.hypot(dx, dy);
        if (d > 1e-4) {
          body.vx += (dx / d) * 260 * DT;
          body.vy += (dy / d) * 260 * DT;
        }
      }
    }
  }

  private inHazard(body: FighterBody): boolean {
    if (this.chaos !== 'shrinking_lava' || this.hazardInset <= 0) return false;
    const b = this.bounds;
    const pad = body.radius * 0.5;
    return (
      body.x - pad < b.left + this.hazardInset ||
      body.x + pad > b.right - this.hazardInset ||
      body.y - pad < b.top + this.hazardInset ||
      body.y + pad > b.bottom - this.hazardInset
    );
  }

  private updateLavaTerritory(): void {
    if (this.chaos !== 'shrinking_lava' || this.hazardInset <= 0) return;
    if (this.frame % 24 !== 0 || this.time >= 32) return;
    const p0 = this.getPrimary(0);
    const p1 = this.getPrimary(1);
    if (!p0 || !p1) return;
    const d0 = Math.hypot(p0.x - this.bounds.cx, p0.y - this.bounds.cy);
    const d1 = Math.hypot(p1.x - this.bounds.cx, p1.y - this.bounds.cy);
    const centerSide: 0 | 1 = d0 <= d1 ? 0 : 1;
    const ringCols = Math.max(1, Math.floor(this.hazardInset / this.territory.tileW));
    for (let r = 0; r < this.territory.rows; r++) {
      for (let c = 0; c < this.territory.cols; c++) {
        if (r < ringCols || r >= this.territory.rows - ringCols || c < ringCols || c >= this.territory.cols - ringCols) {
          if (this.rng.chance(0.14)) this.territory.setOwner(c, r, centerSide);
        }
      }
    }
  }

  /* --------------------------- wall physics ------------------------ */

  private resolveWalls(body: FighterBody): void {
    const b = this.bounds;
    const r = body.radius;
    let bounced = false;
    let nx = 0;
    let ny = 0;
    let power = 0;

    if (body.x - r < b.left) {
      body.x = b.left + r;
      if (body.vx < 0) {
        power = Math.max(power, Math.abs(body.vx));
        body.vx = -body.vx * WALL_RESTITUTION;
      }
      nx = 1;
      bounced = true;
    } else if (body.x + r > b.right) {
      body.x = b.right - r;
      if (body.vx > 0) {
        power = Math.max(power, Math.abs(body.vx));
        body.vx = -body.vx * WALL_RESTITUTION;
      }
      nx = -1;
      bounced = true;
    }

    if (body.y - r < b.top) {
      body.y = b.top + r;
      if (body.vy < 0) {
        power = Math.max(power, Math.abs(body.vy));
        body.vy = -body.vy * WALL_RESTITUTION;
      }
      ny = 1;
      bounced = true;
    } else if (body.y + r > b.bottom) {
      body.y = b.bottom - r;
      if (body.vy > 0) {
        power = Math.max(power, Math.abs(body.vy));
        body.vy = -body.vy * WALL_RESTITUTION;
      }
      ny = -1;
      bounced = true;
    }

    if (!bounced) return;

    if (Math.abs(body.vx) < ANTI_VERTICAL_THRESHOLD) {
      const dir = body.x <= b.cx ? 1 : -1;
      body.vx = dir * ANTI_VERTICAL_IMPULSE;
    }
    this.clampSpeed(body);

    if (body.bounceCooldown <= 0) {
      body.bounceCooldown = 2;
      this.setSquash(body, nx, ny);
      this.emit('wall_bounce', { side: body.side, uid: body.uid, x: body.x, y: body.y, damage: power, kind: body.isMini ? 'mini' : 'wall' });

      // Hammer wall crash: shockwave FX and counter only. No hidden territory burst.
      if (body.kit.archetype === 'hammer') {
        this.wallSlams[body.side]++;
        this.emit('shockwave', { side: body.side, x: body.x, y: body.y, damage: 0, kind: 'hammer' });
      }

      // Hammer wall-slam mark on victim.
      if (body.hammerMark && body.hammerMark.bySide !== body.side && this.time <= body.hammerMark.expires) {
        const mark = body.hammerMark;
        body.hammerMark = null;
        const hammer = this.bodyByUid(mark.byUid);
        if (hammer && hammer.alive) {
          // The victim's own footprint painted the lane into the wall. The slam adds FX, not a magic cone.
          this.wallSlams[mark.bySide]++;
          this.hits[mark.bySide]++;
          this.emit('wall_slam', {
            side: mark.bySide,
            otherSide: body.side,
            x: body.x,
            y: body.y,
            damage: 0,
            heavy: true,
            uid: hammer.uid,
            targetUid: body.uid,
          });
          this.emit('shockwave', { side: mark.bySide, otherSide: body.side, x: body.x, y: body.y, damage: 0, kind: 'hammer' });
        }
      }
    }
  }

  private constrainOnly(body: FighterBody): void {
    const b = this.bounds;
    const r = body.radius;
    if (body.x - r < b.left) body.x = b.left + r;
    else if (body.x + r > b.right) body.x = b.right - r;
    if (body.y - r < b.top) body.y = b.top + r;
    else if (body.y + r > b.bottom) body.y = b.bottom - r;
  }

  private resolvePillars(body: FighterBody): void {
    if (this.pillars.length === 0) return;
    for (const p of this.pillars) {
      let dx = body.x - p.x;
      let dy = body.y - p.y;
      let d = Math.hypot(dx, dy);
      const minD = p.r + body.radius;
      if (d >= minD) continue;
      if (d < 1e-4) {
        dx = 1;
        dy = 0;
        d = 1;
      }
      const nx = dx / d;
      const ny = dy / d;
      body.x = p.x + nx * minD;
      body.y = p.y + ny * minD;
      const vn = body.vx * nx + body.vy * ny;
      if (vn < 0) {
        body.vx -= 2 * vn * nx;
        body.vy -= 2 * vn * ny;
      }
      if (body.pillarCooldown <= 0) {
        body.pillarCooldown = 0.12;
        const sp = Math.hypot(body.vx, body.vy);
        const boosted = clamp(Math.max(sp * PILLAR_SPEED_MULT, 520), MIN_SPEED, MAX_SPEED);
        if (sp > 1e-4) {
          body.vx = (body.vx / sp) * boosted;
          body.vy = (body.vy / sp) * boosted;
        }
        this.setSquash(body, nx, ny);
        this.emit('ricochet', { side: body.side, uid: body.uid, x: body.x, y: body.y, damage: boosted, kind: body.isMini ? 'mini' : 'pillar' });
      }
    }
  }

  private resolveBodyCollisions(): boolean {
    const bodies = this.bodies;
    let anyOverlap = false;
    for (let i = 0; i < bodies.length; i++) {
      const a = bodies[i];
      if (!a.alive) continue;
      for (let j = i + 1; j < bodies.length; j++) {
        const c = bodies[j];
        if (!c.alive) continue;
        let dx = c.x - a.x;
        let dy = c.y - a.y;
        let dist = Math.hypot(dx, dy);
        // Wide personal space: when not seek-locked, bodies keep 2.2x their size apart so they never stick.
        const personal = a.seekLockTimer <= 0 && c.seekLockTimer <= 0 ? 2.2 : 1.0;
        const minDist = (a.radius + c.radius) * personal;
        if (dist >= minDist - 1e-6) continue;
        anyOverlap = true;
        if (dist < 1e-4) {
          const ang = (a.uid * 2.399963 + c.uid * 1.618034) % TAU;
          dx = Math.cos(ang);
          dy = Math.sin(ang);
          dist = 1;
        }
        const nx = dx / dist;
        const ny = dy / dist;
        const overlap = minDist - dist;
        const ma = a.radius * a.radius;
        const mc = c.radius * c.radius;
        const pushA = (mc / (ma + mc)) * overlap;
        const pushC = (ma / (ma + mc)) * overlap;
        a.x -= nx * pushA;
        a.y -= ny * pushA;
        c.x += nx * pushC;
        c.y += ny * pushC;

        const rvx = c.vx - a.vx;
        const rvy = c.vy - a.vy;
        const vn = rvx * nx + rvy * ny;
        if (vn < 0) {
          const jImp = (-2 * vn) / (1 / ma + 1 / mc);
          a.vx -= (jImp / ma) * nx;
          a.vy -= (jImp / ma) * ny;
          c.vx += (jImp / mc) * nx;
          c.vy += (jImp / mc) * ny;
          this.setSquash(a, -nx, -ny);
          this.setSquash(c, nx, ny);

          if (a.side !== c.side) {
            // Hard elastic separation impulse: both bodies fly apart at >= 520 px/s and stop seeking for 0.55 s.
            const boost = (body: FighterBody, dirX: number, dirY: number): void => {
              const cur = body.vx * dirX + body.vy * dirY;
              const want = Math.max(ELASTIC_MIN_SPEED, cur);
              const delta = want - cur;
              body.vx += dirX * delta;
              body.vy += dirY * delta;
              body.seekLockTimer = Math.max(body.seekLockTimer, SEEK_LOCK_SECONDS);
              body.stunTimer = Math.max(body.stunTimer, TUMBLE_SECONDS);
              this.clampSpeed(body);
            };
            boost(a, -nx, -ny);
            boost(c, nx, ny);
            this.clashCounter++;
            if (this.chaos === 'speed_doubles') this.boostSpeedOnClash();
            this.emit('clash', { side: 0, x: (a.x + c.x) / 2, y: (a.y + c.y) / 2, damage: 0 });
          }
        }
        this.clampSpeed(a);
        this.clampSpeed(c);
      }
    }
    return anyOverlap;
  }

  private hasAnyOverlap(): boolean {
    const bodies = this.bodies;
    for (let i = 0; i < bodies.length; i++) {
      const a = bodies[i];
      if (!a.alive) continue;
      for (let j = i + 1; j < bodies.length; j++) {
        const c = bodies[j];
        if (!c.alive) continue;
        const dx = c.x - a.x;
        const dy = c.y - a.y;
        const personal = a.seekLockTimer <= 0 && c.seekLockTimer <= 0 ? 2.2 : 1.0;
        const minDist = (a.radius + c.radius) * personal;
        if (dx * dx + dy * dy < (minDist - 1e-6) * (minDist - 1e-6)) return true;
      }
    }
    return false;
  }

  private clampSpeed(b: FighterBody): void {
    if (b.aiLocked) return;
    let sp = Math.hypot(b.vx, b.vy);
    if (sp > MAX_SPEED) {
      const k = MAX_SPEED / sp;
      b.vx *= k;
      b.vy *= k;
      sp = MAX_SPEED;
    } else if (sp < MIN_SPEED && b.stunTimer <= 0 && b.seekLockTimer <= 0) {
      if (sp < 1e-6) {
        const ang = b.weaponAngle;
        b.vx = Math.cos(ang) * MIN_SPEED;
        b.vy = Math.sin(ang) * MIN_SPEED;
      } else {
        const k = MIN_SPEED / sp;
        b.vx *= k;
        b.vy *= k;
      }
      sp = MIN_SPEED;
    }
    if (sp > this.maxObservedSpeed) this.maxObservedSpeed = sp;
    if (this.time > 0.2 && !b.isMini) {
      if (!this.speedObserved || sp < this.minObservedSpeed) this.minObservedSpeed = sp;
      this.speedObserved = true;
    }
  }

  private setSquash(body: FighterBody, nx: number, ny: number): void {
    body.squashFrames = 6;
    body.squashNx = nx;
    body.squashNy = ny;
  }

  /* ---------------------------- specials --------------------------- */

  private updateSpecial(body: FighterBody): void {
    const kit = body.kit;
    const cap = this.captureScaleFor(body);

    // Clone periodic mitosis spawning (real clone count doubles every 5 s, up to 16 per side).
    if (kit.behavior === 'clone' && !body.isMini) {
      kit.cloneSpawnTimer -= DT * (1 + 0.25 * Math.min(7, this.powerTier));
      if (kit.cloneSpawnTimer <= 0) {
        kit.cloneSpawnTimer = Math.max(0.65, 1.45 - 0.12 * Math.min(7, this.powerTier));
        const before = this.bodies.length;
        this.spawnClone(body);
        // New clones start with the same physical weapon count as their owner.
        if (this.bodies.length > before) {
          const mini = this.bodies[this.bodies.length - 1];
          mini.weaponCount = 1;
        }
      }
    }

    // Poison drops bubbling acid bio-pools along the contested frontline border.
    if (kit.behavior === 'poison' && !body.isMini) {
      kit.poisonDropTimer -= DT * (1 + 0.17 * Math.min(7, this.powerTier));
      if (kit.poisonDropTimer <= 0) {
        kit.poisonDropTimer = Math.max(0.38, 0.92 - 0.08 * Math.min(7, this.powerTier));
        const poolR = clamp(34 + 9.5 * cap, 32, 98);
        const maxPools = clamp(3 + Math.floor(Math.min(7, this.powerTier) / 2), 3, 7);
        this.territory.addToxicPool(body.side, body.x, body.y, poolR, maxPools);
      }
    }

    // Vampire periodic crimson siphon tendrils stealing tiles out from under enemy fighter!
    if (kit.behavior === 'scythe' && !body.isMini) {
      kit.siphonTimer -= DT * (1 + 0.14 * Math.min(7, this.powerTier));
      if (kit.siphonTimer <= 0) {
        kit.siphonTimer = Math.max(0.75, 1.55 - 0.1 * Math.min(7, this.powerTier));
        const enemy = this.getPrimary(1 - body.side);
        if (enemy && enemy.alive) {
          // One crimson bat per physical scythe (doubles 1 -> 2 -> 4 -> 8 -> 16).
          const tendrils = clamp(body.weaponCount, 1, 16);
          for (let k = 0; k < tendrils; k++) {
            const a = (k / tendrils) * TAU + this.time * 1.7;
            this.emit('heal', {
              side: body.side,
              uid: body.uid,
              x: body.x + Math.cos(a) * (18 + 6 * (k % 4)),
              y: body.y + Math.sin(a) * (18 + 6 * (k % 4)),
              toX: enemy.x,
              toY: enemy.y,
              damage: 4,
              kind: 'lifesteal',
            });
          }
        }
      }
    }

    switch (kit.behavior) {
      case 'shield':
        this.updateShield(body);
        break;
      case 'bow':
        this.updateBow(body);
        break;
      case 'boomerang':
        this.updateBoomerangThrow(body);
        break;
      case 'laser':
        this.updateLaser(body);
        break;
      default:
        break;
    }
  }

  private rotateFreeWeapon(body: FighterBody): void {
    body.weaponAngle = normAngle(body.weaponAngle + body.kit.weapon.spin * body.spinMult * DT);
  }

  private enemyBodies(side: 0 | 1): FighterBody[] {
    return this.bodies.filter((b) => b.alive && b.side !== side);
  }

  private aimAngleAt(body: FighterBody, target: { x: number; y: number }): number {
    return Math.atan2(target.y - body.y, target.x - body.x);
  }

  /* ---- Shield: frontline bulldozer wave, melee parry, reflect shots ---- */
  private updateShield(body: FighterBody): void {
    const kit = body.kit;
    const w = kit.weapon;
    const t = kit.tuning;
    const stunned = body.stunTimer > 0;
    const spin = w.spin * body.spinMult * (1 + 0.1 * this.powerTier) * (stunned ? 0.2 : 1);
    body.weaponAngle = normAngle(body.weaponAngle + spin * DT);

    const halfArc = t.shieldArc ?? 1.1;
    const outer = (w.orbit + w.reach) * body.sizeMult + 8;
    const inner = body.radius * 0.5;
    const arcCenter = body.weaponAngle;

    if (stunned || kit.parryTimer > 0) {
      this.reflectProjectilesForShield(body, halfArc, outer, inner, false);
      return;
    }

    for (const e of this.enemyBodies(body.side)) {
      if (!MELEE_BEHAVIORS.has(e.kit.behavior)) continue;
      const tipR = (e.kit.weapon.orbit + e.kit.weapon.reach * (e.kit.bladeGrow || 1)) * e.sizeMult;
      const tx = e.x + Math.cos(e.weaponAngle) * tipR;
      const ty = e.y + Math.sin(e.weaponAngle) * tipR;
      const dx = tx - body.x;
      const dy = ty - body.y;
      const d = Math.hypot(dx, dy);
      if (d < inner || d > outer + 14) continue;
      if (Math.abs(angleDiff(Math.atan2(dy, dx), arcCenter)) > halfArc * 0.9) continue;

      kit.parryTimer = Math.max(0.32, (t.parryCooldown ?? 0.85) - 0.06 * this.powerTier);
      this.parries++;
      kit.hitCount++;
      this.hits[body.side]++;
      const dxe = (e.x - body.x) / (Math.hypot(e.x - body.x, e.y - body.y) || 1);
      const dye = (e.y - body.y) / (Math.hypot(e.x - body.x, e.y - body.y) || 1);
      const cur = e.vx * dxe + e.vy * dye;
      const kick = Math.max(ELASTIC_MIN_SPEED, cur);
      e.vx += dxe * (kick - cur);
      e.vy += dye * (kick - cur);
      this.clampSpeed(e);
      e.stunTimer = Math.max(e.stunTimer, TUMBLE_SECONDS);
      e.seekLockTimer = Math.max(e.seekLockTimer, SEEK_LOCK_SECONDS);
      this.setSquash(e, dxe, dye);

      this.requestHitstop(PARRY_HITSTOP_FRAMES);
      this.emit('parry', {
        side: body.side,
        otherSide: e.side,
        x: (body.x + e.x) / 2,
        y: (body.y + e.y) / 2,
        damage: 0,
      });
      this.reflectProjectilesForShield(body, halfArc, outer, inner, true);
      return;
    }

    this.reflectProjectilesForShield(body, halfArc, outer, inner, true);
  }

  private reflectProjectilesForShield(body: FighterBody, halfArc: number, outer: number, inner: number, emitEvents: boolean): void {
    const arcCenter = body.weaponAngle;
    for (const p of this.projectiles) {
      if (p.side === body.side || p.reflected) continue;
      const dx = p.x - body.x;
      const dy = p.y - body.y;
      const d = Math.hypot(dx, dy);
      if (d < inner || d > outer + 16) continue;
      if (Math.abs(angleDiff(Math.atan2(dy, dx), arcCenter)) > halfArc) continue;
      const nx = dx / (d || 1);
      const ny = dy / (d || 1);
      const vn = p.vx * nx + p.vy * ny;
      if (vn < 0) {
        p.vx -= 2 * vn * nx;
        p.vy -= 2 * vn * ny;
      }
      const sp = Math.hypot(p.vx, p.vy) || 1;
      const boost = Math.min(2200, sp * 1.9);
      p.vx = (p.vx / sp) * boost;
      p.vy = (p.vy / sp) * boost;
      p.side = body.side;
      p.reflected = true;
      p.hitUids.clear();
      p.color = this.sideColors[body.side];
      p.accent = this.sideAccents[body.side];
      p.life = Math.max(p.life, 2.2);
      if (emitEvents) {
        this.emit('reflect', { side: body.side, otherSide: 1 - body.side, x: p.x, y: p.y });
      }
    }
  }

  /* ---- Bow: edge-strafing volleys painting straight lanes across the grid ---- */
  private updateBow(body: FighterBody): void {
    this.rotateFreeWeapon(body);
    const kit = body.kit;
    if (body.stunTimer > 0) return;
    const w = kit.weapon;
    kit.fireTimer -= DT * (1 + 0.16 * this.powerTier) * (body.overclockTimer > 0 ? 1.35 : 1);
    if (kit.fireTimer > 0) return;

    const cluster = this.territory.findDensestEnemyCluster(body.side, this.bounds.cx, this.bounds.cy);
    const enemy = this.getPrimary(1 - body.side);
    const target = enemy && this.rng.chance(0.55) ? enemy : cluster;
    const arrowCount = arrowCountFor(body.weaponCount, kit.bowHits);
    kit.fireTimer = Math.max(0.72, w.fireInterval * 1.08 - 0.05 * Math.min(7, this.powerTier));

    // 60 FPS safeguard: cap total active projectiles cleanly at MAX_ACTIVE_PROJECTILES.
    const available = MAX_ACTIVE_PROJECTILES - this.projectiles.length;
    if (available <= 0) {
      kit.fireTimer = 0.14;
      return;
    }
    const count = Math.min(arrowCount, available);
    const speed = clamp(w.projectileSpeed * (1 + 0.065 * Math.min(7, this.powerTier)), 690, 1200);
    const baseAim = this.aimAngleAt(body, target) + (this.rng.next() - 0.5) * 0.08;
    const spreadStep = 0.18;
    const bounces = this.powerTier >= 5 ? 1 : 0;
    const radius = clamp((8 + 1.2 * Math.min(7, this.powerTier)) * body.sizeMult, 8, 18);

    for (let i = 0; i < count; i++) {
      const spread = (i - (count - 1) / 2) * spreadStep;
      const ang = baseAim + spread;
      const sx = body.x + Math.cos(ang) * (body.radius + 8);
      const sy = body.y + Math.sin(ang) * (body.radius + 8);
      this.projectiles.push({
        uid: this.nextProjUid++,
        side: body.side,
        ownerUid: body.uid,
        kind: 'arrow',
        x: sx,
        y: sy,
        prevX: sx,
        prevY: sy,
        vx: Math.cos(ang) * speed,
        vy: Math.sin(ang) * speed,
        radius,
        damage: w.damage,
        life: 1.12,
        maxLife: 1.12,
        age: 0,
        bouncesLeft: bounces,
        homingDelay: 0,
        homingSpeed: 0,
        returning: false,
        reflected: false,
        angle: ang,
        spin: 0,
        color: this.sideColors[body.side],
        accent: this.sideAccents[body.side],
        hitUids: new Set(),
      });
    }
    this.emit('shoot', { side: body.side, uid: body.uid, x: body.x, y: body.y, kind: 'arrow' });
  }

  /* ---- Boomerang: figure-8 curved glaives carving wide ribbons on throw & return ---- */
  private updateBoomerangThrow(body: FighterBody): void {
    this.rotateFreeWeapon(body);
    const kit = body.kit;
    if (body.stunTimer > 0) return;
    const w = kit.weapon;
    const t = kit.tuning;
    kit.fireTimer -= DT * (1 + 0.14 * Math.min(7, this.powerTier)) * (body.overclockTimer > 0 ? 1.25 : 1);
    if (kit.fireTimer > 0) return;

    const throws = clamp(body.weaponCount, 1, 16);
    const active = this.projectiles.filter((p) => p.kind === 'boomerang' && p.ownerUid === body.uid && p.side === body.side).length;
    if (active >= throws || this.projectiles.length >= MAX_ACTIVE_PROJECTILES) {
      kit.fireTimer = 0.14;
      return;
    }

    const cluster = this.territory.findDensestEnemyCluster(body.side, this.bounds.cx, this.bounds.cy);
    const enemy = this.getPrimary(1 - body.side);
    const target = enemy && this.rng.chance(0.5) ? enemy : cluster;
    kit.fireTimer = Math.max(0.5, w.fireInterval * 1.05 - 0.06 * Math.min(7, this.powerTier));
    const aim = this.aimAngleAt(body, target);
    const speed = clamp(w.projectileSpeed * (1 + 0.07 * Math.min(7, this.powerTier)), 660, 1180);
    const rad = clamp((16 + 2.6 * Math.min(7, this.powerTier)) * body.sizeMult, 15, 36);

    for (let i = 0; i < throws && this.projectiles.length < MAX_ACTIVE_PROJECTILES; i++) {
      const ang = aim + (i - (throws - 1) / 2) * 0.42;
      const sx = body.x + Math.cos(ang) * (body.radius + 8);
      const sy = body.y + Math.sin(ang) * (body.radius + 8);
      this.projectiles.push({
        uid: this.nextProjUid++,
        side: body.side,
        ownerUid: body.uid,
        kind: 'boomerang',
        x: sx,
        y: sy,
        prevX: sx,
        prevY: sy,
        vx: Math.cos(ang) * speed,
        vy: Math.sin(ang) * speed,
        radius: rad,
        damage: w.damage,
        life: 3.1,
        maxLife: 3.1,
        age: 0,
        bouncesLeft: 2,
        homingDelay: t.boomHomingDelay ?? 0.45,
        homingSpeed: clamp((t.boomReturnSpeed ?? 880) * (1 + 0.07 * Math.min(7, this.powerTier)), 780, 1280),
        returning: false,
        reflected: false,
        angle: ang,
        spin: 16,
        color: this.sideColors[body.side],
        accent: this.sideAccents[body.side],
        hitUids: new Set(),
      });
    }
    this.emit('shoot', { side: body.side, uid: body.uid, x: body.x, y: body.y, kind: 'boomerang' });
  }

  /* ---- Laser: tactical stop-lock-sweep beams carving wide trenches across the grid ---- */
  private updateLaser(body: FighterBody): void {
    const kit = body.kit;
    if (body.stunTimer > 0) return;
    const t = kit.tuning;

    const enemy = this.getPrimary(1 - body.side);
    const cluster = this.territory.findDensestEnemyCluster(body.side, this.bounds.cx, this.bounds.cy);
    const aimTarget = enemy && this.rng.chance(0.55) ? enemy : cluster;
    const targetAng = this.aimAngleAt(body, aimTarget);

    if (body.aiLocked) {
      const diff = angleDiff(targetAng, body.weaponAngle);
      body.weaponAngle = normAngle(body.weaponAngle + clamp(diff, -8 * DT, 8 * DT));
    } else {
      this.rotateFreeWeapon(body);
    }

    kit.laserChargeTime = Math.max(0.45, (t.chargeBase ?? 1.15) * 0.88 - 0.07 * Math.min(7, this.powerTier));
    kit.chargeTimer += DT * (body.overclockTimer > 0 ? 1.35 : 1);
    if (kit.chargeTimer < kit.laserChargeTime) return;

    const recover = Math.max(0.4, 0.9 - 0.07 * Math.min(7, this.powerTier));
    kit.chargeTimer = -recover;
    kit.laserShots++;
    body.weaponAngle = targetAng;

    const beams = this.laserBeamCount(body);
    const cap = this.captureScaleFor(body);
    const width = clamp((t.beamWidth ?? 34) * (0.88 + 0.25 * cap) * (body.isMini ? 0.55 : 1), 26, 94);
    const range = t.beamRange ?? 1450;
    const life = t.beamLife ?? 0.28;
    const spread = beams <= 2 ? 0.22 : 0.075;
    let beamHit = false;

    for (let i = 0; i < beams; i++) {
      const angle = targetAng + (i - (beams - 1) / 2) * spread;
      const dx = Math.cos(angle);
      const dy = Math.sin(angle);
      const beam: Beam = {
        uid: this.nextBeamUid++,
        side: body.side,
        ownerUid: body.uid,
        x: body.x,
        y: body.y,
        angle,
        width,
        range,
        life,
        maxLife: life,
        color: this.sideColors[body.side],
        accent: this.sideAccents[body.side],
      };
      this.beams.push(beam);

      // Carve glowing straight-line trench across the territory grid!
      const ex = body.x + dx * range;
      const ey = body.y + dy * range;
      const flipped = this.claimTerritoryLine(body.side, body.x, body.y, ex, ey, width * 0.5);
      if (flipped > 0) this.recordFirstStrike(body.side, body);

      for (const e of this.bodies) {
        if (!e.alive || e.side === body.side) continue;
        const rx = e.x - body.x;
        const ry = e.y - body.y;
        const along = rx * dx + ry * dy;
        if (along < -e.radius || along > range) continue;
        const perp = Math.abs(-rx * dy + ry * dx);
        if (perp > width / 2 + e.radius) continue;
        const cur = e.vx * dx + e.vy * dy;
        const kick = Math.max(520, cur);
        e.vx += dx * (kick - cur);
        e.vy += dy * (kick - cur);
        e.stunTimer = Math.max(e.stunTimer, TUMBLE_SECONDS);
        e.seekLockTimer = Math.max(e.seekLockTimer, SEEK_LOCK_SECONDS);
        this.clampSpeed(e);
        this.setSquash(e, dx, dy);
        e.flashFrames = 2;
        this.hits[body.side]++;
        this.emit('hit', {
          side: body.side,
          otherSide: e.side,
          uid: body.uid,
          targetUid: e.uid,
          x: e.x,
          y: e.y,
          damage: flipped,
          kind: 'beam',
          heavy: true,
        });
        beamHit = true;
      }
    }
    if (beamHit) this.requestHitstop(3);
    this.emit('shoot', { side: body.side, uid: body.uid, x: body.x, y: body.y, kind: 'laser', value: String(beams) });
  }

  private updateBeams(): void {
    for (let i = this.beams.length - 1; i >= 0; i--) {
      const b = this.beams[i];
      b.life -= DT;
      if (b.life <= 0) this.beams.splice(i, 1);
    }
  }

  /* ---- Melee sweep painting & hit detection ---- */
  private updateMelee(attacker: FighterBody): void {
    const kit = attacker.kit;
    const w = kit.weapon;
    const beh = kit.behavior;
    const stunScale = attacker.stunTimer > 0 ? (beh === 'shield' ? 0.25 : 0.2) : 1;
    const haste = kit.archetype === 'dagger' ? 1 + 0.16 * this.powerTier : 1 + 0.08 * this.powerTier;
    const spin = w.spin * attacker.spinMult * haste * stunScale;

    let prevAngle = attacker.weaponAngle;
    let nextAngle: number;
    if (beh === 'shield') {
      nextAngle = attacker.weaponAngle;
      prevAngle = normAngle(nextAngle - spin * DT);
    } else {
      nextAngle = normAngle(prevAngle + spin * DT);
      attacker.weaponAngle = nextAngle;
    }

    const grow = kit.bladeGrow || 1;
    const reachEff = w.reach * grow;
    const tipR = (w.orbit + reachEff) * attacker.sizeMult;
    const bladeInner = Math.max(0, w.orbit - reachEff * 0.4) * attacker.sizeMult;

    // Every physical blade paints its own slash line. Shield keeps the single center angle.
    const bladeCount = beh === 'shield' ? 1 : clamp(attacker.weaponCount, 1, 16);
    const bladeStep = bladeCount > 1 ? (TAU / bladeCount) * (beh === 'melee' ? 0.62 : 1) : 0;
    const bladeAt = (k: number, base: number): number => base + k * bladeStep;

    // Weapon swing paints territory along each blade tip.
    if (!attacker.isMini || this.frame % 2 === 0) {
      const cap = this.captureScaleFor(attacker);
      const tipX = attacker.x + Math.cos(bladeAt(0, nextAngle)) * tipR;
      const tipY = attacker.y + Math.sin(bladeAt(0, nextAngle)) * tipR;
      const baseHalfW =
        kit.archetype === 'sword'
          ? 9 + 2.7 * cap
          : kit.archetype === 'dagger'
            ? 17 + 6.0 * cap
            : kit.archetype === 'vampire'
              ? 12 + 3.6 * cap
              : 14 + 4.5 * cap;
      const hw = clamp(baseHalfW * (attacker.role === 'clone' ? 0.92 : attacker.isMini ? 0.65 : 1), 10, 58);
      let flipped = this.claimTerritoryLine(attacker.side, attacker.x, attacker.y, tipX, tipY, hw);
      for (let k = 1; k < bladeCount; k++) {
        const a2 = bladeAt(k, nextAngle);
        flipped += this.claimTerritoryLine(attacker.side, attacker.x, attacker.y, attacker.x + Math.cos(a2) * tipR, attacker.y + Math.sin(a2) * tipR, hw);
      }
      if (flipped > 0) this.recordFirstStrike(attacker.side, attacker);
    }

    const sweep = spin * DT;
    const targets = this.enemyBodies(attacker.side);
    if (targets.length === 0) return;
    const hitR = w.hitRadius * attacker.sizeMult * (0.9 + 0.1 * grow);

    for (const target of targets) {
      const key = target.uid;
      if (kit.cooldowns.has(key)) continue;
      const dx = target.x - attacker.x;
      const dy = target.y - attacker.y;
      const d = Math.hypot(dx, dy);
      if (d > tipR + hitR + target.radius + 2) continue;
      if (d < bladeInner - hitR - target.radius) continue;
      const halfWidth = sweep * 0.5 + Math.asin(Math.min(1, (hitR + target.radius) / Math.max(d, 1)));
      const tAng = Math.atan2(dy, dx);
      let bladeHit = false;
      for (let k = 0; k < bladeCount; k++) {
        const mid = bladeAt(k, prevAngle + sweep * 0.5);
        if (Math.abs(angleDiff(tAng, mid)) <= halfWidth) {
          bladeHit = true;
          break;
        }
      }
      if (!bladeHit) continue;

      kit.cooldowns.set(key, Math.max(0.16, w.hitInterval / (1 + 0.08 * this.powerTier)));
      this.applyMeleeHit(attacker, target);
    }
  }

  private applyMeleeHit(attacker: FighterBody, target: FighterBody): void {
    const kit = attacker.kit;
    const w = kit.weapon;
    const t = kit.tuning;

    let dx = target.x - attacker.x;
    let dy = target.y - attacker.y;
    let d = Math.hypot(dx, dy);
    if (d < 1e-4) {
      dx = Math.cos(attacker.weaponAngle);
      dy = Math.sin(attacker.weaponAngle);
      d = 1;
    }
    dx /= d;
    dy /= d;

    const kb = Math.max(attacker.isMini ? 320 : ELASTIC_MIN_SPEED, w.knockback * (attacker.isMini ? 0.55 : 1));
    const cur = target.vx * dx + target.vy * dy;
    target.vx += dx * Math.max(0, kb - cur);
    target.vy += dy * Math.max(0, kb - cur);
    target.stunTimer = Math.max(target.stunTimer, attacker.isMini ? 0.2 : TUMBLE_SECONDS);
    target.seekLockTimer = Math.max(target.seekLockTimer, attacker.isMini ? 0.3 : SEEK_LOCK_SECONDS);
    this.clampSpeed(target);
    this.setSquash(target, dx, dy);
    target.flashFrames = 2;

    kit.hitCount++;
    this.hits[attacker.side]++;
    this.recordFirstStrike(attacker.side, attacker);

    // No magic burst: the blade tip line and the knocked-back footprint are the only painting.
    const cap = this.captureScaleFor(attacker);
    const flipped = 0;

    // Clones / Swarm minis die after enough hits. The death knocks the killer back; no hidden paint.
    if (target.isMini && !attacker.isMini && kit.hitCount % 4 === 0) {
      target.alive = false;
      this.emit('mini_ko', { side: target.side, uid: target.uid, x: target.x, y: target.y, kind: target.role });
    }

    // Hammer wall-slam mark.
    if (kit.archetype === 'hammer') {
      target.hammerMark = {
        byUid: attacker.uid,
        bySide: attacker.side,
        expires: this.time + (t.slamWindow ?? 1.2),
        bonus: 1,
      };
    }

    // Dagger lightning cross-hatch burst on hit!
    if (kit.archetype === 'dagger') {
      const streakLen = 115 + 28 * cap;
      this.claimTerritoryLine(
        attacker.side,
        target.x - dy * streakLen * 0.5,
        target.y + dx * streakLen * 0.5,
        target.x + dy * streakLen * 0.5,
        target.y - dx * streakLen * 0.5,
        16 + 4 * cap,
      );
    }

    if (this.chaos === 'speed_doubles') this.boostSpeedOnClash();

    const kind: HitKind = kit.behavior === 'scythe' ? 'scythe' : 'melee';
    this.requestHitstop(kit.archetype === 'hammer' ? 4 : 2);
    this.emit('hit', {
      side: attacker.side,
      otherSide: target.side,
      uid: attacker.uid,
      targetUid: target.uid,
      x: target.x,
      y: target.y,
      damage: flipped,
      kind,
      heavy: kit.archetype === 'hammer',
    });
  }

  private spawnClone(owner: FighterBody): void {
    const active = this.bodies.filter((b) => b.alive && b.side === owner.side && b.role === 'clone').length;
    const cap = clamp(owner.weaponCount, 1, MAX_CLONES_PER_SIDE);
    if (active >= cap) return;

    const def = this.defs[owner.side];
    const miniKit = makeKit(def, {
      behavior: 'melee',
      archetype: 'clone',
      weapon: {
        orbit: 26,
        reach: 26,
        hitRadius: 16,
        spin: 9.2,
        damage: 8,
        hitInterval: 0.24,
        knockback: 140,
        fireInterval: 0,
        projectileSpeed: 0,
      },
      tuning: {},
      scaling: { type: 'none', perHit: 0, label: 'SWARM' },
    });

    const corner = this.territory.findEnemyCorner(owner.side, active + this.clonesSpawned);
    const ang = Math.atan2(corner.y - owner.y, corner.x - owner.x) + this.rng.range(-0.4, 0.4);
    const sx = clamp(owner.x + Math.cos(ang) * (owner.radius + 24), this.bounds.left + 24, this.bounds.right - 24);
    const sy = clamp(owner.y + Math.sin(ang) * (owner.radius + 24), this.bounds.top + 24, this.bounds.bottom - 24);

    const mini = this.createBody(def, owner.side, 'clone', miniKit, {
      x: sx,
      y: sy,
      prevX: sx,
      prevY: sy,
      vx: Math.cos(ang) * 520,
      vy: Math.sin(ang) * 520,
      radius: 22,
      baseSpeed: 540,
      sizeMult: 0.9,
      emblem: 'clone',
    });

    // Push out of immediate overlaps.
    for (let pass = 0; pass < 16; pass++) {
      let moved = false;
      for (const other of this.bodies) {
        if (!other.alive) continue;
        let ox = mini.x - other.x;
        let oy = mini.y - other.y;
        let od = Math.hypot(ox, oy);
        const minD = mini.radius + other.radius + 2;
        if (od >= minD) continue;
        if (od < 1e-4) {
          ox = Math.cos(ang);
          oy = Math.sin(ang);
          od = 1;
        }
        mini.x = clamp(other.x + (ox / od) * minD, this.bounds.left + mini.radius, this.bounds.right - mini.radius);
        mini.y = clamp(other.y + (oy / od) * minD, this.bounds.top + mini.radius, this.bounds.bottom - mini.radius);
        moved = true;
      }
      if (!moved) break;
    }

    this.clampSpeed(mini);
    this.bodies.push(mini);
    this.clonesSpawned++;
    this.emit('clone_spawn', { side: owner.side, uid: owner.uid, x: mini.x, y: mini.y, value: String(active + 1) });
  }

  /* --------------------------- projectiles ------------------------- */

  private updateProjectiles(): void {
    const bounds = this.bounds;
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.prevX = p.x;
      p.prevY = p.y;
      p.age += DT;
      p.life -= DT;
      if (p.life <= 0) {
        this.projectiles.splice(i, 1);
        continue;
      }

      if (p.kind === 'boomerang' && p.age >= p.homingDelay) {
        const owner = this.bodyByUid(p.ownerUid);
        if (owner && owner.alive) {
          p.returning = true;
          const dx = owner.x - p.x;
          const dy = owner.y - p.y;
          const d = Math.hypot(dx, dy);
          const desired = Math.atan2(dy, dx);
          const cur = Math.atan2(p.vy, p.vx);
          const diff = angleDiff(desired, cur);
          const newAng = cur + clamp(diff, -0.17, 0.17);
          const sp = clamp(Math.max(Math.hypot(p.vx, p.vy), p.homingSpeed * 0.8), 450, 1450);
          p.vx = Math.cos(newAng) * sp;
          p.vy = Math.sin(newAng) * sp;
          if (!p.reflected && d <= owner.radius + p.radius + 6) {
            this.projectiles.splice(i, 1);
            owner.kit.boomCatches++;
            continue;
          }
        }
      }

      p.x += p.vx * DT;
      p.y += p.vy * DT;
      p.angle = p.kind === 'boomerang' ? normAngle(p.angle + p.spin * DT) : Math.atan2(p.vy, p.vx);

      // Paint territory along projectile path!
      const owner = this.bodyByUid(p.ownerUid);
      const cap = owner ? this.captureScaleFor(owner) : 1 + 0.35 * Math.min(7, this.powerTier);
      if (p.kind === 'arrow') {
        const laneHW = clamp(6.4 + 1.8 * cap, 6, 17);
        const flipped = this.claimTerritoryLine(p.side as 0 | 1, p.prevX, p.prevY, p.x, p.y, laneHW);
        if (flipped > 0) this.recordFirstStrike(p.side as 0 | 1, owner);
      } else {
        const glaiveR = clamp(12 + 3.4 * cap, 12, 40);
        const flipped = this.claimTerritoryLine(p.side as 0 | 1, p.prevX, p.prevY, p.x, p.y, glaiveR);
        if (flipped > 0) this.recordFirstStrike(p.side as 0 | 1, owner);
      }

      // Walls bounce.
      let hitWall = false;
      if (p.x - p.radius < bounds.left) {
        p.x = bounds.left + p.radius;
        p.vx = Math.abs(p.vx);
        hitWall = true;
      } else if (p.x + p.radius > bounds.right) {
        p.x = bounds.right - p.radius;
        p.vx = -Math.abs(p.vx);
        hitWall = true;
      }
      if (p.y - p.radius < bounds.top) {
        p.y = bounds.top + p.radius;
        p.vy = Math.abs(p.vy);
        hitWall = true;
      } else if (p.y + p.radius > bounds.bottom) {
        p.y = bounds.bottom - p.radius;
        p.vy = -Math.abs(p.vy);
        hitWall = true;
      }

      // Pillars bounce projectiles.
      for (const pil of this.pillars) {
        let dx = p.x - pil.x;
        let dy = p.y - pil.y;
        let d = Math.hypot(dx, dy);
        const minD = pil.r + p.radius;
        if (d >= minD) continue;
        if (d < 1e-4) {
          dx = 1;
          dy = 0;
          d = 1;
        }
        const nx = dx / d;
        const ny = dy / d;
        p.x = pil.x + nx * minD;
        p.y = pil.y + ny * minD;
        const vn = p.vx * nx + p.vy * ny;
        if (vn < 0) {
          p.vx -= 2 * vn * nx;
          p.vy -= 2 * vn * ny;
        }
        hitWall = true;
      }

      if (hitWall && p.kind === 'arrow') {
        p.bouncesLeft--;
        if (p.bouncesLeft < 0) {
          this.projectiles.splice(i, 1);
          continue;
        }
      }

      // Body hits: knockback + Territory Burst!
      let consumed = false;
      for (const e of this.bodies) {
        if (!e.alive || e.side === p.side || p.hitUids.has(e.uid)) continue;
        const d = Math.hypot(e.x - p.x, e.y - p.y);
        if (d > e.radius + p.radius) continue;
        p.hitUids.add(e.uid);
        const sp = Math.hypot(p.vx, p.vy) || 1;
        const nx = p.vx / sp;
        const ny = p.vy / sp;
        const pKick = p.kind === 'boomerang' ? ELASTIC_MIN_SPEED : 300;
        const curP = e.vx * nx + e.vy * ny;
        e.vx += nx * Math.max(0, pKick - curP);
        e.vy += ny * Math.max(0, pKick - curP);
        e.stunTimer = Math.max(e.stunTimer, p.kind === 'boomerang' ? TUMBLE_SECONDS : 0.22);
        e.seekLockTimer = Math.max(e.seekLockTimer, p.kind === 'boomerang' ? SEEK_LOCK_SECONDS : 0.3);
        this.clampSpeed(e);
        this.setSquash(e, nx, ny);
        e.flashFrames = 2;
        this.hits[p.side as 0 | 1]++;
        if (owner && owner.alive) {
          owner.kit.hitCount++;
          if (p.kind === 'arrow') owner.kit.bowHits++;
          if (p.kind === 'boomerang') owner.kit.boomHits++;
        }
        const flipped = 0;
        if (e.isMini) {
          e.alive = false;
          this.emit('mini_ko', { side: e.side, uid: e.uid, x: e.x, y: e.y, kind: e.role });
        }
        this.emit('hit', {
          side: p.side,
          otherSide: e.side,
          uid: p.ownerUid,
          targetUid: e.uid,
          x: e.x,
          y: e.y,
          damage: flipped,
          kind: 'projectile',
          heavy: false,
        });
        if (p.kind === 'arrow') {
          consumed = true;
          break;
        }
      }
      if (consumed) this.projectiles.splice(i, 1);
    }
  }

  private requestHitstop(frames: number): void {
    if (frames > this.hitstopPending) this.hitstopPending = frames;
  }

  private boostSpeedOnClash(): void {
    if (this.speedBoost >= SPEED_DOUBLES_CAP) return;
    this.clashCounter++;
    this.speedBoost = Math.min(SPEED_DOUBLES_CAP, this.speedBoost * SPEED_DOUBLES_STEP);
    const step = SPEED_DOUBLES_STEP;
    for (const b of this.bodies) {
      if (!b.alive) continue;
      b.vx *= step;
      b.vy *= step;
      b.spinMult = Math.min(4, b.spinMult * step);
      this.clampSpeed(b);
    }
  }

  /* ---------------------------- match end -------------------------- */

  private checkMatchEnd(): void {
    if (this.finished) return;
    const pct0 = this.territory.pct(0);
    const pct1 = this.territory.pct(1);

    if (pct0 >= WIN_TERRITORY_PCT) {
      this.territory.finalSweep(0);
      this.finishMatch(0, 'ko');
      return;
    }
    if (pct1 >= WIN_TERRITORY_PCT) {
      this.territory.finalSweep(1);
      this.finishMatch(1, 'ko');
      return;
    }

    // No time limit and no sudden-death hack: a match ends only at 100% Territory Conquest.
  }

  private finishMatch(winnerSide: 0 | 1, kind: 'ko' | 'timeout'): void {
    if (this.finished) return;
    this.finished = true;
    this.winnerSide = winnerSide;
    this.koTime = this.time;
    const loserSide = (1 - winnerSide) as 0 | 1;
    const loser = this.getPrimary(loserSide) ?? this.bodies.find((b) => b.side === loserSide) ?? this.bodies[0];
    const winner = this.getPrimary(winnerSide) ?? this.bodies[0];
    if (loser) loser.alive = false;

    this.emit('ko', {
      side: winnerSide,
      otherSide: loserSide,
      x: loser?.x ?? 540,
      y: loser?.y ?? 895,
      uid: winner?.uid,
      targetUid: loser?.uid,
      kind,
      heavy: true,
    });

    for (const b of this.bodies) {
      if (b.role === 'clone') b.alive = false;
    }
    this.projectiles.length = 0;
    this.beams.length = 0;
    this.hitstopFrames = 0;
  }

  /* ----------------------------- pills ----------------------------- */

  getScalePill(body: FighterBody): ScalePill {
    const kit = body.kit;
    if (kit.wildIs) return { label: `${this.powerMult}x`, value: (kit.wildForm ?? 'wild').toUpperCase() };
    return { label: 'PWR', value: `${this.powerMult}x` };
  }

  /* ---------------------------- summary ---------------------------- */

  get names(): [string, string] {
    return [this.defs[0].name, this.defs[1].name];
  }

  get winnerBody(): FighterBody | null {
    return this.winnerSide === null ? null : this.getPrimary(this.winnerSide);
  }

  get loserBody(): FighterBody | null {
    if (this.winnerSide === null) return null;
    const side = (1 - this.winnerSide) as 0 | 1;
    return this.getPrimary(side) ?? this.bodies.find((b) => b.side === side) ?? null;
  }

  summary(): MatchSummary {
    const winnerSide = this.winnerSide;
    const loserSide = winnerSide === null ? null : ((1 - winnerSide) as 0 | 1);
    const pct0 = this.territory.pct(0);
    const pct1 = this.territory.pct(1);
    const comeback = winnerSide !== null && this.lowestTerritoryPct[winnerSide] <= 22;

    return {
      seed: this.seed,
      chaos: this.chaos,
      fighterA: this.defs[0].id,
      fighterB: this.defs[1].id,
      duration: this.time,
      frames: this.frame,
      finished: this.finished,
      timedOut: this.timedOut,
      winnerSide,
      winnerId: winnerSide === null ? '' : this.defs[winnerSide].id,
      winnerName: winnerSide === null ? '' : this.defs[winnerSide].name,
      loserId: loserSide === null ? '' : this.defs[loserSide].id,
      loserName: loserSide === null ? '' : this.defs[loserSide].name,
      hits: [this.hits[0], this.hits[1]],
      firstHitSide: this.firstHitSide,
      firstHitTime: this.firstHitTime,
      firstHitName: this.firstHitName || this.defs[this.firstHitSide ?? 0].name,
      firstHitScaleLabel: this.firstHitScaleLabel || this.defs[this.firstHitSide ?? 0].scaling.label,
      overtimeTriggered: this.powerTier >= 6,
      overtimeTime: this.powerTier >= 6 ? 30 : null,
      crateWinnerSide: null,
      crateWinAuto: false,
      crateWinBoth: false,
      crateBuff: null,
      crateSpawnTime: null,
      suddenDeath: false,
      suddenDeathTime: null,
      damageScale: this.powerMult,
      finalTerritoryPct: [pct0, pct1],
      lowestTerritoryPct: [this.lowestTerritoryPct[0], this.lowestTerritoryPct[1]],
      powerTierReached: this.powerTier,
      maxMultiplier: this.powerMult,
      powerTilesClaimed: [this.powerTilesClaimed[0], this.powerTilesClaimed[1]],
      comebackWinner: comeback,
      lowestHp: [this.lowestTerritoryPct[0], this.lowestTerritoryPct[1]],
      clutchSide: comeback ? winnerSide : null,
      clutchHp: comeback && winnerSide !== null ? Math.round(this.lowestTerritoryPct[winnerSide]) : null,
      clutchTime: null,
      lastStandSide: null,
      lastStandTime: null,
      lowHpSeen: [this.lowestTerritoryPct[0] <= 20, this.lowestTerritoryPct[1] <= 20],
      lowHpRecovered: [winnerSide === 0 && this.lowestTerritoryPct[0] <= 20, winnerSide === 1 && this.lowestTerritoryPct[1] <= 20],
      sub15ComebackSides: [winnerSide === 0 && this.lowestTerritoryPct[0] <= 15, winnerSide === 1 && this.lowestTerritoryPct[1] <= 15],
      clutchWinner: comeback,
      wallSlams: [this.wallSlams[0], this.wallSlams[1]],
      parries: this.parries,
      clonesSpawned: this.clonesSpawned,
      swaps: this.swaps,
      koTime: this.koTime,
      finalHp: [Math.round(pct0), Math.round(pct1)],
      maxObservedSpeed: this.maxObservedSpeed,
      minObservedSpeed: this.minObservedSpeed === Number.POSITIVE_INFINITY ? 0 : this.minObservedSpeed,
    };
  }
}

/** Run a full match headlessly (used by balance_sim and deterministic checks). */
export function simulateMatch(defA: FighterDef, defB: FighterDef, chaos: ChaosRuleId, seed: number, maxFrames = 10000): { engine: MatchEngine; summary: MatchSummary } {
  const engine = new MatchEngine(defA, defB, chaos, seed, { collectEvents: false });
  let steps = 0;
  while (!engine.finished && steps < maxFrames) {
    engine.step();
    steps++;
  }
  return { engine, summary: engine.summary() };
}
