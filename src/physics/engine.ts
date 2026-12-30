import { ARENA, DT } from '../config/layout';
import { POWER_BUFFS, type Archetype, type BehaviorKind, type ChaosRuleId, type FighterDef, type FighterTuning, type PowerBuffId, type Rect, type ScalingSpec, type WeaponSpec } from '../fighters/types';
import { Escalation, type CrateState, type EscalationHost } from './escalation';
import { Rng, clamp, hashSeed } from './rng';

/* ------------------------------------------------------------------ */
/* Limits and anti-catch laws (File 02)                                */
/* ------------------------------------------------------------------ */

export const MIN_SPEED = 260; // px/s kinetic energy floor
export const MAX_SPEED = 980; // px/s kinetic energy ceiling
export const ANTI_VERTICAL_THRESHOLD = 95; // px/s
export const ANTI_VERTICAL_IMPULSE = 110; // px/s
export const WALL_RESTITUTION = 1.0;
export const SPEED_DOUBLES_STEP = 1.035;
export const SPEED_DOUBLES_CAP = 2.0;
export const MAX_MATCH_TIME = 240; // hard anti-stalemate stop (should never be reached)
export const LAVA_STEP_SECONDS = 8;
export const LAVA_STEP_PX = 26;
export const LAVA_STEP_CAP = 240;
export const LAVA_BURN_DPS = 3.2;
export const VENOM_DPS_PER_STACK = 1.0;
export const WEAPON_SWAP_SECONDS = 10;
export const PILLAR_SPEED_MULT = 2.0;
export const SHIELD_RECHARGE_HP = 35;
export const SHIELD_RECHARGE_DELAY = 3;
export const SHIELD_RECHARGE_RATE = 8;
export const BERSERK_SPEED_MULT = 1.45;
export const BERSERK_DAMAGE_MULT = 1.25;
export const VAMPIRE_BUFF_LIFESTEAL = 0.4;
export const BEAM_TICK_SECONDS = 0.25;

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
  boomCatches: number;
  venomApplied: number;
  laserChargeTime: number;
  fireTimer: number;
  chargeTimer: number;
  magnetTimer: number;
  magnetMode: 'pull' | 'repel';
  parryTimer: number;
  auraAccum: number;
  auraSfxT: number;
  /** Cooldowns keyed by target uid (arm 0) or arm * 1_000_000 + target uid. */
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
  x: number;
  y: number;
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
}

export interface Projectile {
  uid: number;
  side: 0 | 1;
  ownerUid: number;
  kind: 'arrow' | 'boomerang';
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  /** Base damage including attacker multipliers; global scale applies at hit time. */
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
  | 'sudden_death'
  | 'damage_scale'
  | 'lava_spread'
  | 'weapon_swap'
  | 'scale'
  | 'clutch'
  | 'repel'
  | 'heal'
  | 'dot'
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
  lowestHp: [number, number];
  clutchSide: number | null;
  clutchHp: number | null;
  clutchTime: number | null;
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

interface DamageOptions {
  kind: HitKind;
  counted?: boolean;
  flash?: boolean;
  hitstop?: number;
  attacker?: FighterBody | null;
  sourceSide?: 0 | 1;
}

/* ------------------------------------------------------------------ */
/* Geometry helpers                                                    */
/* ------------------------------------------------------------------ */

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
    boomCatches: 0,
    venomApplied: 0,
    laserChargeTime: def.tuning.chargeBase ?? 2.0,
    fireTimer: 0,
    chargeTimer: 0,
    magnetTimer: 0,
    magnetMode: 'pull',
    parryTimer: 0,
    auraAccum: 0,
    auraSfxT: 0,
    cooldowns: new Map(),
    ...overrides,
  };
}

const MELEE_BEHAVIORS: ReadonlySet<BehaviorKind> = new Set(['melee', 'scythe', 'clone', 'poison']);

/* ------------------------------------------------------------------ */
/* MatchEngine                                                         */
/* ------------------------------------------------------------------ */

export class MatchEngine implements EscalationHost {
  readonly defs: [FighterDef, FighterDef];
  readonly chaos: ChaosRuleId;
  readonly seed: number;
  readonly rng: Rng;
  readonly escalation = new Escalation();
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
  private lowestHp: [number, number] = [100, 100];
  private clutchSide: number | null = null;
  private clutchHp: number | null = null;
  private clutchTime: number | null = null;
  private clutchFired: [boolean, boolean] = [false, false];
  private wallSlams: [number, number] = [0, 0];
  private parries = 0;
  private clonesSpawned = 0;
  private crateWinnerSide: number | null = null;
  private crateWinAuto = false;
  private crateWinBoth = false;
  private crateBuff: PowerBuffId | null = null;
  private crateSpawnTime: number | null = null;
  private finalHp: [number, number] = [0, 0];
  private lastDead: [FighterBody | null, FighterBody | null] = [null, null];
  private lastCountedHitAt = 0;
  private nextRushAt = 0;
  private maxObservedSpeed = 0;
  private minObservedSpeed = Number.POSITIVE_INFINITY;
  private speedObserved = false;
  private hitstopPending = 0;

  constructor(defA: FighterDef, defB: FighterDef, chaos: ChaosRuleId, seed: number, opts: MatchOptions = {}) {
    this.defs = [defA, defB];
    this.chaos = chaos;
    this.seed = seed >>> 0;
    this.collectEvents = opts.collectEvents ?? true;
    this.rng = new Rng(hashSeed(this.seed, 0x51f15e));

    const cx = this.arena.x + this.arena.w / 2;
    const cy = this.arena.y + this.arena.h / 2;

    if (chaos === 'boss_vs_minis') {
      this.setupBossMode(defA, defB, cx, cy);
    } else {
      this.setupDuel(defA, defB, cx, cy);
    }

    if (chaos === 'ricochet_madness') {
      this.pillars = [
        { x: cx - 130, y: cy - 100, r: 34 },
        { x: cx + 130, y: cy - 100, r: 34 },
        { x: cx, y: cy + 115, r: 34 },
      ];
    }

    // Lowest HP tracking starts from actual team HP (boss mode starts at 400 / 300).
    this.lowestHp = [this.teamHp(0), this.teamHp(1)];
  }

  /* ---------------------------- setup ---------------------------- */

  private createBody(def: FighterDef, side: 0 | 1, role: BodyRole, kit: FighterKit, init: Partial<FighterBody>): FighterBody {
    const hp = role === 'boss' ? 400 : role === 'swarm' ? 25 : kit.defId === 'clone_mini' ? 25 : def.hp;
    const body: FighterBody = {
      uid: this.nextUid++,
      side,
      defId: def.id,
      name: role === 'clone' || role === 'swarm' ? def.name : def.name,
      role,
      emblem: def.archetype,
      color: def.color,
      accent: def.accent,
      kit,
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      radius: def.radius,
      angle: this.rng.range(0, TAU),
      weaponAngle: this.rng.range(0, TAU),
      hp,
      maxHp: hp,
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
      ...init,
    };
    return body;
  }

  private setupDuel(defA: FighterDef, defB: FighterDef, cx: number, cy: number): void {
    const jitter = 26;
    const ax = cx - 250 + this.rng.range(-jitter, jitter);
    const ay = cy - 150 + this.rng.range(-jitter, jitter);
    const bx = cx + 250 + this.rng.range(-jitter, jitter);
    const by = cy + 150 + this.rng.range(-jitter, jitter);

    const baseAngle = Math.atan2(by - ay, bx - ax);
    const angA = baseAngle + this.rng.range(-0.32, 0.32);
    const angB = baseAngle + Math.PI + this.rng.range(-0.32, 0.32);
    const spA = 380 + this.rng.range(0, 100);
    const spB = 380 + this.rng.range(0, 100);

    const bodyA = this.createBody(defA, 0, 'primary', makeKit(defA), {
      x: ax,
      y: ay,
      vx: Math.cos(angA) * spA,
      vy: Math.sin(angA) * spA,
      baseSpeed: defA.baseSpeed,
    });
    const bodyB = this.createBody(defB, 1, 'primary', makeKit(defB), {
      x: bx,
      y: by,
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
        hitInterval: defA.weapon.hitInterval * 0.9,
        knockback: defA.weapon.knockback * 0.8,
        fireInterval: defA.weapon.fireInterval * 0.9,
        projectileSpeed: defA.weapon.projectileSpeed * 0.9,
      },
      laserChargeTime: (defA.tuning.chargeBase ?? 2.0) * 0.85,
    });
    const bossAngle = this.rng.range(0, TAU);
    const boss = this.createBody(defA, 0, 'boss', bossKit, {
      x: cx,
      y: cy,
      vx: Math.cos(bossAngle) * 320,
      vy: Math.sin(bossAngle) * 320,
      radius: 54,
      baseSpeed: 300,
      damageMult: 1.55,
      sizeMult: 1.65,
    });
    this.initRangedTimers([boss]);
    this.bodies.push(boss);

    const ring = 272;
    const offset = this.rng.range(0, TAU);
    for (let i = 0; i < 12; i++) {
      const a = offset + (i / 12) * TAU;
      const x = cx + Math.cos(a) * ring;
      const y = cy + Math.sin(a) * ring * 0.94;
      const toCenter = Math.atan2(cy - y, cx - x);
      const tang = this.rng.sign() * this.rng.range(90, 170);
      const sp = 380 + this.rng.range(0, 80);
      const miniKit = makeKit(defB, {
        weapon: {
          ...defB.weapon,
          hitInterval: Math.max(0.55, defB.weapon.hitInterval * 1.35),
          knockback: defB.weapon.knockback * 0.5,
          fireInterval: defB.weapon.fireInterval * 1.7,
          projectileSpeed: defB.weapon.projectileSpeed * 0.9,
        },
        laserChargeTime: (defB.tuning.chargeBase ?? 2.0) * 2.4,
        magnetMode: 'pull',
      });
      const vx = Math.cos(toCenter) * sp + Math.cos(toCenter + Math.PI / 2) * tang;
      const vy = Math.sin(toCenter) * sp + Math.sin(toCenter + Math.PI / 2) * tang;
      const mini = this.createBody(defB, 1, 'swarm', miniKit, {
        x,
        y,
        vx,
        vy,
        radius: 17,
        baseSpeed: 520,
        damageMult: 0.5,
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
        kit.fireTimer = kit.weapon.fireInterval * this.rng.range(0.3, 0.85);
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
    let sum = 0;
    for (const b of this.bodies) {
      if (b.side === side && (b.role === 'primary' || b.role === 'boss' || b.role === 'swarm')) sum += Math.max(0, b.hp);
    }
    return sum;
  }

  teamMaxHp(side: 0 | 1): number {
    let sum = 0;
    for (const b of this.bodies) {
      if (b.side === side && (b.role === 'primary' || b.role === 'boss' || b.role === 'swarm')) sum += b.maxHp;
    }
    return sum;
  }

  /** Current arena bounds after Sudden Death wall closing. */
  get bounds(): { left: number; right: number; top: number; bottom: number; cx: number; cy: number } {
    const inset = this.escalation.wallInset;
    const left = this.arena.x + inset;
    const right = this.arena.x + this.arena.w - inset;
    const top = this.arena.y + inset;
    const bottom = this.arena.y + this.arena.h - inset;
    return { left, right, top, bottom, cx: (left + right) / 2, cy: (top + bottom) / 2 };
  }

  /** Public read-only view of when the Mystery Crate first appeared (null = not yet). */
  get crateSpawnedAt(): number | null {
    return this.crateSpawnTime;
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

  /* --------------------------- escalation -------------------------- */

  spawnCrate(): void {
    if (this.crate || this.finished) return;
    const b = this.bounds;
    const cx = b.cx;
    const cy = b.cy;
    const candidates: Array<[number, number]> = [
      [cx, cy],
      [cx - 165, cy],
      [cx + 165, cy],
      [cx, cy - 150],
      [cx, cy + 150],
      [cx - 160, cy - 150],
      [cx + 160, cy - 150],
      [cx - 160, cy + 150],
      [cx + 160, cy + 150],
    ];
    let chosen: [number, number] = [cx, cy];
    for (const [rawX, rawY] of candidates) {
      const x = clamp(rawX, b.left + 74, b.right - 74);
      const y = clamp(rawY, b.top + 74, b.bottom - 74);
      let ok = true;
      for (const body of this.bodies) {
        if (!body.alive) continue;
        if ((body.role === 'primary' || body.role === 'boss') && Math.hypot(body.x - x, body.y - y) < 120 + body.radius) {
          ok = false;
          break;
        }
      }
      if (ok) {
        for (const p of this.pillars) {
          if (Math.hypot(p.x - x, p.y - y) < p.r + 60) {
            ok = false;
            break;
          }
        }
      }
      if (ok) {
        chosen = [x, y];
        break;
      }
    }
    const buff = this.rng.pick(POWER_BUFFS).id;
    this.crateSpawnTime = this.time;
    this.crate = {
      x: chosen[0],
      y: chosen[1],
      radius: 32,
      active: true,
      age: 0,
      spawnT: this.time,
      buff,
      collectedBy: null,
      auto: false,
      both: false,
    };
    this.emit('crate_spawn', { x: chosen[0], y: chosen[1], buff });
  }

  /** Interactive "DROP CRATE" button: forces the Mystery Power Drop early. */
  forceSpawnCrate(): boolean {
    if (this.finished || this.crate || this.crateSpawnTime !== null) return false;
    this.escalation.markManualCrate(this.time);
    this.spawnCrate();
    return true;
  }

  trailingSide(): 0 | 1 | null {
    const f0 = this.teamHp(0) / this.teamMaxHp(0);
    const f1 = this.teamHp(1) / this.teamMaxHp(1);
    if (Math.abs(f0 - f1) < 1e-9) return null;
    return f0 < f1 ? 0 : 1;
  }

  grantCrate(side: 0 | 1 | null, auto: boolean, both: boolean): void {
    const crate = this.crate;
    if (!crate || !crate.active || this.finished) return;
    const sides: Array<0 | 1> = both ? [0, 1] : [side === 1 ? 1 : 0];
    for (const s of sides) this.applyBuffToSide(s, crate.buff);
    crate.active = false;
    crate.auto = auto;
    crate.both = both;
    crate.collectedBy = both ? null : sides[0];
    this.crateWinnerSide = both ? null : sides[0];
    this.crateWinAuto = auto;
    this.crateWinBoth = both;
    this.crateBuff = crate.buff;
    this.emit('crate_collect', {
      side: both ? 0 : sides[0],
      x: crate.x,
      y: crate.y,
      buff: crate.buff,
      auto,
      both,
    });
    this.emit('buff', { side: sides[0], buff: crate.buff, auto, both });
  }

  private applyBuffToSide(side: 0 | 1, buff: PowerBuffId): void {
    const primary = this.getPrimary(side);
    if (primary && primary.alive) {
      this.applyBuff(primary, buff);
      return;
    }
    // Boss-vs-mini swarm side: the buff goes to every living swarm body.
    for (const b of this.bodies) {
      if (b.alive && b.side === side && b.role === 'swarm') this.applyBuff(b, buff);
    }
  }

  private applyBuff(body: FighterBody, buff: PowerBuffId): void {
    if (body.buffs.includes(buff)) return;
    body.buffs.push(buff);
    switch (buff) {
      case 'giant':
        body.sizeMult = Math.min(8, body.sizeMult * 2);
        break;
      case 'berserk':
        body.speedMult *= BERSERK_SPEED_MULT;
        body.damageMult *= BERSERK_DAMAGE_MULT;
        body.spinMult *= 1.2;
        body.vx *= BERSERK_SPEED_MULT;
        body.vy *= BERSERK_SPEED_MULT;
        this.clampSpeed(body);
        break;
      case 'shield_recharge':
        body.shield = Math.max(body.shield, SHIELD_RECHARGE_HP);
        break;
      case 'triple':
      case 'vampire':
        break;
    }
  }

  onSuddenDeath(): void {
    this.emit('sudden_death');
  }

  onDamageScale(scale: number): void {
    this.emit('damage_scale', { value: `${scale.toFixed(2)}x` });
  }

  onCrateExpire(): void {
    // no-op: crate is always granted on expiry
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

    // 1. Per-body timers and cooldowns.
    for (const b of this.bodies) {
      if (b.bounceCooldown > 0) b.bounceCooldown--;
      if (b.pillarCooldown > 0) b.pillarCooldown--;
      if (b.stunTimer > 0) b.stunTimer = Math.max(0, b.stunTimer - DT);
      if (b.flashFrames > 0) b.flashFrames--;
      if (b.squashFrames > 0) b.squashFrames--;
      for (const [key, cd] of b.kit.cooldowns) {
        const next = cd - DT;
        if (next <= 0) b.kit.cooldowns.delete(key);
        else b.kit.cooldowns.set(key, next);
      }
      if (b.kit.parryTimer > 0) b.kit.parryTimer = Math.max(0, b.kit.parryTimer - DT);
      if (b.alive && b.buffs.includes('shield_recharge') && b.shield < SHIELD_RECHARGE_HP) {
        if (this.time - b.lastHitTime >= SHIELD_RECHARGE_DELAY) {
          b.shield = Math.min(SHIELD_RECHARGE_HP, b.shield + SHIELD_RECHARGE_RATE * DT);
        }
      }
    }

    // 2. Chaos rules & escalation timed triggers.
    this.updateChaosTimers();
    this.escalation.update(this, this.crate);

    // 3. Continuous forces (magnet pull / repel pulse, lava inward push) + pursuit steering.
    this.applyContinuousForces();
    this.applyPursuitSteering();

    // 4. Integrate positions.
    for (const b of this.bodies) {
      if (!b.alive) continue;
      b.x += b.vx * DT;
      b.y += b.vy * DT;
      b.angle = normAngle(b.angle + b.kit.weapon.spin * 0.12 * DT * b.spinMult);
    }

    // 5. Wall collisions (+ hammer wall slams) & pillars & body-body collisions.
    //    Several constraint passes keep heavy multi-body crowds overlap-free.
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

    // 6. Combat: ranged specials, shields, melee sweeps, projectiles, beams.
    for (const b of this.bodies) {
      if (!b.alive) continue;
      this.updateSpecial(b);
    }
    for (const b of this.bodies) {
      if (!b.alive) continue;
      if (MELEE_BEHAVIORS.has(b.kit.behavior)) this.updateMelee(b);
    }
    this.updateProjectiles();
    this.updateBeams();

    // 7. Mystery crate pickup.
    this.checkCratePickup();

    // 8. Continuous damage (venom, lava, auras).
    this.updateContinuousDamage();

    // 9. Speed clamps (energy floor + ceiling).
    for (const b of this.bodies) {
      if (b.alive) this.clampSpeed(b);
    }

    // 10. Hitstop requested by this frame's hits.
    if (this.hitstopPending > 0) {
      this.hitstopFrames = Math.min(5, this.hitstopPending);
    }

    // 11. Win / timeout checks.
    this.checkMatchEnd();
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
    const ka = a.kit;
    const kb = b.kit;
    const oa = this.defs[0];
    const ob = this.defs[1];
    // Fresh kits from the opponent's weapon, keeping body-owned buffs/size/HP.
    const freshA = makeKit(ob);
    const freshB = makeKit(oa);
    freshA.fireTimer = freshA.weapon.fireInterval * 0.5;
    freshB.fireTimer = freshB.weapon.fireInterval * 0.5;
    a.kit = freshA;
    b.kit = freshB;
    ka.cooldowns.clear();
    kb.cooldowns.clear();
    this.swaps++;
    this.emit('weapon_swap', { side: 0, x: a.x, y: a.y, value: ob.name });
    this.emit('weapon_swap', { side: 1, x: b.x, y: b.y, value: oa.name });
  }

  /* ------------------------- continuous forces --------------------- */

  private applyContinuousForces(): void {
    // Magnet pull / repel cycle + pulse.
    for (const m of this.bodies) {
      if (!m.alive || m.kit.behavior !== 'magnet' || m.stunTimer > 0) continue;
      const kit = m.kit;
      const t = kit.tuning;
      const pullS = t.pullSeconds ?? 2.0;
      const repelS = t.repelSeconds ?? 0.9;
      kit.magnetTimer += DT;
      if (kit.magnetMode === 'pull' && kit.magnetTimer >= pullS) {
        kit.magnetMode = 'repel';
        kit.magnetTimer = 0;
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
          const imp = (t.magnetRepel ?? 430) * (m.buffs.includes('triple') ? 1.25 : 1);
          e.vx += (dx / d) * imp;
          e.vy += (dy / d) * imp;
          this.clampSpeed(e);
          this.setSquash(e, dx / d, dy / d);
        }
        this.emit('repel', { side: m.side, x: m.x, y: m.y });
      } else if (kit.magnetMode === 'repel' && kit.magnetTimer >= repelS) {
        kit.magnetMode = 'pull';
        kit.magnetTimer = 0;
      }
      if (kit.magnetMode === 'pull') {
        const accel = (t.magnetPull ?? 520) * (m.buffs.includes('triple') ? 1.25 : 1);
        for (const e of this.bodies) {
          if (!e.alive || e.side === m.side) continue;
          let dx = m.x - e.x;
          let dy = m.y - e.y;
          const d = Math.hypot(dx, dy);
          if (d < 1e-4) continue;
          dx /= d;
          dy /= d;
          e.vx += dx * accel * DT;
          e.vy += dy * accel * DT;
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
          dx /= d;
          dy /= d;
          body.vx += dx * 230 * DT;
          body.vy += dy * 230 * DT;
        }
      }
    }
  }

  /**
   * Gentle deterministic pursuit steering: fighters spiral toward their
   * opponent, then orbit just inside weapon range. It only rotates velocity
   * (speed is preserved), so the 4 anti-catch laws stay intact while fights
   * stay close enough for spinning weapons to connect.
   */
  private applyPursuitSteering(): void {
    const TURN_RATE = 3.6; // rad/s
    // Anti-stalemate rush: when no hit lands for a while, fighters dash at each other.
    let rush = false;
    if (this.time - this.lastCountedHitAt > 1.1 && this.time >= this.nextRushAt) {
      rush = true;
      this.nextRushAt = this.time + 0.85;
    }
    for (const b of this.bodies) {
      if (!b.alive) continue;
      let target: FighterBody | null = null;
      let best = Number.POSITIVE_INFINITY;
      for (const e of this.bodies) {
        if (!e.alive || e.side === b.side) continue;
        const d = Math.hypot(e.x - b.x, e.y - b.y);
        const priority = e.role === 'primary' || e.role === 'boss' ? d * 0.6 : d;
        if (priority < best) {
          best = priority;
          target = e;
        }
      }
      if (!target) continue;
      let dx = target.x - b.x;
      let dy = target.y - b.y;
      const d = Math.hypot(dx, dy);
      if (d < 1e-3) continue;

      // Desired orbit distance: just inside this weapon's actual reach so the
      // spinning blade connects; ranged kits kite at a comfortable distance.
      const kit = b.kit;
      const w = kit.weapon;
      const reach = (w.orbit + w.reach + w.hitRadius) * b.sizeMult + target.radius;
      let orbit: number;
      if (kit.behavior === 'bow') orbit = 300;
      else if (kit.behavior === 'laser') orbit = 280;
      else if (kit.behavior === 'boomerang') orbit = 205;
      else if (kit.behavior === 'shield' || kit.behavior === 'magnet') orbit = 90;
      else if (b.role === 'swarm' && target.role === 'boss') orbit = 150;
      else if (b.role === 'boss') orbit = 138;
      else orbit = clamp(reach * 0.74, target.radius + b.radius + 10, 330);

      const sp = Math.hypot(b.vx, b.vy);
      let desired = Math.atan2(dy, dx);
      if (d < orbit) {
        // Orbit: sides circle in opposite directions so blades meet often.
        desired += (Math.PI / 2) * (b.side === 0 ? 1 : -1);
      } else {
        // Lead the target so mutual pursuit cannot settle into a wide circle.
        const lead = clamp(d / Math.max(200, sp), 0, 0.45) * 0.6;
        desired = Math.atan2(target.y + target.vy * lead - b.y, target.x + target.vx * lead - b.x);
      }
      const cur = Math.atan2(b.vy, b.vx);
      const diff = angleDiff(desired, cur);
      const step = clamp(diff, -TURN_RATE * DT, TURN_RATE * DT);
      const newAng = cur + step;
      b.vx = Math.cos(newAng) * sp;
      b.vy = Math.sin(newAng) * sp;

      if (rush && (b.role === 'primary' || b.role === 'boss' || b.role === 'swarm')) {
        const inv = 1 / Math.max(d, 1);
        const impulse = b.role === 'boss' ? 380 : 460;
        b.vx += dx * inv * impulse;
        b.vy += dy * inv * impulse;
        this.clampSpeed(b);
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

    // Law 3: anti-vertical-loop guard. Inject horizontal motion on bounce.
    if (Math.abs(body.vx) < ANTI_VERTICAL_THRESHOLD) {
      const dir = body.x <= b.cx ? 1 : -1;
      body.vx = dir * ANTI_VERTICAL_IMPULSE;
    }

    this.clampSpeed(body);

    if (body.bounceCooldown <= 0) {
      body.bounceCooldown = 2;
      this.setSquash(body, nx, ny);
      this.emit('wall_bounce', { side: body.side, uid: body.uid, x: body.x, y: body.y, damage: power, kind: body.isMini ? 'mini' : 'wall' });

      // Hammer wall-slam bonus.
      if (body.hammerMark && body.hammerMark.bySide !== body.side && this.time <= body.hammerMark.expires) {
        const mark = body.hammerMark;
        body.hammerMark = null;
        const hammer = this.bodyByUid(mark.byUid);
        if (hammer && hammer.alive) {
          const dmg = mark.bonus;
          this.dealDamage(hammer, body, dmg, { kind: 'slam', counted: true, attacker: hammer, hitstop: 5 });
          if (body.hp <= 0 && body.alive) {
            body.alive = false;
            this.handleLethal(body);
          }
          this.wallSlams[mark.bySide]++;
          this.emit('wall_slam', {
            side: mark.bySide,
            otherSide: body.side,
            x: body.x,
            y: body.y,
            damage: dmg,
            heavy: true,
            uid: hammer.uid,
            targetUid: body.uid,
          });
          this.clampSpeed(body);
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
        const minDist = a.radius + c.radius;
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
        // Law 4: resolve positional penetration immediately (pushApart).
        // Equal position split converges fast even when one body is cornered
        // against a wall (the wall clamp cannot undo the other body's half).
        const overlap = minDist - dist;
        const ma = a.radius * a.radius;
        const mc = c.radius * c.radius;
        a.x -= nx * overlap * 0.5;
        a.y -= ny * overlap * 0.5;
        c.x += nx * overlap * 0.5;
        c.y += ny * overlap * 0.5;

        // Elastic impulse (restitution 1.0), mass-weighted by area.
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
          this.emit('clash', { x: (a.x + c.x) / 2, y: (a.y + c.y) / 2, damage: Math.abs(vn) });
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
        const minDist = a.radius + c.radius;
        if (dx * dx + dy * dy < (minDist - 1e-6) * (minDist - 1e-6)) return true;
      }
    }
    return false;
  }

  /** Apply speed clamps after knockback/impulses. */
  private clampSpeed(b: FighterBody): void {
    let sp = Math.hypot(b.vx, b.vy);
    if (sp > MAX_SPEED) {
      const k = MAX_SPEED / sp;
      b.vx *= k;
      b.vy *= k;
      sp = MAX_SPEED;
    } else if (sp < MIN_SPEED) {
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
      case 'magnet':
        body.weaponAngle = normAngle(body.weaponAngle + kit.weapon.spin * body.spinMult * DT);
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

  private aimAngleAt(body: FighterBody, target: FighterBody): number {
    const dx = target.x - body.x;
    const dy = target.y - body.y;
    return Math.atan2(dy, dx);
  }

  /* ---- Shield: parry melee, reflect projectiles, heal +4 ---- */
  private updateShield(body: FighterBody): void {
    const kit = body.kit;
    const w = kit.weapon;
    const t = kit.tuning;
    const stunned = body.stunTimer > 0;
    const spin = w.spin * body.spinMult * (stunned ? 0.2 : 1);
    body.weaponAngle = normAngle(body.weaponAngle + spin * DT);

    const triple = body.buffs.includes('triple');
    const halfArc = (t.shieldArc ?? 0.95) * (triple ? 1.2 : 1);
    const outer = (w.orbit + w.reach) * body.sizeMult + 8;
    const inner = body.radius * 0.5;
    const arcCenter = body.weaponAngle;

    if (stunned || kit.parryTimer > 0) {
      this.reflectProjectilesForShield(body, halfArc, outer, inner, false);
      return;
    }

    // Melee parry check.
    for (const e of this.enemyBodies(body.side)) {
      if (!MELEE_BEHAVIORS.has(e.kit.behavior)) continue;
      const arms = e.buffs.includes('triple') ? 3 : 1;
      const tipR = (e.kit.weapon.orbit + e.kit.weapon.reach) * e.sizeMult;
      for (let arm = 0; arm < arms; arm++) {
        const a = e.weaponAngle + (arm * TAU) / 3;
        const tx = e.x + Math.cos(a) * tipR;
        const ty = e.y + Math.sin(a) * tipR;
        const dx = tx - body.x;
        const dy = ty - body.y;
        const d = Math.hypot(dx, dy);
        if (d < inner || d > outer + 12) continue;
        if (Math.abs(angleDiff(Math.atan2(dy, dx), arcCenter)) > halfArc * 0.9) continue;

        // Parry!
        kit.parryTimer = (t.parryCooldown ?? 0.6) * (triple ? 0.6 : 1);
        this.parries++;
        kit.hitCount++;
        const shock = (t.parryShock ?? 4.4) * body.damageMult * this.escalation.damageScale * (triple ? 1.35 : 1);
        let dxe = e.x - body.x;
        let dye = e.y - body.y;
        const de = Math.hypot(dxe, dye) || 1;
        dxe /= de;
        dye /= de;
        e.vx += dxe * 380;
        e.vy += dye * 380;
        this.clampSpeed(e);
        e.stunTimer = Math.max(e.stunTimer, 0.55);
        e.hammerMark = null;
        this.setSquash(e, dxe, dye);
        const hpBefore = e.hp;
        this.dealDamage(body, e, shock, { kind: 'shock', counted: true, attacker: body, hitstop: 3, sourceSide: body.side });
        if (hpBefore > 0 && e.hp <= 0) {
          e.alive = false;
          this.handleLethal(e);
        }
        // Heal +4 (capped at max HP).
        const healAmt = t.parryHeal ?? 4;
        const before = body.hp;
        body.hp = Math.min(body.maxHp, body.hp + healAmt);
        const healed = body.hp - before;
        if (healed > 0.05) this.emit('heal', { side: body.side, x: body.x, y: body.y, damage: healed, kind: 'parry' });
        this.emit('parry', { side: body.side, otherSide: e.side, x: (body.x + e.x) / 2, y: (body.y + e.y) / 2 });
        this.emit('hit', {
          side: body.side,
          otherSide: e.side,
          uid: body.uid,
          targetUid: e.uid,
          x: e.x,
          y: e.y,
          damage: shock,
          kind: 'shock',
          heavy: false,
        });
        this.emitScale(body);
        this.reflectProjectilesForShield(body, halfArc, outer, inner, true);
        return;
      }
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
      if (d < inner || d > outer + 14) continue;
      if (Math.abs(angleDiff(Math.atan2(dy, dx), arcCenter)) > halfArc) continue;
      const nx = dx / (d || 1);
      const ny = dy / (d || 1);
      const vn = p.vx * nx + p.vy * ny;
      if (vn < 0) {
        p.vx -= 2 * vn * nx;
        p.vy -= 2 * vn * ny;
      }
      const sp = Math.hypot(p.vx, p.vy) || 1;
      const boost = sp * 1.15;
      p.vx = (p.vx / sp) * boost;
      p.vy = (p.vy / sp) * boost;
      p.side = body.side;
      p.reflected = true;
      p.hitUids.clear();
      p.damage = 6.0 * body.damageMult * (body.buffs.includes('triple') ? 1.35 : 1);
      p.color = body.color;
      p.accent = body.accent;
      if (emitEvents) {
        this.emit('reflect', { side: body.side, otherSide: p.side === body.side ? 1 - body.side : body.side, x: p.x, y: p.y });
      }
    }
  }

  /* ---- Bow: volleys of bouncing arrows ---- */
  private updateBow(body: FighterBody): void {
    this.rotateFreeWeapon(body);
    const kit = body.kit;
    if (body.stunTimer > 0) return;
    const w = kit.weapon;
    const t = kit.tuning;
    kit.fireTimer -= DT;
    if (kit.fireTimer > 0) return;
    const target = this.getPrimary(1 - body.side);
    if (!target || !target.alive) return;
    kit.fireTimer = w.fireInterval;

    const volleys = body.buffs.includes('triple') ? 3 : 1;
    const arrowCount = 1 + kit.bowBonusArrows;
    const distToTarget = Math.hypot(target.x - body.x, target.y - body.y);
    const leadT = (distToTarget / Math.max(1, w.projectileSpeed)) * 0.82;
    const baseAim =
      Math.atan2(target.y + target.vy * leadT - body.y, target.x + target.vx * leadT - body.x) + (this.rng.next() - 0.5) * 0.045;
    const arrowDamage = (t.arrowDamage ?? w.damage) * body.damageMult;
    const radius = 9 * body.sizeMult;
    const bounces = t.arrowBounces ?? 1;
    let shotAny = false;

    for (let v = 0; v < volleys; v++) {
      const volleyOffset = (v - (volleys - 1) / 2) * 0.24;
      for (let i = 0; i < arrowCount; i++) {
        const spread = (i - (arrowCount - 1) / 2) * 0.11;
        const ang = baseAim + volleyOffset + spread + (this.rng.next() - 0.5) * 0.035;
        const startX = body.x + Math.cos(ang) * (body.radius + 6);
        const startY = body.y + Math.sin(ang) * (body.radius + 6);
        this.projectiles.push({
          uid: this.nextProjUid++,
          side: body.side,
          ownerUid: body.uid,
          kind: 'arrow',
          x: startX,
          y: startY,
          vx: Math.cos(ang) * w.projectileSpeed,
          vy: Math.sin(ang) * w.projectileSpeed,
          radius,
          damage: arrowDamage,
          life: 3.2,
          maxLife: 3.2,
          age: 0,
          bouncesLeft: bounces,
          homingDelay: 0,
          homingSpeed: 0,
          returning: false,
          reflected: false,
          angle: ang,
          spin: 0,
          color: body.color,
          accent: body.accent,
          hitUids: new Set(),
        });
        shotAny = true;
      }
    }
    if (shotAny) this.emit('shoot', { side: body.side, uid: body.uid, x: body.x, y: body.y, kind: 'arrow' });
  }

  /* ---- Boomerang: looping blades that grow on every catch ---- */
  private updateBoomerangThrow(body: FighterBody): void {
    this.rotateFreeWeapon(body);
    const kit = body.kit;
    if (body.stunTimer > 0) return;
    const w = kit.weapon;
    const t = kit.tuning;
    kit.fireTimer -= DT;
    if (kit.fireTimer > 0) return;
    const activeCap = (t.boomActiveCap ?? 2) + (body.buffs.includes('triple') ? 2 : 0);
    const active = this.projectiles.filter((p) => p.kind === 'boomerang' && p.ownerUid === body.uid && p.side === body.side).length;
    if (active >= activeCap) {
      kit.fireTimer = 0.15;
      return;
    }
    const target = this.getPrimary(1 - body.side);
    if (!target || !target.alive) return;
    kit.fireTimer = w.fireInterval;
    const throws = body.buffs.includes('triple') ? 3 : 1;
    const aim = this.aimAngleAt(body, target);
    const speed = w.projectileSpeed;
    const damage = w.damage * body.damageMult * (0.55 + 0.45 * Math.min(2.6, body.sizeMult));
    for (let i = 0; i < throws; i++) {
      const ang = aim + (i - (throws - 1) / 2) * 0.34;
      this.projectiles.push({
        uid: this.nextProjUid++,
        side: body.side,
        ownerUid: body.uid,
        kind: 'boomerang',
        x: body.x + Math.cos(ang) * (body.radius + 6),
        y: body.y + Math.sin(ang) * (body.radius + 6),
        vx: Math.cos(ang) * speed,
        vy: Math.sin(ang) * speed,
        radius: 15 * body.sizeMult,
        damage,
        life: 5.0,
        maxLife: 5.0,
        age: 0,
        bouncesLeft: 3,
        homingDelay: t.boomHomingDelay ?? 0.42,
        homingSpeed: t.boomReturnSpeed ?? 820,
        returning: false,
        reflected: false,
        angle: ang,
        spin: 15,
        color: body.color,
        accent: body.accent,
        hitUids: new Set(),
      });
    }
    this.emit('shoot', { side: body.side, uid: body.uid, x: body.x, y: body.y, kind: 'boomerang' });
  }

  /* ---- Laser: charges, fires an instant piercing beam, charge drops per hit ---- */
  private updateLaser(body: FighterBody): void {
    this.rotateFreeWeapon(body);
    const kit = body.kit;
    if (body.stunTimer > 0) return;
    const t = kit.tuning;
    kit.chargeTimer += DT;
    if (kit.chargeTimer < kit.laserChargeTime) return;
    const target = this.getPrimary(1 - body.side);
    if (!target || !target.alive) {
      kit.chargeTimer = kit.laserChargeTime;
      return;
    }
    kit.chargeTimer = 0;
    const baseAim = Math.atan2(target.y - body.y, target.x - body.x);
    const beams = body.buffs.includes('triple') ? 3 : 1;
    const width = (t.beamWidth ?? 30) * body.sizeMult;
    const range = t.beamRange ?? 1400;
    const dmg = (t.laserDamage ?? kit.weapon.damage) * body.damageMult * this.escalation.damageScale;
    let beamHit = false;

    for (let i = 0; i < beams; i++) {
      const angle = baseAim + (i - (beams - 1) / 2) * 0.2;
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
        life: (t.beamLife ?? 0.3) * (body.buffs.includes('triple') ? 1.15 : 1),
        maxLife: (t.beamLife ?? 0.3) * (body.buffs.includes('triple') ? 1.15 : 1),
        color: body.color,
        accent: body.accent,
      };
      this.beams.push(beam);

      for (const e of this.bodies) {
        if (!e.alive || e.side === body.side) continue;
        const rx = e.x - body.x;
        const ry = e.y - body.y;
        const along = rx * dx + ry * dy;
        if (along < -e.radius || along > range) continue;
        const perp = Math.abs(-rx * dy + ry * dx);
        if (perp > width / 2 + e.radius) continue;
        e.vx += dx * 150;
        e.vy += dy * 150;
        this.clampSpeed(e);
        this.setSquash(e, dx, dy);
        this.dealDamage(body, e, dmg, { kind: 'beam', counted: true, attacker: body, hitstop: 4, sourceSide: body.side });
        if (e.hp <= 0 && e.alive) {
          e.alive = false;
          this.handleLethal(e);
        }
        this.emit('hit', {
          side: body.side,
          otherSide: e.side,
          uid: body.uid,
          targetUid: e.uid,
          x: e.x,
          y: e.y,
          damage: dmg,
          kind: 'beam',
          heavy: true,
        });
        beamHit = true;
        if (e.role === 'primary' || e.role === 'boss') {
          kit.laserChargeTime = Math.max(t.chargeMin ?? 0.6, kit.laserChargeTime - (t.chargeDrop ?? 0.11));
          this.emitScale(body);
        }
      }
    }
    if (beamHit) this.requestHitstop(4);
    this.emit('shoot', { side: body.side, uid: body.uid, x: body.x, y: body.y, kind: 'laser' });
  }

  private updateBeams(): void {
    for (let i = this.beams.length - 1; i >= 0; i--) {
      const b = this.beams[i];
      b.life -= DT;
      if (b.life <= 0) this.beams.splice(i, 1);
    }
  }

  /* ---- Melee sweep hit detection ---- */
  private updateMelee(attacker: FighterBody): void {
    const kit = attacker.kit;
    const w = kit.weapon;
    const spin = w.spin * attacker.spinMult * (attacker.stunTimer > 0 ? 0.15 : 1);
    const prevAngle = attacker.weaponAngle;
    const nextAngle = normAngle(prevAngle + spin * DT);
    attacker.weaponAngle = nextAngle;

    const arms = attacker.buffs.includes('triple') ? 3 : 1;
    const tipR = (w.orbit + w.reach) * attacker.sizeMult;
    const bladeInner = Math.max(0, w.orbit - w.reach) * attacker.sizeMult;
    const sweep = spin * DT;
    const targets = this.enemyBodies(attacker.side);
    if (targets.length === 0) return;

    for (let arm = 0; arm < arms; arm++) {
      const offset = (arm * TAU) / 3;
      const mid = prevAngle + offset + sweep * 0.5;
      const hitR = w.hitRadius * attacker.sizeMult * (arm > 0 ? 0.8 : 1);
      for (const target of targets) {
        const key = arm === 0 ? target.uid : arm * 1_000_000 + target.uid;
        if (kit.cooldowns.has(key)) continue;
        const dx = target.x - attacker.x;
        const dy = target.y - attacker.y;
        const d = Math.hypot(dx, dy);
        if (d > tipR + hitR + target.radius + 1) continue;
        if (d < bladeInner - hitR - target.radius) continue;
        // Swept annular sector: did the blade sweep across the target this frame?
        const halfWidth = sweep * 0.5 + Math.asin(Math.min(1, (hitR + target.radius) / Math.max(d, 1)));
        if (Math.abs(angleDiff(Math.atan2(dy, dx), mid)) > halfWidth) continue;
        kit.cooldowns.set(key, w.hitInterval * (arm > 0 ? 1.2 : 1));
        this.applyMeleeHit(attacker, target, arm);
      }
    }
  }

  private applyMeleeHit(attacker: FighterBody, target: FighterBody, armIndex: number): void {
    const kit = attacker.kit;
    const w = kit.weapon;
    const t = kit.tuning;
    const beh = kit.behavior;
    const armMult = armIndex > 0 ? 0.6 : 1;
    const base = (w.damage + kit.bonusDamage) * attacker.damageMult * armMult;
    const dmg = base * this.escalation.damageScale;

    // Knockback along attacker -> target.
    let dx = target.x - attacker.x;
    let dy = target.y - attacker.y;
    let d = Math.hypot(dx, dy);
    if (d < 1e-4) {
      dx = Math.cos(attacker.weaponAngle + (armIndex * TAU) / 3);
      dy = Math.sin(attacker.weaponAngle + (armIndex * TAU) / 3);
      d = 1;
    }
    dx /= d;
    dy /= d;
    target.vx += dx * w.knockback;
    target.vy += dy * w.knockback;
    this.clampSpeed(target);
    this.setSquash(target, dx, dy);

    const kind: HitKind = beh === 'scythe' ? 'scythe' : 'melee';
    const hitstop = dmg >= 8 ? 5 : dmg >= 4.5 ? 4 : 3;
    const hpBefore = target.hp;
    this.dealDamage(attacker, target, dmg, { kind, counted: true, attacker, hitstop, sourceSide: attacker.side });
    if (hpBefore > 0 && target.hp <= 0) {
      target.alive = false;
      this.handleLethal(target);
    }

    kit.hitCount++;

    // Hammer wall-slam mark.
    if (beh === 'melee' && t.slamMult !== undefined) {
      target.hammerMark = {
        byUid: attacker.uid,
        bySide: attacker.side,
        expires: this.time + (t.slamWindow ?? 1.0),
        bonus: dmg * t.slamMult,
      };
    }

    // Clone: spawn a mini-clone every N primary hits.
    if (beh === 'clone') {
      kit.cloneHits++;
      const every = t.cloneEvery ?? 4;
      if (kit.cloneHits % every === 0) this.spawnClone(attacker);
    }

    // Poison: apply one venom stack per hit.
    if (beh === 'poison') {
      const cap = t.poisonCap ?? 8;
      target.venomStacks = Math.min(cap, target.venomStacks + 1);
      target.venomSourceSide = attacker.side;
      kit.venomApplied = Math.max(kit.venomApplied, target.venomStacks);
    }

    // Generic scaling (hits on summoned minis only feed half a stack).
    this.applyOnHitScaling(attacker, armIndex, target.isMini);

    // Events.
    this.emit('hit', {
      side: attacker.side,
      otherSide: target.side,
      uid: attacker.uid,
      targetUid: target.uid,
      x: target.x,
      y: target.y,
      damage: dmg,
      kind,
      heavy: hitstop >= 5,
    });

    if (kit.scaling.type === 'damage' || kit.scaling.type === 'speed' || kit.scaling.type === 'size' || beh === 'poison' || beh === 'clone') {
      this.emitScale(attacker);
    }
  }

  private applyOnHitScaling(attacker: FighterBody, armIndex: number, miniTarget = false): void {
    const kit = attacker.kit;
    const sc = kit.scaling;
    const armMult = (armIndex > 0 ? 0.5 : 1) * (miniTarget ? 0.5 : 1);
    if (sc.type === 'damage') {
      kit.bonusDamage += sc.perHit * armMult;
    } else if (sc.type === 'speed') {
      const grow = 1 + sc.perHit * (miniTarget ? 0.5 : 1);
      kit.speedStacks++;
      attacker.speedMult *= grow;
      attacker.spinMult = Math.min(4, attacker.spinMult * grow);
      attacker.vx *= grow;
      attacker.vy *= grow;
      this.clampSpeed(attacker);
    } else if (sc.type === 'size' && kit.behavior !== 'boomerang') {
      attacker.sizeMult = Math.min(8, attacker.sizeMult * (1 + sc.perHit * (miniTarget ? 0.5 : 1)));
    }
  }

  private spawnClone(owner: FighterBody): void {
    const kit = owner.kit;
    const t = kit.tuning;
    const cap = t.cloneCap ?? 6;
    const active = this.bodies.filter((b) => b.alive && b.side === owner.side && b.role === 'clone').length;
    if (active >= cap) return;
    const def = this.defs[owner.side];
    const miniKit = makeKit(def, {
      behavior: 'melee',
      archetype: 'clone',
      weapon: {
        orbit: 22,
        reach: 20,
        hitRadius: 13,
        spin: 6.6,
        damage: (t.cloneDamage ?? 2.0) / (owner.damageMult || 1),
        hitInterval: t.cloneInterval ?? 0.65,
        knockback: 120,
        fireInterval: 0,
        projectileSpeed: 0,
      },
      tuning: {},
      scaling: { type: 'none', perHit: 0, label: 'CLONES' },
    });
    const enemy = this.getPrimary(1 - owner.side);
    let ang = owner.weaponAngle + Math.PI;
    if (enemy) ang = Math.atan2(enemy.y - owner.y, enemy.x - owner.x) + this.rng.range(-0.5, 0.5);
    const mini = this.createBody(def, owner.side, 'clone', miniKit, {
      x: owner.x + Math.cos(ang) * (owner.radius + 22),
      y: owner.y + Math.sin(ang) * (owner.radius + 22),
      vx: Math.cos(ang) * 420 + owner.vx * 0.3,
      vy: Math.sin(ang) * 420 + owner.vy * 0.3,
      radius: 15,
      baseSpeed: 380,
      sizeMult: 0.8,
      damageMult: owner.damageMult,
      emblem: 'clone',
    });
    mini.name = owner.name;
    // Never spawn a mini inside another body or outside the walls.
    for (let pass = 0; pass < 8; pass++) {
      const bb = this.bounds;
      mini.x = clamp(mini.x, bb.left + mini.radius, bb.right - mini.radius);
      mini.y = clamp(mini.y, bb.top + mini.radius, bb.bottom - mini.radius);
      let moved = false;
      for (const other of this.bodies) {
        if (!other.alive) continue;
        let ox = mini.x - other.x;
        let oy = mini.y - other.y;
        let od = Math.hypot(ox, oy);
        const minD = mini.radius + other.radius + 1;
        if (od >= minD) continue;
        if (od < 1e-4) {
          ox = Math.cos(ang);
          oy = Math.sin(ang);
          od = 1;
        }
        mini.x = other.x + (ox / od) * minD;
        mini.y = other.y + (oy / od) * minD;
        moved = true;
      }
      if (!moved) break;
    }
    this.clampSpeed(mini);
    this.bodies.push(mini);
    this.clonesSpawned++;
    const count = active + 1;
    this.emit('clone_spawn', { side: owner.side, uid: owner.uid, x: mini.x, y: mini.y, value: String(count) });
    this.emit('scale', { side: owner.side, label: 'CLONES', value: `x${count}`, x: owner.x, y: owner.y });
  }

  /* --------------------------- projectiles ------------------------- */

  private updateProjectiles(): void {
    const bounds = this.bounds;
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.age += DT;
      p.life -= DT;
      if (p.life <= 0) {
        this.projectiles.splice(i, 1);
        continue;
      }

      // Boomerang homing loop-back.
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
          const turn = clamp(diff, -0.17, 0.17);
          const newAng = cur + turn;
          const curSp = Math.hypot(p.vx, p.vy);
          const sp = Math.max(curSp, p.homingSpeed * 0.7) + (p.homingSpeed - Math.min(curSp, p.homingSpeed)) * 0.12;
          const finalSp = clamp(sp, 300, 1500);
          p.vx = Math.cos(newAng) * finalSp;
          p.vy = Math.sin(newAng) * finalSp;
          p.angle = newAng;

          // Catch (only for the original thrower's unreflected blade).
          if (!p.reflected && d <= owner.radius + p.radius + 4) {
            this.projectiles.splice(i, 1);
            const t = owner.kit.tuning;
            const grow = t.boomGrow ?? 0.12;
            const capSize = t.boomCap ?? 2.6;
            const before = owner.sizeMult;
            // Boomerang growth is relative to its own growth cap, not the giant buff.
            const giantMult = owner.buffs.includes('giant') ? 2 : 1;
            const baseSize = before / giantMult;
            const grown = Math.min(capSize, baseSize * (1 + grow));
            owner.sizeMult = grown * giantMult;
            owner.kit.boomCatches++;
            this.emit('scale', {
              side: owner.side,
              uid: owner.uid,
              label: 'SIZE',
              value: `${owner.sizeMult.toFixed(2)}x`,
              x: owner.x,
              y: owner.y,
            });
            continue;
          }
        }
      }

      p.x += p.vx * DT;
      p.y += p.vy * DT;
      if (p.kind === 'boomerang') {
        p.angle = normAngle(p.angle + p.spin * DT);
      } else {
        p.angle = Math.atan2(p.vy, p.vx);
      }

      // Walls: elastic bounce until bounces run out.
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

      // Pillars bounce projectiles (no bounce cost).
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

      // Body hits.
      let consumed = false;
      for (const e of this.bodies) {
        if (!e.alive || e.side === p.side || p.hitUids.has(e.uid)) continue;
        const d = Math.hypot(e.x - p.x, e.y - p.y);
        if (d > e.radius + p.radius) continue;
        p.hitUids.add(e.uid);
        const owner = this.bodyByUid(p.ownerUid);
        const dmg = p.damage * this.escalation.damageScale;
        const sp = Math.hypot(p.vx, p.vy) || 1;
        const nx = p.vx / sp;
        const ny = p.vy / sp;
        e.vx += nx * (p.kind === 'boomerang' ? 240 : 160);
        e.vy += ny * (p.kind === 'boomerang' ? 240 : 160);
        this.clampSpeed(e);
        this.setSquash(e, nx, ny);
        const hpBefore = e.hp;
        this.dealDamage(owner && owner.alive ? owner : null, e, dmg, {
          kind: 'projectile',
          counted: true,
          attacker: owner && owner.alive ? owner : null,
          hitstop: 3,
          sourceSide: p.side,
        });
        if (hpBefore > 0 && e.hp <= 0) {
          e.alive = false;
          this.handleLethal(e);
        }
        this.requestHitstop(3);
        this.emit('hit', {
          side: p.side,
          otherSide: e.side,
          uid: p.ownerUid,
          targetUid: e.uid,
          x: e.x,
          y: e.y,
          damage: dmg,
          kind: 'projectile',
          heavy: false,
        });
        if (owner && owner.alive && owner.kit.behavior === 'bow' && p.kind === 'arrow' && !p.reflected && !e.isMini) {
          owner.kit.hitCount++;
          owner.kit.bowHits++;
          const every = owner.kit.tuning.arrowsEvery ?? 3;
          const capArrows = owner.kit.tuning.arrowCap ?? 4;
          if (owner.kit.bowHits % every === 0 && owner.kit.bowBonusArrows < capArrows) {
            owner.kit.bowBonusArrows++;
            this.emitScale(owner);
          }
        }
        if (p.kind === 'arrow') {
          consumed = true;
          break;
        }
      }
      if (consumed) this.projectiles.splice(i, 1);
    }
  }

  /* ----------------------- crate & continuous ---------------------- */

  private checkCratePickup(): void {
    const crate = this.crate;
    if (!crate || !crate.active) return;
    for (const b of this.bodies) {
      if (!b.alive || (b.role !== 'primary' && b.role !== 'boss')) continue;
      const d = Math.hypot(b.x - crate.x, b.y - crate.y);
      if (d <= crate.radius + b.radius) {
        this.grantCrate(b.side, false, false);
        return;
      }
    }
  }

  private updateContinuousDamage(): void {
    for (const b of this.bodies) {
      if (!b.alive) continue;

      // Poison DoT: 1 HP/s per stack.
      if (b.venomStacks > 0) {
        const dmg = b.venomStacks * VENOM_DPS_PER_STACK * DT * this.escalation.damageScale;
        const attacker = b.venomSourceSide !== null ? this.getPrimary(b.venomSourceSide) : null;
        const actual = this.dealDamage(attacker && attacker.alive ? attacker : null, b, dmg, {
          kind: 'venom',
          counted: false,
          flash: false,
          attacker: attacker && attacker.alive ? attacker : null,
          sourceSide: b.venomSourceSide ?? undefined,
        });
        b.venomAccum += actual;
        b.venomSfxT += DT;
        if (b.venomSfxT >= 0.5) {
          if (b.venomAccum >= 0.5) {
            this.emit('dot', {
              side: b.venomSourceSide ?? undefined,
              otherSide: b.side,
              x: b.x,
              y: b.y - b.radius,
              damage: b.venomAccum,
              kind: 'venom',
            });
          }
          b.venomAccum = 0;
          b.venomSfxT = 0;
        }
        if (b.hp <= 0) {
          b.alive = false;
          this.handleLethal(b);
          continue;
        }
      }

      // Magnet aura burn (primary magnet sources).
      for (const m of this.bodies) {
        if (!m.alive || m.kit.behavior !== 'magnet' || m.side === b.side) continue;
        const t = m.kit.tuning;
        const radius = (t.auraRadius ?? 175) * (1 + 0.5 * (m.sizeMult - 1));
        const d = Math.hypot(b.x - m.x, b.y - m.y);
        if (d > radius + b.radius) continue;
        const dmg = (t.auraDps ?? 3.2) * m.damageMult * DT * this.escalation.damageScale * (m.buffs.includes('triple') ? 1.2 : 1);
        const actual = this.dealDamage(m, b, dmg, {
          kind: 'aura',
          counted: false,
          flash: false,
          attacker: m,
          sourceSide: m.side,
        });
        m.kit.auraAccum += actual;
        m.kit.auraSfxT += DT;
        if (m.kit.auraSfxT >= 0.24) {
          if (m.kit.auraAccum >= 0.4) {
            this.emit('dot', { side: m.side, otherSide: b.side, x: b.x, y: b.y - b.radius, damage: m.kit.auraAccum, kind: 'aura', uid: m.uid });
          }
          m.kit.auraAccum = 0;
          m.kit.auraSfxT = 0;
        }
        if (b.hp <= 0) break;
      }
      if (b.hp <= 0) {
        b.alive = false;
        this.handleLethal(b);
        continue;
      }

      // Lava hazard burn.
      if (this.inHazard(b)) {
        const dmg = LAVA_BURN_DPS * DT * this.escalation.damageScale;
        const absorbed = this.absorbWithShield(b, dmg);
        const hpDmg = Math.min(b.hp, Math.max(0, dmg - absorbed));
        b.hp -= hpDmg;
        b.lastHitTime = this.time;
        b.lavaAccum += absorbed + hpDmg;
        b.lavaSfxT += DT;
        if (b.lavaSfxT >= 0.7) {
          if (b.lavaAccum >= 1) {
            this.emit('dot', { x: b.x, y: b.y - b.radius, damage: b.lavaAccum, kind: 'lava', side: b.side });
          }
          b.lavaAccum = 0;
          b.lavaSfxT = 0;
        }
        if (b.hp <= 0) {
          b.alive = false;
          this.handleLethal(b);
        }
      }
    }
  }

  /* --------------------------- damage core ------------------------- */

  private absorbWithShield(target: FighterBody, amount: number): number {
    if (target.shield <= 0) return 0;
    const absorbed = Math.min(target.shield, amount);
    target.shield -= absorbed;
    return absorbed;
  }

  private dealDamage(attacker: FighterBody | null, target: FighterBody, amount: number, opts: DamageOptions): number {
    if (!target.alive || amount <= 0) return 0;
    let remaining = amount;
    const absorbed = this.absorbWithShield(target, remaining);
    remaining -= absorbed;
    const sourceSide = opts.sourceSide ?? attacker?.side ?? (target.side === 0 ? 1 : 0);

    if (absorbed > 0) target.lastHitTime = this.time;

    let hpDamage = 0;
    if (remaining > 0) {
      hpDamage = Math.min(target.hp, remaining);
      target.hp -= hpDamage;
      target.lastHitTime = this.time;
      if (opts.flash !== false) target.flashFrames = 2;
      if (opts.kind !== 'venom' && opts.kind !== 'aura' && opts.kind !== 'lava') {
        target.squashFrames = 6;
      }
    }

    const effective = hpDamage + absorbed;
    if (effective <= 0) return 0;

    // First blood + hit counters.
    if (this.firstHitSide === null) {
      this.firstHitSide = sourceSide;
      this.firstHitTime = this.time;
      const primary = this.getPrimary(sourceSide);
      this.firstHitName = primary ? primary.name : this.names[sourceSide];
      this.firstHitScaleLabel = primary ? primary.kit.scaling.label : '';
    }
    if (opts.counted !== false) {
      this.hits[sourceSide]++;
      this.lastCountedHitAt = this.time;
    }

    // Lowest team HP.
    const team = this.teamHp(target.side);
    if (team < this.lowestHp[target.side]) this.lowestHp[target.side] = team;

    // Lifesteal (archetype or Vampire buff, whichever is higher).
    if (attacker && attacker.alive) {
      const rate = Math.max(attacker.kit.tuning.lifesteal ?? 0, attacker.buffs.includes('vampire') ? VAMPIRE_BUFF_LIFESTEAL : 0);
      if (rate > 0) {
        const before = attacker.hp;
        attacker.hp = Math.min(attacker.maxHp, attacker.hp + effective * rate);
        const healed = attacker.hp - before;
        if (healed >= 1) {
          this.emit('heal', { side: attacker.side, uid: attacker.uid, x: attacker.x, y: attacker.y, damage: healed, kind: 'lifesteal' });
        }
      }
    }

    // Speed doubles chaos: every clash boosts arena speed.
    if (this.chaos === 'speed_doubles' && opts.kind !== 'venom' && opts.kind !== 'aura' && opts.kind !== 'lava') {
      this.boostSpeedOnClash();
    }

    // 1 HP clutch callout: fighter at <= 8 HP lands a hit.
    if (
      opts.kind !== 'venom' &&
      opts.kind !== 'aura' &&
      opts.kind !== 'lava' &&
      attacker &&
      attacker.alive &&
      (attacker.role === 'primary' || attacker.role === 'boss') &&
      attacker.hp > 0 &&
      attacker.hp <= 8 &&
      !this.clutchFired[attacker.side]
    ) {
      this.clutchFired[attacker.side] = true;
      if (this.clutchSide === null) {
        this.clutchSide = attacker.side;
        this.clutchHp = Math.max(1, Math.round(attacker.hp));
        this.clutchTime = this.time;
      }
      this.emit('clutch', { side: attacker.side, x: attacker.x, y: attacker.y, damage: attacker.hp, value: `${Math.max(1, Math.round(attacker.hp))} HP` });
    }

    // Hitstop request.
    if (opts.hitstop) this.requestHitstop(opts.hitstop);

    return effective;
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

  private handleLethal(body: FighterBody): void {
    this.lastDead[body.side] = body;
    if (body.role === 'clone') {
      this.emit('mini_ko', { side: body.side, uid: body.uid, x: body.x, y: body.y, kind: 'clone' });
    } else if (body.role === 'swarm') {
      this.emit('mini_ko', { side: body.side, uid: body.uid, x: body.x, y: body.y, kind: 'swarm' });
    }
  }

  /* ---------------------------- match end -------------------------- */

  private checkMatchEnd(): void {
    if (this.finished) return;
    const alive0 = this.aliveCount(0);
    const alive1 = this.aliveCount(1);

    if (alive0 > 0 && alive1 > 0) {
      if (this.time >= MAX_MATCH_TIME) {
        const f0 = this.teamHp(0) / this.teamMaxHp(0);
        const f1 = this.teamHp(1) / this.teamMaxHp(1);
        this.timedOut = true;
        this.finishMatch(f0 >= f1 ? 0 : 1, 'timeout');
      }
      return;
    }

    if (alive0 === 0 && alive1 === 0) {
      // Simultaneous KO: the side with more remaining HP takes it.
      const f0 = this.teamHp(0);
      const f1 = this.teamHp(1);
      this.finishMatch(f0 >= f1 ? 0 : 1, 'double_ko');
      return;
    }
    this.finishMatch(alive0 > 0 ? 0 : 1, 'ko');
  }

  private finishMatch(winnerSide: 0 | 1, kind: 'ko' | 'timeout' | 'double_ko'): void {
    if (this.finished) return;
    this.finished = true;
    this.winnerSide = winnerSide;
    this.koTime = this.time;
    const loserSide = (1 - winnerSide) as 0 | 1;

    // Find the loser anchor body for the shatter position.
    const deadLoser = this.lastDead[loserSide];
    let loser = deadLoser && deadLoser.hp <= 0 ? deadLoser : this.getPrimary(loserSide);
    if (!loser) {
      const sideBodies = this.bodies.filter((b) => b.side === loserSide);
      loser = sideBodies.length > 0 ? sideBodies[sideBodies.length - 1] : this.bodies[this.bodies.length - 1];
    }
    const winner = this.getPrimary(winnerSide);
    this.finalHp = [this.teamHp(0), this.teamHp(1)];

    this.emit('ko', {
      side: winnerSide,
      otherSide: loserSide,
      x: loser.x,
      y: loser.y,
      uid: winner?.uid,
      targetUid: loser.uid,
      kind,
      heavy: true,
    });

    // Summoned clones vanish with their owner.
    for (const b of this.bodies) {
      if (b.role === 'clone') {
        b.alive = false;
        b.hp = 0;
      }
    }
    this.projectiles.length = 0;
    this.beams.length = 0;
    this.hitstopFrames = 0;
  }

  /* ----------------------------- pills ----------------------------- */

  emitScale(body: FighterBody): void {
    if (body.role !== 'primary' && body.role !== 'boss') return;
    const pill = this.getScalePill(body);
    this.emit('scale', {
      side: body.side,
      uid: body.uid,
      label: pill.label,
      value: pill.value,
      x: body.x,
      y: body.y - body.radius,
    });
  }

  getScalePill(body: FighterBody): ScalePill {
    const kit = body.kit;
    const w = kit.weapon;
    const t = kit.tuning;
    switch (kit.behavior) {
      case 'scythe':
        return { label: 'HEAL', value: `${Math.round((t.lifesteal ?? 0.35) * 100)}%` };
      case 'bow':
        return { label: 'ARROWS', value: `${1 + kit.bowBonusArrows}` };
      case 'clone': {
        const active = this.bodies.filter((b) => b.alive && b.side === body.side && b.role === 'clone').length;
        return { label: 'CLONES', value: `${active}` };
      }
      case 'shield':
        return { label: 'HEAL', value: `+${t.parryHeal ?? 4}` };
      case 'boomerang':
        return { label: 'SIZE', value: `${body.sizeMult.toFixed(2)}x` };
      case 'laser':
        return { label: 'CHARGE', value: `${kit.laserChargeTime.toFixed(1)}s` };
      case 'magnet':
        return { label: 'AURA', value: kit.magnetMode === 'pull' ? 'PULL' : 'REPEL' };
      case 'poison':
        return { label: 'VENOM', value: `x${kit.venomApplied}` };
      default: {
        const sc = kit.scaling;
        if (sc.type === 'speed') return { label: sc.label, value: `${body.speedMult.toFixed(1)}x` };
        if (sc.type === 'size') return { label: sc.label, value: `${body.sizeMult.toFixed(2)}x` };
        if (t.slamMult !== undefined) return { label: 'SLAM', value: `${t.slamMult}x` };
        return { label: sc.label, value: `${Math.round((w.damage + kit.bonusDamage) * body.damageMult)}` };
      }
    }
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
    const deadLoser = this.lastDead[side];
    if (deadLoser && deadLoser.hp <= 0) return deadLoser;
    return this.getPrimary(side);
  }

  summary(): MatchSummary {
    const winnerSide = this.winnerSide;
    const loserSide = winnerSide === null ? null : ((1 - winnerSide) as 0 | 1);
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
      overtimeTriggered: this.escalation.overtimeTriggered,
      overtimeTime: this.escalation.overtimeTime,
      crateWinnerSide: this.crateWinnerSide,
      crateWinAuto: this.crateWinAuto,
      crateWinBoth: this.crateWinBoth,
      crateBuff: this.crateBuff,
      crateSpawnTime: this.crateSpawnTime,
      suddenDeath: this.escalation.suddenDeath,
      suddenDeathTime: this.escalation.suddenDeathTime,
      damageScale: this.escalation.damageScale,
      lowestHp: [this.lowestHp[0], this.lowestHp[1]],
      clutchSide: this.clutchSide,
      clutchHp: this.clutchHp,
      clutchTime: this.clutchTime,
      wallSlams: [this.wallSlams[0], this.wallSlams[1]],
      parries: this.parries,
      clonesSpawned: this.clonesSpawned,
      swaps: this.swaps,
      koTime: this.koTime,
      finalHp: [this.finalHp[0], this.finalHp[1]],
      maxObservedSpeed: this.maxObservedSpeed,
      minObservedSpeed: this.minObservedSpeed === Number.POSITIVE_INFINITY ? 0 : this.minObservedSpeed,
    };
  }
}

/** Run a full match headlessly (used by balance_sim and deterministic checks). */
export function simulateMatch(defA: FighterDef, defB: FighterDef, chaos: ChaosRuleId, seed: number, maxFrames = 20000): { engine: MatchEngine; summary: MatchSummary } {
  const engine = new MatchEngine(defA, defB, chaos, seed, { collectEvents: false });
  let steps = 0;
  while (!engine.finished && steps < maxFrames) {
    engine.step();
    steps++;
  }
  return { engine, summary: engine.summary() };
}
