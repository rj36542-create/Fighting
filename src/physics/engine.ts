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
import { resolveTerritoryColors } from '../render25d/territoryTiles';
import { Escalation, type CrateState, type EscalationHost } from './escalation';
import { Rng, clamp, damp, hashSeed } from './rng';
import { createSteeringState, type SteeringState } from './steering';
import { FLIP_TIME, TerritoryGrid } from './territory';

/* ------------------------------------------------------------------ */
/* Limits & constants                                                  */
/* ------------------------------------------------------------------ */

export const MIN_SPEED = 240;
export const MAX_SPEED = 980;
export const WALL_RESTITUTION = 1.0;
export const DOUBLE_INTERVAL_SECONDS = 5.0;
export const WIN_TERRITORY_PCT = 100.0;
/** Above this many active summons, new units merge into Mega units (power stays uncapped). */
export const SQUADRON_MERGE_LIMIT = 40;
/** Above this many clone bodies, new clones merge into existing Mega clones (power stays uncapped). */
export const CLONE_MERGE_LIMIT = 40;
export const LAVA_STEP_SECONDS = 8;
export const LAVA_STEP_PX = 24;
export const LAVA_STEP_CAP = 220;
export const WEAPON_SWAP_SECONDS = 10;
export const PILLAR_SPEED_MULT = 1.85;
export const HITSTOP_35MS_FRAMES = 2;
export const PARRY_HITSTOP_FRAMES = 3;
export const MAX_FRAMES = 10800; // 180s safety timeout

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

const SWORD_DEPTHS = [2, 3, 4, 6, 8];
const ARROW_TABLE = [1, 2, 3, 5, 8, 12];
const GLAIVE_TABLE = [1, 2, 3, 4, 6];
const DAGGER_FLURRY = [2, 3, 5, 8];

/* Uncapped growth curves: past the table, keep climbing forever. */
function swordDepth(hits: number): number {
  const n = Math.floor(hits / 2);
  return n < SWORD_DEPTHS.length ? SWORD_DEPTHS[n] : 8 + (n - SWORD_DEPTHS.length + 1) * 2;
}
function arrowCount(bounces: number): number {
  const n = Math.floor(bounces / 3);
  return n < ARROW_TABLE.length ? ARROW_TABLE[n] : 12 + (n - ARROW_TABLE.length + 1) * 4;
}
function glaiveCount(catches: number): number {
  const n = Math.floor(catches / 3);
  return n < GLAIVE_TABLE.length ? GLAIVE_TABLE[n] : 6 + (n - GLAIVE_TABLE.length + 1) * 2;
}
function daggerFlurry(hits: number): number {
  const n = Math.floor(hits / 2);
  return n < DAGGER_FLURRY.length ? DAGGER_FLURRY[n] : 8 + (n - DAGGER_FLURRY.length + 1) * 2;
}

const MODE_LABEL: Record<Archetype, string> = {
  sword: 'BLADE',
  dagger: 'FLURRY',
  hammer: 'HAMMER',
  bow: 'ARROWS',
  clone: 'CLONES',
  shield: 'ARMOR',
  boomerang: 'GLAIVES',
  laser: 'BEAMS',
  magnet: 'HIJACK',
  poison: 'VIRUS',
  vampire: 'BATS',
  wildcard: 'ROLL',
};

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
  bounces: number;
  cloneHits: number;
  cloneSpawnTimer: number;
  boomCatches: number;
  boomGlaives: number;
  boomHits: number;
  venomApplied: number;
  poisonDropTimer: number;
  poisonTimer: number;
  poisonLevel: number;
  siphonTimer: number;
  laserChargeTime: number;
  fireTimer: number;
  chargeTimer: number;
  magnetTimer: number;
  magnetMode: 'pull' | 'repel';
  magnetRadius: number;
  parryTimer: number;
  auraAccum: number;
  auraSfxT: number;
  bladeGrow: number;
  charge: number;
  laserShots: number;
  parryCharge: number;
  pulseCount: number;
  bitten: number;
  batCount: number;
  cloneCount: number;
  hijacks: number;
  flurry: number;
  cleaveDepth: number;
  wildIs: boolean;
  wildForm: Archetype | null;
  wildTimer: number;
  wildSwaps: number;
  cooldowns: Map<number, number>;
}

export interface FighterBody {
  uid: number;
  side: number;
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
  heading: number;
  radius: number;
  angle: number;
  weaponAngle: number;
  aimTimer: number;
  borderCooldown: number;
  actionKind: string;
  actionT: number;
  actionDur: number;
  trail: Array<{ x: number; y: number; t: number }>;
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
  stunTimer: number;
  flashFrames: number;
  squashFrames: number;
  squashNx: number;
  squashNy: number;
  alive: boolean;
  isMini: boolean;
  weaponCount: number;
  tierPulse: number;
  /** Extra merged clones stacked into this body (combined power = 1 + megaStacks). */
  megaStacks: number;
}

export interface Projectile {
  uid: number;
  side: number;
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
  side: number;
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

/** Animated border-breaking attack FX, drawn by worldRenderer.drawWeaponFx. */
export type FxKind =
  | 'slam'
  | 'crack'
  | 'ring'
  | 'scythe'
  | 'batBite'
  | 'cleave'
  | 'beamCharge'
  | 'muzzle'
  | 'split'
  | 'gong'
  | 'shieldWave'
  | 'venom'
  | 'flurry'
  | 'lightning'
  | 'hijack'
  | 'arrowFire'
  | 'glaiveCatch'
  | 'spark'
  | 'morph';

export interface EngineFx {
  uid: number;
  kind: FxKind;
  side: number;
  x: number;
  y: number;
  angle: number;
  t: number;
  life: number;
  /** Wind-up time before an impact (hammer raise, laser charge). */
  delay: number;
  size: number;
  value: number;
  tier: number;
  tx: number;
  ty: number;
  color: string;
  accent: string;
}

export type SummonKind = 'bat' | 'glaive' | 'arrow' | 'orb';

export interface Summon {
  uid: number;
  kind: SummonKind;
  side: number;
  ownerUid: number;
  x: number;
  y: number;
  sx: number;
  sy: number;
  cpx: number;
  cpy: number;
  tx: number;
  ty: number;
  vx: number;
  vy: number;
  speed: number;
  t: number;
  dur: number;
  life: number;
  state: 'out' | 'back';
  angle: number;
  spin: number;
  targetIdx: number;
  tileTimer: number;
  flips: number;
  lastIdx: number;
  hijacked: boolean;
  /** Combined squadron power of merged units (1 = single unit, >1 = Mega unit). */
  mega: number;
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
  /** Optional third fighter for a 1v1v1 battle. */
  third?: FighterDef;
  maxFrames?: number;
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
  finalTerritoryPct: [number, number];
  lowestTerritoryPct: [number, number];
  powerTierReached: number;
  maxMultiplier: number;
  powerTilesClaimed: [number, number];
  comebackWinner: boolean;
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

/* ------------------------------------------------------------------ */
/* Small math helpers                                                  */
/* ------------------------------------------------------------------ */

function wrapAngle(a: number): number {
  let r = a;
  while (r > Math.PI) r -= Math.PI * 2;
  while (r < -Math.PI) r += Math.PI * 2;
  return r;
}

function behaviorForArch(arch: Archetype): BehaviorKind {
  switch (arch) {
    case 'sword':
    case 'dagger':
    case 'hammer':
      return 'melee';
    case 'vampire':
      return 'scythe';
    case 'bow':
      return 'bow';
    case 'clone':
      return 'clone';
    case 'shield':
      return 'shield';
    case 'boomerang':
      return 'boomerang';
    case 'laser':
      return 'laser';
    case 'magnet':
      return 'magnet';
    case 'poison':
      return 'poison';
    default:
      return 'wildcard';
  }
}

function freshKit(def: FighterDef, behavior: BehaviorKind): FighterKit {
  return {
    defId: def.id,
    archetype: def.archetype,
    behavior,
    weapon: def.weapon,
    tuning: def.tuning,
    scaling: def.scaling,
    hitCount: 0,
    bonusDamage: 0,
    speedStacks: 0,
    bowHits: 0,
    bowBonusArrows: 0,
    bounces: 0,
    cloneHits: 0,
    cloneSpawnTimer: 0,
    boomCatches: 0,
    boomGlaives: 0,
    boomHits: 0,
    venomApplied: 0,
    poisonDropTimer: 0,
    poisonTimer: 0.4,
    poisonLevel: 0,
    siphonTimer: 0,
    laserChargeTime: 0,
    fireTimer: 0.6,
    chargeTimer: 0,
    magnetTimer: 0,
    magnetMode: 'pull',
    magnetRadius: 0,
    parryTimer: 0,
    auraAccum: 0,
    auraSfxT: 0,
    bladeGrow: 1,
    charge: 0,
    laserShots: 0,
    parryCharge: 0,
    pulseCount: 0,
    bitten: 0,
    batCount: 0,
    cloneCount: 1,
    hijacks: 0,
    flurry: 2,
    cleaveDepth: 2,
    wildIs: def.archetype === 'wildcard',
    wildForm: null,
    wildTimer: 1.1,
    wildSwaps: 0,
    cooldowns: new Map<number, number>(),
  };
}

interface PendingTimer {
  at: number;
  fn: () => void;
}

/* ------------------------------------------------------------------ */
/* Engine                                                              */
/* ------------------------------------------------------------------ */

export class MatchEngine {
  readonly seed: number;
  readonly chaos: ChaosRuleId;
  readonly defs: FighterDef[];
  readonly sideColors: string[];
  readonly sideAccents: string[];
  readonly territory: TerritoryGrid;
  readonly arena: Rect;
  readonly bounds: Rect;
  readonly escalation: Escalation;
  readonly rng: Rng;
  readonly bodies: FighterBody[] = [];
  readonly projectiles: Projectile[] = [];
  readonly pillars: Pillar[] = [];
  readonly beams: Beam[] = [];
  readonly summons: Summon[] = [];
  private readonly summonPool: Summon[] = [];
  private readonly fxPool: EngineFx[] = [];
  readonly fx: EngineFx[] = [];
  crate: CrateState | null = null;

  time = 0;
  frame = 0;
  hitstopFrames = 0;
  finished = false;
  timedOut = false;
  winnerSide: number | null = null;
  winnerBody: FighterBody | null = null;
  loserBody: FighterBody | null = null;

  sideCount: number;
  private events: EngineEvent[] = [];
  private collectEvents: boolean;
  private maxFrames: number;
  private nextUid = 1;
  private nextEventId = 1;
  private nextFxUid = 1;
  private nextSummonUid = 1;
  private nextBeamUid = 1;
  private timersArr: PendingTimer[] = [];
  private hits: number[] = [0, 0, 0];
  private lowestPct: number[] = [100, 100, 100];
  private firstHitSide: number | null = null;
  private firstHitTime: number | null = null;
  private firstHitName = '';
  private firstHitScaleLabel = '';
  private clonesSpawned = 0;
  private maxSpeedSeen = 0;
  private minSpeedSeen = MAX_SPEED;
  private sawOvertime = false;
  private sawSuddenDeath = false;
  private sweepFrames = 0;
  private trailingSample = 0;

  constructor(defA: FighterDef, defB: FighterDef, chaos: ChaosRuleId, seed: number, opts: MatchOptions = {}) {
    this.seed = seed >>> 0;
    this.chaos = chaos;
    this.collectEvents = opts.collectEvents ?? false;
    this.maxFrames = opts.maxFrames ?? MAX_FRAMES;
    this.rng = new Rng(this.seed);
    this.defs = opts.third ? [defA, defB, opts.third] : [defA, defB];
    this.sideCount = this.defs.length;
    this.arena = { x: ARENA.x, y: ARENA.y, w: ARENA.w, h: ARENA.h };
    this.bounds = { x: ARENA.x, y: ARENA.y, w: ARENA.w, h: ARENA.h };
    this.territory = new TerritoryGrid();
    this.territory.reset(this.sideCount);
    this.escalation = new Escalation();

    if (this.sideCount >= 3) {
      this.sideColors = this.pickThreeColors(defA.color, defB.color, this.defs[2].color);
    } else {
      const [c0, c1] = resolveTerritoryColors(defA.color, defB.color);
      this.sideColors = [c0, c1];
    }
    this.sideAccents = this.defs.map((d) => d.accent).concat(['#ffffff', '#ffffff', '#ffffff']).slice(0, this.sideCount);

    // Spawn one primary fighter per side on its own territory.
    for (let s = 0; s < this.sideCount; s++) {
      const def = this.defs[s];
      const pos = this.homePoint(s);
      const body = this.spawnBody(s, def.id, 'primary', pos.x, pos.y);
      body.emblem = def.archetype;
      this.bodies.push(body);
    }
  }

  /* ------------------------- Setup helpers ------------------------- */

  private pickThreeColors(a: string, b: string, c: string): string[] {
    const [ca, cb] = resolveTerritoryColors(a, b);
    const dist = (h1: string, h2: string): number => {
      const p = (h: string): number[] => {
        const s = h.replace('#', '');
        return [parseInt(s.slice(0, 2), 16), parseInt(s.slice(2, 4), 16), parseInt(s.slice(4, 6), 16)];
      };
      const [r1, g1, b1] = p(h1);
      const [r2, g2, b2] = p(h2);
      return Math.hypot(r1 - r2, g1 - g2, b1 - b2);
    };
    const pool = [c, '#facc15', '#a855f7', '#22d3ee', '#f97316', '#22c55e'];
    let best = c;
    let bestScore = -1;
    for (const cand of pool) {
      const score = Math.min(dist(cand, ca), dist(cand, cb));
      if (score > bestScore) {
        bestScore = score;
        best = cand;
      }
    }
    return [ca, cb, best];
  }

  private homePoint(side: number): { x: number; y: number } {
    const t = this.territory;
    if (this.sideCount >= 3) {
      let sx = 0;
      let sy = 0;
      let n = 0;
      for (let r = 0; r < t.rows; r++) {
        for (let c = 0; c < t.cols; c++) {
          if (t.owners[r * t.cols + c] !== side) continue;
          const dx = t.tileCenterX(c) - (ARENA.x + ARENA.w / 2);
          const dy = t.tileCenterY(r) - (ARENA.y + ARENA.h / 2);
          if (dx * dx + dy * dy > 300 * 300) continue;
          sx += t.tileCenterX(c);
          sy += t.tileCenterY(r);
          n++;
        }
      }
      if (n > 0) {
        const x = clamp(sx / n, ARENA.x + 40, ARENA.x + ARENA.w - 40);
        const y = clamp(sy / n, ARENA.y + 40, ARENA.y + ARENA.h - 40);
        if (t.ownerAtPoint(x, y) === side) return { x, y };
      }
    }
    const x = ARENA.x + ARENA.w / 2;
    const y = side === 0 ? ARENA.y + ARENA.h * 0.2 : ARENA.y + ARENA.h * 0.8;
    return { x, y };
  }

  private spawnBody(side: number, defId: string, role: BodyRole, x: number, y: number): FighterBody {
    const def = getFighter(defId) ?? this.defs[side] ?? this.defs[0];
    const kit = freshKit(def, role === 'clone' ? 'melee' : def.behavior);
    if (role === 'clone') {
      kit.archetype = 'clone';
      kit.behavior = 'clone';
      kit.wildIs = false;
    }
    const color = role === 'clone' ? (this.defs[side]?.accent ?? def.accent) : def.color;
    const accent = def.accent;
    const ang = this.rng.range(0, Math.PI * 2);
    const body: FighterBody = {
      uid: this.nextUid++,
      side,
      defId: role === 'clone' ? (this.defs[side]?.id ?? def.id) : def.id,
      name: def.name,
      role,
      emblem: def.archetype,
      color,
      accent,
      kit,
      steering: createSteeringState(def.archetype, this.rng),
      aiLocked: false,
      telegraphRatio: 0,
      overclockTimer: 0,
      x: clamp(x, ARENA.x + 24, ARENA.x + ARENA.w - 24),
      y: clamp(y, ARENA.y + 24, ARENA.y + ARENA.h - 24),
      prevX: x,
      prevY: y,
      vx: Math.cos(ang) * def.baseSpeed,
      vy: Math.sin(ang) * def.baseSpeed,
      heading: ang,
      radius: role === 'clone' ? def.radius * 0.62 : def.radius,
      angle: ang,
      weaponAngle: ang,
      aimTimer: 0,
      borderCooldown: this.rng.range(0, 0.2),
      actionKind: '',
      actionT: 0,
      actionDur: 0,
      trail: [],
      hp: def.hp,
      maxHp: def.hp,
      shield: 0,
      baseSpeed: role === 'clone' ? def.baseSpeed * 1.12 : def.baseSpeed,
      speedMult: 1,
      damageMult: 1,
      sizeMult: role === 'clone' ? 0.72 : 1,
      spinMult: 1,
      buffs: [],
      venomStacks: 0,
      stunTimer: 0,
      flashFrames: 0,
      squashFrames: 0,
      squashNx: 0,
      squashNy: 0,
      alive: true,
      isMini: role === 'clone',
      weaponCount: 1,
      tierPulse: 0,
      megaStacks: 0,
    };
    return body;
  }

  /* --------------------------- Accessors --------------------------- */

  get powerMult(): number {
    return 1;
  }

  get hazardInsetPx(): number {
    return 0;
  }

  getPrimary(side: number): FighterBody | undefined {
    return this.bodies.find((b) => b.alive && b.side === side && b.role !== 'clone') ?? this.bodies.find((b) => b.side === side);
  }

  /** Live archetype of a side's primary fighter (Wildcard morphs over time). */
  liveArchetype(side: number): Archetype {
    const b = this.getPrimary(side);
    return b ? this.effectiveArchetype(b) : 'sword';
  }

  private primaryOf(side: number): FighterBody | null {
    const p = this.bodies.find((b) => b.alive && b.side === side && b.role !== 'clone');
    return p ?? null;
  }

  private effectiveArchetype(b: FighterBody): Archetype {
    if (b.kit.archetype !== 'wildcard') return b.kit.archetype;
    return b.kit.wildForm ?? 'wildcard';
  }

  /** Live unique stat shown at the top of the fight HUD (e.g. "SLAM ×4", "MODE: BATS"). */
  liveStat(body: FighterBody): string {
    const kit = body.kit;
    const arch = this.effectiveArchetype(body);
    let core: string;
    switch (arch) {
      case 'hammer': {
        const power = Math.pow(2, Math.floor(kit.hitCount / 3));
        core = `SLAM ×${power}`;
        break;
      }
      case 'vampire':
        core = `BATS ${this.liveBats(body.side)}`;
        break;
      case 'sword':
        core = `CLEAVE ${swordDepth(kit.hitCount)}`;
        break;
      case 'laser':
        core = `BEAMS ${1 + Math.floor(kit.hitCount / 3)}`;
        break;
      case 'clone':
        core = `CLONES ${this.colonySize(body.side, body)}`;
        break;
      case 'shield':
        core = `ARMOR ${this.armorTiles(body.side)}`;
        break;
      case 'poison':
        core = `VIRUS ${Math.max(kit.poisonLevel, this.infectedTiles())}`;
        break;
      case 'bow':
        core = `ARROWS ${arrowCount(kit.bounces)}`;
        break;
      case 'boomerang':
        core = `GLAIVES ${glaiveCount(kit.boomCatches)}`;
        break;
      case 'dagger':
        core = `FLURRY ×${daggerFlurry(kit.hitCount)}`;
        break;
      case 'magnet':
        core = `HIJACK ${kit.hijacks}`;
        break;
      default:
        core = 'ROLL';
        break;
    }
    if (kit.wildIs) return `MODE: ${MODE_LABEL[arch]}`;
    return core;
  }

  private colonySize(side: number, body?: FighterBody): number {
    const src = body ?? this.bodies.find((b) => b.alive && b.side === side && b.role === 'primary');
    const total = src ? Math.max(src.kit.cloneCount, this.bodies.reduce((acc, b) => (b.alive && b.side === side && b.role === 'clone' ? acc + 1 + b.megaStacks : acc), 1)) : 1;
    return Math.max(1, total);
  }

  private liveBats(side: number): number {
    let n = 0;
    for (const b of this.bodies) {
      if (!b.alive || b.side !== side) continue;
      n += b.kit.batCount;
    }
    for (const s of this.summons) if (s.kind === 'bat' && s.side === side && s.hijacked) n += s.mega;
    return n;
  }

  private armorTiles(side: number): number {
    const t = this.territory;
    let n = 0;
    for (let i = 0; i < t.total; i++) {
      if (t.owners[i] === side && t.armor[i] > 0) n++;
    }
    return n;
  }

  private infectedTiles(): number {
    const t = this.territory;
    let n = 0;
    for (let i = 0; i < t.total; i++) if (t.infected[i] && t.owners[i] < t.sideCount) n++;
    return n;
  }

  /* ---------------------------- Events ----------------------------- */

  private emit(ev: Omit<EngineEvent, 'id' | 't'>): void {
    if (!this.collectEvents) return;
    this.events.push({ ...ev, id: this.nextEventId++, t: this.time });
  }

  drainEvents(): EngineEvent[] {
    if (this.events.length === 0) return [];
    const out = this.events;
    this.events = [];
    return out;
  }

  private noteHit(side: number, body: FighterBody): void {
    this.hits[side] = (this.hits[side] ?? 0) + 1;
    if (this.firstHitTime === null) {
      this.firstHitTime = this.time;
      this.firstHitSide = side;
      this.firstHitName = body.name;
      const def = this.defs[side];
      this.firstHitScaleLabel = def?.scaling?.label ?? body.kit.scaling.label;
    }
  }

  /* ------------------------------ FX ------------------------------- */

  private addFx(part: Partial<EngineFx> & { kind: FxKind; x: number; y: number }): void {
    const f = this.fxPool.pop() ?? ({} as EngineFx);
    f.uid = this.nextFxUid++;
    f.kind = part.kind;
    f.side = part.side ?? 0;
    f.x = part.x;
    f.y = part.y;
    f.angle = part.angle ?? 0;
    f.t = 0;
    f.life = part.life ?? 0.35;
    f.delay = part.delay ?? 0;
    f.size = part.size ?? 1;
    f.value = part.value ?? 0;
    f.tier = part.tier ?? 0;
    f.tx = part.tx ?? part.x;
    f.ty = part.ty ?? part.y;
    f.color = part.color ?? '#ffffff';
    f.accent = part.accent ?? '#ffffff';
    this.fx.push(f);
    if (this.fx.length > 160) {
      const old = this.fx.shift()!;
      this.fxPool.push(old);
    }
  }

  private schedule(delay: number, fn: () => void): void {
    this.timersArr.push({ at: this.time + delay, fn });
  }

  /* ----------------------------- Step ------------------------------ */

  step(): void {
    if (this.finished) {
      // Hold cleanly on the final 100% board: advance time so the outro stays alive.
      this.time += DT;
      this.frame++;
      this.sweepFrames++;
      this.updateFx(DT);
      this.updateBeams(DT);
      this.territory.step(this.time, this.rng, 0);
      return;
    }
    if (this.hitstopFrames > 0) {
      this.hitstopFrames--;
      return;
    }
    this.time += DT;
    this.frame++;
    const dt = DT;

    // Scheduled impacts (hammer slam landing, laser volley, ghost-hammer strikes).
    if (this.timersArr.length > 0) {
      const due = this.timersArr.filter((tm) => tm.at <= this.time);
      if (due.length > 0) {
        this.timersArr = this.timersArr.filter((tm) => tm.at > this.time);
        for (const tm of due) {
          if (this.finished) break;
          tm.fn();
        }
      }
    }

    // Fighters.
    for (const b of this.bodies) this.updateBody(b, dt);

    // Poison contagion per side.
    this.updateContagion(dt);

    // Summons (bats, glaives, arrows, orbs) + magnet hijack fields.
    this.updateSummons(dt);

    // Beams + FX + tile flip timers.
    this.updateBeams(dt);
    this.updateFx(dt);
    this.territory.step(this.time, this.rng, 0);

    // Track lowest territory and telemetry.
    for (let s = 0; s < this.sideCount; s++) {
      this.lowestPct[s] = Math.min(this.lowestPct[s] ?? 100, this.territory.pct(s));
    }
    if (this.escalation.overtimeTriggered) this.sawOvertime = true;
    if (this.escalation.suddenDeath) this.sawSuddenDeath = true;

    // Bounce trail sampling for every body (geometric neon trail).
    this.trailingSample++;
    if (this.trailingSample % 3 === 0) {
      for (const b of this.bodies) {
        if (!b.alive) continue;
        b.trail.push({ x: b.x, y: b.y, t: this.time });
        if (b.trail.length > 10) b.trail.shift();
      }
    }

    this.checkEnd();
  }

  private checkEnd(): void {
    if (this.finished) return;
    const t = this.territory;
    const alive: number[] = [];
    for (let s = 0; s < this.sideCount; s++) if (t.counts[s] > 0) alive.push(s);
    if (alive.length <= 1) {
      this.finishMatch(alive[0] ?? 0, false);
      return;
    }
    if (this.frame >= this.maxFrames) {
      let best = alive[0];
      for (const s of alive) if (t.counts[s] > t.counts[best]) best = s;
      this.finishMatch(best, true);
    }
  }

  private finishMatch(winnerSide: number, timedOut: boolean): void {
    if (this.finished) return;
    const t = this.territory;
    this.finished = true;
    this.timedOut = timedOut;
    this.winnerSide = winnerSide;
    this.winnerBody = this.primaryOf(winnerSide) ?? this.getPrimary(winnerSide) ?? null;
    this.loserBody = null;
    let loserCount = -1;
    for (let s = 0; s < this.sideCount; s++) {
      if (s === winnerSide) continue;
      const p = this.getPrimary(s);
      if (p && t.counts[s] > loserCount) {
        loserCount = t.counts[s];
        this.loserBody = p;
      }
    }
    // Final natural takeover: every remaining tile flips to the winner with the 130ms pop.
    t.finalSweep(winnerSide);
    t.toxicPools = [];
    // Loser primaries shatter; clones/summons clear.
    for (const b of this.bodies) {
      if (b.side !== winnerSide) {
        if (b.alive && b.role !== 'clone') {
          this.addFx({ kind: 'split', x: b.x, y: b.y, side: b.side, life: 0.5, size: 2.2, color: b.color, accent: '#ffffff' });
          this.addFx({ kind: 'ring', x: b.x, y: b.y, side: b.side, life: 0.55, size: 2.6, color: '#ffffff', accent: b.accent });
          this.emit({ type: 'ko', side: b.side, uid: b.uid, x: b.x, y: b.y });
        }
        b.alive = false;
      }
    }
    for (const s of this.summons) this.summonPool.push(s);
    this.summons.length = 0;
    if (this.winnerBody) {
      this.winnerBody.flashFrames = 8;
      this.winnerBody.tierPulse = 0.5;
    }
    // Winner primary teleports to a tile it owns to stand proudly for the outro.
    if (this.winnerBody) {
      const wb = this.winnerBody;
      if (t.ownerAtPoint(wb.x, wb.y) !== winnerSide) {
        wb.x = t.tileCenterX(Math.floor(t.cols / 2));
        wb.y = t.tileCenterY(Math.floor(t.rows / 2));
      }
    }
  }

  /* --------------------------- Body update ------------------------- */

  private pickTarget(b: FighterBody): void {
    const st = b.steering;
    const t = this.territory;
    st.timer = this.rng.range(0.5, 1.05);
    st.zigzagSign = st.zigzagSign === 1 ? -1 : 1;
    const base = Math.atan2(st.dirY, st.dirX) + st.zigzagSign * (b.isMini ? 1.3 : 0.85) + this.rng.range(-0.3, 0.3);
    st.dirX = Math.cos(base);
    st.dirY = Math.sin(base);
    if (t.ownerAtPoint(b.x, b.y) !== b.side) {
      // Stranded on a tile that flipped under it: steer straight back to its own colour.
      const home = t.findNearestOwn(b.side, b.x, b.y);
      if (home.found) {
        st.targetX = home.x;
        st.targetY = home.y;
        return;
      }
    }
    const target = t.findBorderTarget(b.side, b.x, b.y, base);
    st.targetX = target.x;
    st.targetY = target.y;
  }

  private updateBody(b: FighterBody, dt: number): void {
    if (!b.alive) return;
    b.prevX = b.x;
    b.prevY = b.y;
    if (b.flashFrames > 0) b.flashFrames--;
    if (b.squashFrames > 0) b.squashFrames--;
    if (b.tierPulse > 0) b.tierPulse = Math.max(0, b.tierPulse - dt);
    if (b.borderCooldown > 0) b.borderCooldown = Math.max(0, b.borderCooldown - dt);
    if (b.aimTimer > 0) b.aimTimer = Math.max(0, b.aimTimer - dt);
    if (b.actionDur > 0) {
      b.actionT += dt;
      if (b.actionT >= b.actionDur) {
        b.actionDur = 0;
        b.actionKind = '';
      }
    }
    if (b.stunTimer > 0) b.stunTimer = Math.max(0, b.stunTimer - dt);

    const kit = b.kit;
    if (kit.fireTimer > 0) kit.fireTimer -= dt;
    if (b.role === 'primary' && kit.wildIs) {
      kit.wildTimer -= dt;
      if (kit.wildTimer <= 0) this.rollWildcard(b);
    }

    const t = this.territory;
    const own = t.ownerAtPoint(b.x, b.y) === b.side;
    const arch = this.effectiveArchetype(b);

    // Boomerang throws happen continuously (outbound loops into enemy land).
    if (b.role === 'primary' && arch === 'boomerang') this.maybeThrowGlaive(b);

    // Retarget + smooth steering toward a frontline point.
    const st = b.steering;
    st.timer -= dt;
    if (st.timer <= 0) this.pickTarget(b);
    const desired = Math.atan2(st.targetY - b.y, st.targetX - b.x);
    const turn = (b.isMini ? 9.5 : 7.5) * dt;
    b.heading = wrapAngle(b.heading + clamp(wrapAngle(desired - b.heading), -turn, turn));

    const spd = clamp(b.baseSpeed * b.speedMult, MIN_SPEED, MAX_SPEED);
    const vx = Math.cos(b.heading) * spd;
    const vy = Math.sin(b.heading) * spd;

    const B = this.bounds;
    const m = Math.min(b.radius * 0.45, 16);
    let nx = b.x + vx * dt;
    let ny = b.y + vy * dt;
    let h = b.heading;
    let wallHit = false;
    if (nx < B.x + m) {
      nx = B.x + m;
      h = Math.PI - h;
      wallHit = true;
    } else if (nx > B.x + B.w - m) {
      nx = B.x + B.w - m;
      h = Math.PI - h;
      wallHit = true;
    }
    if (ny < B.y + m) {
      ny = B.y + m;
      h = -h;
      wallHit = true;
    } else if (ny > B.y + B.h - m) {
      ny = B.y + B.h - m;
      h = -h;
      wallHit = true;
    }
    if (wallHit) {
      h = wrapAngle(h);
      b.heading = h;
    }

    const ownerAt = (px: number, py: number): number => t.ownerAtPoint(px, py);
    let border = false;
    let bc = -1;
    let br = -1;
    if (!own) {
      // A tile flipped under a clone: let it drift home, no border attack until inside its colour.
      b.x = clamp(nx, B.x + m, B.x + B.w - m);
      b.y = clamp(ny, B.y + m, B.y + B.h - m);
    } else if (ownerAt(nx, ny) === b.side) {
      b.x = nx;
      b.y = ny;
    } else {
      const xOk = ownerAt(nx, b.y) === b.side;
      const yOk = ownerAt(b.x, ny) === b.side;
      if (xOk) {
        // Enemy tile to the side: elastic bounce on X, keep sliding along Y.
        b.heading = wrapAngle(Math.atan2(vy, -vx));
        b.y = clamp(ny, B.y + m, B.y + B.h - m);
        border = true;
        bc = t.colAt(nx);
        br = t.rowAt(b.y);
      } else if (yOk) {
        b.heading = wrapAngle(Math.atan2(-vy, vx));
        b.x = clamp(nx, B.x + m, B.x + B.w - m);
        border = true;
        bc = t.colAt(b.x);
        br = t.rowAt(ny);
      } else {
        // Diagonal corner into enemy tiles: full reflection.
        b.heading = wrapAngle(h + Math.PI);
        border = true;
        if (Math.abs(vx) >= Math.abs(vy)) {
          bc = t.colAt(nx);
          br = t.rowAt(b.y);
        } else {
          bc = t.colAt(b.x);
          br = t.rowAt(ny);
        }
      }
    }

    if (border && bc >= 0 && br >= 0) {
      const ix = t.tileCenterX(bc);
      const iy = t.tileCenterY(br);
      const ang = Math.atan2(iy - b.y, ix - b.x);
      this.onBorderHit(b, bc, br, ang);
    }
    if (wallHit) this.onWallBounce(b);

    // Visual facing: weapon aims at the impact briefly, then follows the heading.
    b.angle = b.heading;
    if (b.aimTimer <= 0) b.weaponAngle = damp(b.weaponAngle, b.heading, 18, dt);
    // Snap angle wrap for damping across the +-PI seam.
    if (Math.abs(b.weaponAngle - b.heading) > Math.PI) b.weaponAngle = b.heading;

    b.vx = Math.cos(b.heading) * spd;
    b.vy = Math.sin(b.heading) * spd;
    this.maxSpeedSeen = Math.max(this.maxSpeedSeen, spd);
    this.minSpeedSeen = Math.min(this.minSpeedSeen, spd);
    void arch;
  }

  private onWallBounce(b: FighterBody): void {
    if (b.role !== 'primary') return;
    const arch = this.effectiveArchetype(b);
    if (arch === 'bow') {
      b.kit.bounces++;
      this.fireVolley(b);
    }
    this.emit({ type: 'wall_bounce', side: b.side, uid: b.uid, x: b.x, y: b.y });
  }

  private onBorderHit(b: FighterBody, bc: number, br: number, ang: number): void {
    const t = this.territory;
    if (b.borderCooldown > 0) return;
    const ix = t.tileCenterX(bc);
    const iy = t.tileCenterY(br);
    if (b.role === 'clone') {
      const primary = this.primaryOf(b.side);
      if (!primary) return;
      b.borderCooldown = 0.34;
      b.weaponAngle = ang;
      b.aimTimer = 0.26;
      b.actionKind = 'stab';
      b.actionT = 0;
      b.actionDur = 0.22;
      const n = primary.kit.hitCount > 12 ? 2 : 1;
      t.claimNearestEnemy(ix, iy, 1, n, b.side);
      this.addFx({ kind: 'spark', x: ix, y: iy, angle: ang, life: 0.26, size: 0.9, color: b.color, accent: '#ffffff', side: b.side });
      primary.kit.hitCount++;
      this.noteHit(b.side, primary);
      this.emit({ type: 'hit', side: b.side, uid: b.uid, x: ix, y: iy, kind: 'melee' });
      if (primary.kit.hitCount % 5 === 0 && this.effectiveArchetype(primary) === 'clone') {
        this.splitColony(primary);
      }
      return;
    }
    b.borderCooldown = 0.16;
    b.weaponAngle = ang;
    b.aimTimer = 0.3;
    this.dispatchAttack(b, ix, iy, ang, bc, br);
  }

  /* --------------------------- Attack dispatch --------------------- */

  private dispatchAttack(b: FighterBody, ix: number, iy: number, ang: number, _bc: number, _br: number): void {
    const t = this.territory;
    const kit = b.kit;
    const side = b.side;
    const arch = this.effectiveArchetype(b);
    const dx = Math.cos(ang);
    const dy = Math.sin(ang);
    const tw = t.tileW;
    const th = t.tileH;

    kit.hitCount++;
    this.noteHit(side, b);

    switch (arch) {
      case 'hammer': {
        const rawTier = Math.floor(kit.hitCount / 3);
        const tier = rawTier;
        const power = Math.pow(2, rawTier);
        // Uncapped: 0 -> 1x1, 1 -> 3x3, 2 -> 5x5, 3 -> 7x7, 4 -> 9x9 ... until the board is wiped.
        const half = rawTier;
        b.tierPulse = 0.5;
        b.actionKind = 'slam';
        b.actionT = 0;
        b.actionDur = 0.34;
        this.addFx({
          kind: 'slam',
          x: ix,
          y: iy,
          angle: ang,
          side,
          life: 0.55,
          delay: 0.12,
          size: 1 + tier * 0.28,
          value: power,
          tier,
          color: b.color,
          accent: b.accent,
        });
        this.emit({ type: 'hit', side, uid: b.uid, x: ix, y: iy, kind: 'slam', heavy: true });
        this.hitstopFrames = Math.max(this.hitstopFrames, HITSTOP_35MS_FRAMES);
        this.schedule(0.12, () => {
          if (this.finished) return;
          // The shockwave ring at the impact flips the nearest (2*half+1)^2 enemy tiles,
          // so its yield never drops as the target pocket shrinks.
          t.claimNearestEnemy(ix, iy, 1, (2 * half + 1) * (2 * half + 1), side);
          this.addFx({ kind: 'crack', x: ix, y: iy, angle: ang, life: 0.5, size: 1 + half * 0.7, value: power, side, color: b.color, accent: '#ffb020' });
          this.addFx({
            kind: 'ring',
            x: ix,
            y: iy,
            side,
            life: 0.38,
            size: 1 + half * 0.85,
            value: power,
            color: '#ff9500',
            accent: '#fff6cf',
          });
        });
        if (tier >= 3) {
          // Twin ghost-hammer double strike: BAM-BAM on a perpendicular crater.
          const px = ix - dy * tw * 2.2;
          const py = iy + dx * th * 2.2;
          this.schedule(0.27, () => {
            if (this.finished) return;
            t.claimNearestEnemy(px, py, 1, (2 * half + 1) * (2 * half + 1), side);
            this.addFx({
              kind: 'slam',
              x: px,
              y: py,
              angle: ang,
              side,
              life: 0.42,
              delay: 0.07,
              size: 1.1,
              value: power,
              tier,
              color: '#ffd27a',
              accent: '#ffffff',
            });
            this.addFx({ kind: 'ring', x: px, y: py, side, life: 0.32, size: 2.2, value: power, color: '#ffb020', accent: '#ffffff' });
            this.hitstopFrames = Math.max(this.hitstopFrames, 1);
          });
        }
        break;
      }

      case 'vampire': {
        b.actionKind = 'slash';
        b.actionT = 0;
        b.actionDur = 0.26;
        this.addFx({ kind: 'scythe', x: ix, y: iy, angle: ang, side, life: 0.36, size: 1, color: b.color, accent: '#ff6b6b' });
        t.claimNearestEnemy(ix, iy, 1, 4, side);
        if (kit.hitCount % 3 === 0) this.spawnBat(b);
        this.emit({ type: 'hit', side, uid: b.uid, x: ix, y: iy, kind: 'scythe' });
        break;
      }

      case 'sword': {
        const depth = swordDepth(kit.hitCount);
        kit.cleaveDepth = depth;
        kit.bladeGrow = 1 + depth * 0.075;
        b.actionKind = 'lunge';
        b.actionT = 0;
        b.actionDur = 0.24;
        this.addFx({
          kind: 'cleave',
          x: ix,
          y: iy,
          angle: ang,
          side,
          life: 0.34,
          size: depth,
          value: depth,
          color: b.color,
          accent: '#fff1f1',
        });
        if (depth <= 12) {
          for (let k = 1; k <= depth; k++) {
            t.claimNearestEnemy(ix + dx * tw * k, iy + dy * th * k, 1, 2, side);
          }
        } else {
          t.claimNearestEnemy(ix, iy, 1, depth * 2, side);
        }
        this.emit({ type: 'hit', side, uid: b.uid, x: ix, y: iy, kind: 'melee', heavy: depth >= 6 });
        break;
      }

      case 'laser': {
        // Piercing beam every 2nd border hit; every 3 hits adds +1 beam.
        if (kit.hitCount % 2 !== 0) {
          this.emit({ type: 'hit', side, uid: b.uid, x: ix, y: iy, kind: 'melee' });
          break;
        }
        const beams = 1 + Math.floor(kit.hitCount / 3);
        kit.laserShots++;
        const centroid = t.findEnemyCentroid(side);
        const baseAng = centroid.count > 0 ? Math.atan2(centroid.y - b.y, centroid.x - b.x) : ang;
        b.weaponAngle = baseAng;
        b.aimTimer = 0.4;
        b.actionKind = 'recoil';
        b.actionT = 0;
        b.actionDur = 0.24;
        const ox = b.x + Math.cos(baseAng) * (b.radius + 10);
        const oy = b.y + Math.sin(baseAng) * (b.radius + 10);
        this.addFx({ kind: 'beamCharge', x: ox, y: oy, angle: baseAng, side, life: 0.2, size: 1, color: '#f0abfc', accent: '#ffffff' });
        this.emit({ type: 'shoot', side, uid: b.uid, x: ox, y: oy, kind: 'laser', heavy: beams >= 4 });
        this.schedule(0.09, () => {
          if (this.finished) return;
          this.fireBeamVolley(b, ox, oy, baseAng, beams);
        });
        break;
      }

      case 'clone': {
        t.claimNearestEnemy(ix, iy, 1, Math.max(1, b.megaStacks + 1), side);
        b.actionKind = 'pulse';
        b.actionT = 0;
        b.actionDur = 0.2;
        this.addFx({ kind: 'ring', x: ix, y: iy, side, life: 0.28, size: 0.9, color: b.color, accent: '#ffffff' });
        this.emit({ type: 'hit', side, uid: b.uid, x: ix, y: iy, kind: 'melee' });
        if (kit.hitCount % 5 === 0) this.splitColony(b);
        break;
      }

      case 'shield': {
        const wave = kit.hitCount % 4 === 0;
        const perpX = -dy;
        const perpY = dx;
        // Uncapped phalanx width: every 4th hit widens the wall by a tile on each side.
        const span = wave ? 4 + Math.floor(kit.hitCount / 4) : 1;
        b.actionKind = 'bash';
        b.actionT = 0;
        b.actionDur = wave ? 0.32 : 0.22;
        if (span > 12) {
          t.claimNearestEnemy(ix, iy, 1, (2 * span + 1) * (wave ? 2 : 1), side, { armor: 2 });
        } else {
          for (let off = -span; off <= span; off++) {
            const ox = ix + perpX * tw * off;
            const oy = iy + perpY * th * off;
            t.claimNearestEnemy(ox, oy, 1, wave ? 2 : 1, side, { armor: 2 });
          }
        }
        if (wave) {
          this.addFx({
            kind: 'shieldWave',
            x: ix,
            y: iy,
            angle: ang,
            side,
            life: 0.46,
            size: 1,
            value: 9,
            color: '#67e8f9',
            accent: '#ffffff',
          });
          this.emit({ type: 'shockwave', side, uid: b.uid, x: ix, y: iy, kind: 'shield', heavy: true });
        } else {
          this.addFx({ kind: 'gong', x: ix, y: iy, angle: ang, side, life: 0.3, size: 1, color: '#67e8f9', accent: '#ffffff' });
        }
        this.emit({ type: 'hit', side, uid: b.uid, x: ix, y: iy, kind: 'melee' });
        break;
      }

      case 'poison': {
        const level = Math.floor(kit.hitCount / 3);
        kit.poisonLevel = level;
        const radTiles = 2.1 + level * 0.35;
        this.infectArea(ix, iy, radTiles, side);
        t.claimNearestEnemy(ix, iy, 1, 2 + level, side, { ignoreArmor: true });
        t.addToxicPool(side, ix, iy, tw * 1.45, 10);
        b.actionKind = 'bite';
        b.actionT = 0;
        b.actionDur = 0.24;
        this.addFx({ kind: 'venom', x: ix, y: iy, angle: ang, side, life: 0.44, size: radTiles, value: level, color: '#84cc16', accent: '#ecfccb' });
        this.emit({ type: 'hit', side, uid: b.uid, x: ix, y: iy, kind: 'venom' });
        break;
      }

      case 'bow': {
        kit.bounces++;
        b.actionKind = 'draw';
        b.actionT = 0;
        b.actionDur = 0.24;
        this.fireVolley(b);
        break;
      }

      case 'boomerang': {
        if (kit.fireTimer <= 0) this.throwGlaive(b, ix, iy);
        this.emit({ type: 'hit', side, uid: b.uid, x: ix, y: iy, kind: 'melee' });
        break;
      }

      case 'dagger': {
        const flurry = daggerFlurry(kit.hitCount);
        kit.flurry = flurry;
        b.speedMult = Math.min(1.6, 1 + kit.hitCount * 0.045);
        b.actionKind = 'flurry';
        b.actionT = 0;
        b.actionDur = 0.2;
        const perpX = -dy;
        const perpY = dx;
        if (flurry <= 12) {
          for (let k = 0; k < flurry; k++) {
            const off = (k - (flurry - 1) / 2) * 0.9;
            const depth = 0.6 + (k % 2) * 1.3;
            const px = ix + perpX * off * tw + dx * depth * tw;
            const py = iy + perpY * off * th + dy * depth * th;
            t.claimNearestEnemy(px, py, 1, 1, side);
          }
        } else {
          t.claimNearestEnemy(ix, iy, 1, flurry, side);
        }
        this.addFx({
          kind: 'flurry',
          x: ix,
          y: iy,
          angle: ang,
          side,
          life: 0.22,
          size: 1,
          value: flurry,
          color: '#22d3ee',
          accent: '#ffffff',
        });
        this.emit({ type: 'hit', side, uid: b.uid, x: ix, y: iy, kind: 'melee' });
        break;
      }

      case 'magnet': {
        const tier = Math.floor(kit.hitCount / 3);
        const rip = 1 + tier * 2;
        const fieldR = (2.4 + kit.hitCount * 0.18) * tw;
        kit.magnetRadius = fieldR;
        kit.magnetTimer = 0.5;
        // Rip the nearest enemy tiles inward, crackling lightning to each.
        this.ripNearest(ix, iy, fieldR, rip, side);
        this.addFx({
          kind: 'ring',
          x: ix,
          y: iy,
          side,
          life: 0.42,
          size: 1 + fieldR / tw / 2,
          value: rip,
          color: '#38bdf8',
          accent: '#f87171',
        });
        this.addFx({ kind: 'lightning', x: b.x, y: b.y, tx: ix, ty: iy, side, life: 0.24, size: 1, value: 1, color: '#38bdf8', accent: '#fca5a5' });
        b.actionKind = 'pulse';
        b.actionT = 0;
        b.actionDur = 0.26;
        this.emit({ type: 'hit', side, uid: b.uid, x: ix, y: iy, kind: 'shock' });
        break;
      }

      default: {
        // Wildcard before its first roll: small baseline strike.
        t.claimNearestEnemy(ix, iy, 1, 2, side);
        this.addFx({ kind: 'spark', x: ix, y: iy, angle: ang, side, life: 0.26, size: 1, color: b.color, accent: b.accent });
        this.emit({ type: 'hit', side, uid: b.uid, x: ix, y: iy, kind: 'melee' });
        break;
      }
    }
  }

  /* --------------------------- Power helpers ----------------------- */

  private infectArea(wx: number, wy: number, radTiles: number, side: number): void {
    const t = this.territory;
    const cc = t.colAt(wx);
    const cr = t.rowAt(wy);
    const rad = Math.ceil(radTiles);
    const r2 = radTiles * radTiles;
    for (let r = Math.max(0, cr - rad); r <= Math.min(t.rows - 1, cr + rad); r++) {
      for (let c = Math.max(0, cc - rad); c <= Math.min(t.cols - 1, cc + rad); c++) {
        const d2 = (c - cc) * (c - cc) + (r - cr) * (r - cr);
        if (d2 > r2) continue;
        t.infect(r * t.cols + c, side);
      }
    }
  }

  private ripNearest(wx: number, wy: number, fieldR: number, count: number, side: number): void {
    const t = this.territory;
    const cc = t.colAt(wx);
    const cr = t.rowAt(wy);
    const rad = Math.ceil(fieldR / t.tileW) + 1;
    const cand: Array<{ idx: number; d: number }> = [];
    for (let r = Math.max(0, cr - rad); r <= Math.min(t.rows - 1, cr + rad); r++) {
      for (let c = Math.max(0, cc - rad); c <= Math.min(t.cols - 1, cc + rad); c++) {
        const idx = r * t.cols + c;
        if (t.owners[idx] === side || t.owners[idx] >= t.sideCount) continue;
        const dx = t.tileCenterX(c) - wx;
        const dy = t.tileCenterY(r) - wy;
        const d = Math.hypot(dx, dy);
        if (d > fieldR) continue;
        cand.push({ idx, d });
      }
    }
    cand.sort((a, b) => a.d - b.d);
    let ripped = 0;
    for (let i = 0; i < cand.length && ripped < count; i++) {
      const idx = cand[i].idx;
      const col = idx % t.cols;
      const row = (idx / t.cols) | 0;
      if (t.tryClaim(idx, side) === 'flip') {
        ripped++;
        this.addFx({ kind: 'spark', x: t.tileCenterX(col), y: t.tileCenterY(row), side, life: 0.22, size: 0.8, color: '#38bdf8', accent: '#fca5a5' });
      }
    }
    if (ripped > 0) this.addFx({ kind: 'lightning', x: wx, y: wy, tx: wx, ty: wy, side, life: 0.2, size: ripped, value: ripped, color: '#38bdf8', accent: '#fca5a5' });
  }

  private rollWildcard(b: FighterBody): void {
    const kit = b.kit;
    const forms = WILD_FORMS.filter((f) => f !== kit.wildForm);
    const next = this.rng.pick(forms);
    kit.wildForm = next;
    kit.archetype = next;
    kit.behavior = behaviorForArch(next);
    kit.wildTimer = DOUBLE_INTERVAL_SECONDS;
    kit.wildSwaps++;
    kit.hitCount = 0;
    kit.bounces = 0;
    kit.boomCatches = 0;
    kit.boomGlaives = 0;
    kit.flurry = 2;
    kit.cleaveDepth = 2;
    kit.bladeGrow = 1;
    kit.magnetRadius = 0;
    b.emblem = next;
    const def = getFighter(next);
    if (def) {
      b.color = def.color;
      b.accent = def.accent;
      kit.weapon = def.weapon;
      kit.tuning = def.tuning;
    }
    b.flashFrames = 6;
    b.tierPulse = 0.5;
    b.weaponAngle = b.heading;
    this.addFx({ kind: 'morph', x: b.x, y: b.y, side: b.side, life: 0.6, size: 1.4, color: b.color, accent: '#ffffff' });
    this.addFx({ kind: 'ring', x: b.x, y: b.y, side: b.side, life: 0.45, size: 1.8, color: '#ffffff', accent: b.accent });
    this.emit({ type: 'weapon_swap', side: b.side, uid: b.uid, x: b.x, y: b.y, value: next, label: MODE_LABEL[next] });
  }

  private splitColony(primary: FighterBody): void {
    const side = primary.side;
    const t = this.territory;
    const living = this.bodies.filter((b) => b.alive && b.side === side && b.role === 'clone');
    const total = living.length + 1;
    const want = total * 2;
    const add = want - total;
    if (add <= 0) return;
    primary.kit.cloneCount = want;
    const ac = primary.accent;
    // Above the merge limit, excess clones stack into existing Mega clones (combined power stays uncapped).
    if (living.length >= CLONE_MERGE_LIMIT) {
      const sorted = living.slice().sort((a, b) => a.megaStacks - b.megaStacks);
      for (let i = 0; i < add; i++) {
        const host = sorted[i % sorted.length];
        host.megaStacks++;
        host.sizeMult = Math.min(2.4, host.sizeMult * 1.03 + 0.01);
        host.tierPulse = 0.5;
      }
      this.addFx({ kind: 'ring', x: primary.x, y: primary.y, side, life: 0.4, size: 2.2, color: ac, accent: '#ffffff' });
      this.emit({ type: 'clone_spawn', side, uid: primary.uid, x: primary.x, y: primary.y, damage: want });
      return;
    }
    for (let i = 0; i < add; i++) {
      if (this.bodies.filter((b) => b.alive && b.side === side && b.role === 'clone').length >= CLONE_MERGE_LIMIT) {
        const host = this.bodies.find((b) => b.alive && b.side === side && b.role === 'clone');
        if (host) {
          host.megaStacks++;
          host.sizeMult = Math.min(2.4, host.sizeMult * 1.03 + 0.01);
          host.tierPulse = 0.5;
        }
        this.clonesSpawned++;
        continue;
      }
      // Find an own tile near the primary to pop out of.
      let sx = primary.x + this.rng.range(-40, 40);
      let sy = primary.y + this.rng.range(-40, 40);
      for (let tries = 0; tries < 8; tries++) {
        const tx = primary.x + this.rng.range(-110, 110);
        const ty = primary.y + this.rng.range(-110, 110);
        if (t.ownerAtPoint(tx, ty) === side) {
          sx = tx;
          sy = ty;
          break;
        }
      }
      if (t.ownerAtPoint(sx, sy) !== side) {
        sx = primary.x;
        sy = primary.y;
      }
      const clone = this.spawnBody(side, primary.defId, 'clone', sx, sy);
      clone.color = ac;
      clone.accent = '#ffffff';
      clone.heading = this.rng.range(0, Math.PI * 2);
      clone.speedMult = 1;
      this.addFx({ kind: 'split', x: sx, y: sy, side, life: 0.36, size: 0.8, color: ac, accent: '#ffffff' });
      this.bodies.push(clone);
      this.clonesSpawned++;
    }
    this.addFx({ kind: 'ring', x: primary.x, y: primary.y, side, life: 0.4, size: 2.2, color: ac, accent: '#ffffff' });
    this.emit({ type: 'clone_spawn', side, uid: primary.uid, x: primary.x, y: primary.y, damage: want });
  }

  /* ------------------------------ Bats ----------------------------- */

  private pickEnemyTileNear(px: number, py: number, side: number, minTiles: number, maxTiles: number): { x: number; y: number; idx: number } | null {
    const t = this.territory;
    const cc = t.colAt(px);
    const cr = t.rowAt(py);
    const rad = Math.ceil(maxTiles);
    const cand: number[] = [];
    for (let r = Math.max(0, cr - rad); r <= Math.min(t.rows - 1, cr + rad); r++) {
      for (let c = Math.max(0, cc - rad); c <= Math.min(t.cols - 1, cc + rad); c++) {
        const idx = r * t.cols + c;
        if (t.owners[idx] === side || t.owners[idx] >= t.sideCount) continue;
        const d = Math.hypot(c - cc, r - cr);
        if (d < minTiles || d > maxTiles) continue;
        cand.push(idx);
      }
    }
    if (cand.length === 0) {
      // Fall back: any enemy tile in the arena.
      for (let r = 0; r < t.rows; r++) {
        for (let c = 0; c < t.cols; c++) {
          const idx = r * t.cols + c;
          if (t.owners[idx] !== side && t.owners[idx] < t.sideCount) cand.push(idx);
        }
      }
    }
    if (cand.length === 0) return null;
    const idx = cand[Math.floor(this.rng.next() * cand.length)];
    const col = idx % t.cols;
    const row = (idx / t.cols) | 0;
    return { x: t.tileCenterX(col), y: t.tileCenterY(row), idx };
  }

  /* ---------------------- Summon pool & merging -------------------- */

  private spawnSummon(init: Omit<Summon, 'uid'>): Summon {
    const pooled = this.summonPool.pop();
    if (pooled) {
      Object.assign(pooled, init);
      pooled.uid = this.nextSummonUid++;
      this.summons.push(pooled);
      return pooled;
    }
    const fresh: Summon = { ...init, uid: this.nextSummonUid++ };
    this.summons.push(fresh);
    return fresh;
  }

  private activeSummonsCount(): number {
    let n = 0;
    for (const s of this.summons) if (s.kind !== 'orb') n++;
    return n;
  }

  /** Merge one more unit into the smallest active Mega candidate of the same kind/side. */
  private mergeIntoMega(side: number, kind: SummonKind): Summon | null {
    let host: Summon | null = null;
    for (const s of this.summons) {
      if (s.kind !== kind || s.side !== side) continue;
      if (!host || s.mega < host.mega) host = s;
    }
    if (!host) return null;
    host.mega += 1;
    host.life = Math.max(host.life, 3);
    return host;
  }

  private spawnBat(owner: FighterBody): void {
    const side = owner.side;
    owner.kit.batCount++;
    const target = this.pickEnemyTileNear(owner.x, owner.y, side, 2.5, 7.5);
    if (!target) return;
    const dx = target.x - owner.x;
    const dy = target.y - owner.y;
    const len = Math.hypot(dx, dy) || 1;
    if (this.activeSummonsCount() >= SQUADRON_MERGE_LIMIT) {
      const mega = this.mergeIntoMega(side, 'bat');
      if (mega) {
        this.addFx({ kind: 'spark', x: mega.x, y: mega.y, side, life: 0.22, size: 0.8, color: '#ef4444', accent: '#ffffff' });
        this.emit({ type: 'shoot', side, uid: owner.uid, x: owner.x, y: owner.y, kind: 'bat' });
        return;
      }
    }
    const curve = this.rng.sign() * this.rng.range(0.18, 0.42) * len;
    this.spawnSummon({
      kind: 'bat',
      side,
      ownerUid: owner.uid,
      x: owner.x,
      y: owner.y,
      sx: owner.x,
      sy: owner.y,
      cpx: (owner.x + target.x) / 2 + (-dy / len) * curve,
      cpy: (owner.y + target.y) / 2 + (dx / len) * curve,
      tx: target.x,
      ty: target.y,
      vx: dx / len,
      vy: dy / len,
      speed: 520,
      t: 0,
      dur: this.rng.range(0.44, 0.62),
      life: 4.5,
      state: 'out',
      angle: Math.atan2(dy, dx),
      spin: 0,
      targetIdx: target.idx,
      tileTimer: 0,
      flips: 0,
      lastIdx: -1,
      hijacked: false,
      mega: 1,
      color: '#b91c1c',
      accent: '#ff6b6b',
    });
    this.addFx({ kind: 'spark', x: owner.x, y: owner.y, angle: Math.atan2(dy, dx), side, life: 0.22, size: 0.8, color: '#ef4444', accent: '#ffffff' });
    this.emit({ type: 'shoot', side, uid: owner.uid, x: owner.x, y: owner.y, kind: 'bat' });
  }

  /* ------------------------------ Bow ------------------------------ */

  private fireVolley(b: FighterBody): void {
    const t = this.territory;
    const kit = b.kit;
    const side = b.side;
    const arrows = arrowCount(kit.bounces);
    const centroid = t.findEnemyCentroid(side);
    const baseAng = centroid.count > 0 ? Math.atan2(centroid.y - b.y, centroid.x - b.x) : b.heading;
    b.weaponAngle = baseAng;
    b.aimTimer = 0.35;
    const ox = b.x + Math.cos(baseAng) * (b.radius + 8);
    const oy = b.y + Math.sin(baseAng) * (b.radius + 8);
    for (let k = 0; k < arrows; k++) {
      const ang = baseAng + (k - (arrows - 1) / 2) * 0.1;
      const sp = 920;
      if (this.activeSummonsCount() >= SQUADRON_MERGE_LIMIT) {
        const mega = this.mergeIntoMega(side, 'arrow');
        if (mega) continue;
      }
      this.spawnSummon({
        kind: 'arrow',
        side,
        ownerUid: b.uid,
        x: ox,
        y: oy,
        sx: ox,
        sy: oy,
        cpx: ox,
        cpy: oy,
        tx: ox + Math.cos(ang) * 1400,
        ty: oy + Math.sin(ang) * 1400,
        vx: Math.cos(ang) * sp,
        vy: Math.sin(ang) * sp,
        speed: sp,
        t: 0,
        dur: 2.2,
        life: 2.2,
        state: 'out',
        angle: ang,
        spin: 0,
        targetIdx: -1,
        tileTimer: 0,
        flips: 0,
        lastIdx: -1,
        hijacked: false,
        mega: 1,
        color: '#f59e0b',
        accent: '#fef3c7',
      });
    }
    this.addFx({ kind: 'arrowFire', x: ox, y: oy, angle: baseAng, side, life: 0.24, size: arrows, color: '#f59e0b', accent: '#ffffff' });
    this.emit({ type: 'shoot', side, uid: b.uid, x: ox, y: oy, kind: 'arrow', damage: arrows });
  }

  /* --------------------------- Boomerang --------------------------- */

  private maybeThrowGlaive(b: FighterBody): void {
    if (b.kit.fireTimer > 0) return;
    if (this.activeSummonsCount() >= SQUADRON_MERGE_LIMIT) {
      const mega = this.mergeIntoMega(b.side, 'glaive');
      if (mega) return;
    }
    // Throw toward enemy territory near the body.
    const target = this.pickEnemyTileNear(b.x, b.y, b.side, 4, 10);
    if (!target) return;
    this.throwGlaive(b, target.x, target.y);
  }

  private throwGlaive(b: FighterBody, tx: number, ty: number): void {
    const side = b.side;
    const dx = tx - b.x;
    const dy = ty - b.y;
    const len = Math.hypot(dx, dy) || 1;
    const clampedLen = Math.min(len, 8.5 * this.territory.tileW);
    const ex = clamp(b.x + (dx / len) * clampedLen, ARENA.x + 28, ARENA.x + ARENA.w - 28);
    const ey = clamp(b.y + (dy / len) * clampedLen, ARENA.y + 28, ARENA.y + ARENA.h - 28);
    const curve = this.rng.sign() * this.rng.range(0.3, 0.55) * clampedLen;
    b.kit.fireTimer = 0.55;
    b.actionKind = 'fling';
    b.actionT = 0;
    b.actionDur = 0.24;
    b.kit.boomGlaives++;
    b.weaponAngle = Math.atan2(dy, dx);
    b.aimTimer = 0.3;
    this.spawnSummon({
      kind: 'glaive',
      side,
      ownerUid: b.uid,
      x: b.x,
      y: b.y,
      sx: b.x,
      sy: b.y,
      cpx: (b.x + ex) / 2 + (-dy / len) * curve,
      cpy: (b.y + ey) / 2 + (dx / len) * curve,
      tx: ex,
      ty: ey,
      vx: dx / len,
      vy: dy / len,
      speed: 520,
      t: 0,
      dur: 0.78,
      life: 999,
      state: 'out',
      angle: 0,
      spin: 0,
      targetIdx: -1,
      tileTimer: 0,
      flips: 0,
      lastIdx: -1,
      hijacked: false,
      mega: 1,
      color: '#fbbf24',
      accent: '#fff7d6',
    });
    this.emit({ type: 'shoot', side, uid: b.uid, x: b.x, y: b.y, kind: 'boomerang' });
  }

  /* ------------------------------ Laser ---------------------------- */

  private fireBeamVolley(b: FighterBody, ox: number, oy: number, baseAng: number, beams: number): void {
    const spread = 0.11;
    for (let k = 0; k < beams; k++) {
      const ang = baseAng + (k - (beams - 1) / 2) * spread;
      this.fireBeam(b, ox, oy, ang, beams >= 4 ? 1 : 0, 2 + beams);
    }
    this.addFx({ kind: 'ring', x: ox, y: oy, angle: baseAng, side: b.side, life: 0.28, size: 1.5, value: beams, color: '#f0abfc', accent: '#ffffff' });
  }

  private fireBeam(b: FighterBody, x: number, y: number, ang: number, ricochetsLeft: number, tiles: number): void {
    const side = b.side;
    const [dist, nx, ny] = this.rayToBound(x, y, ang);
    const ex = x + Math.cos(ang) * dist;
    const ey = y + Math.sin(ang) * dist;
    this.beamClaim(x, y, ex, ey, side, tiles);
    this.beams.push({
      uid: this.nextBeamUid++,
      side,
      ownerUid: b.uid,
      x,
      y,
      angle: ang,
      width: 13,
      range: dist,
      life: FLIP_TIME,
      maxLife: FLIP_TIME,
      color: '#e879f9',
      accent: '#ffffff',
    });
    this.addFx({ kind: 'muzzle', x, y, angle: ang, side, life: 0.2, size: 1, color: '#f0abfc', accent: '#ffffff' });
    if (ricochetsLeft > 0) {
      // Reflect off the far arena wall back through enemy land.
      const rx = nx !== 0 ? -Math.cos(ang) : Math.cos(ang);
      const ry = ny !== 0 ? -Math.sin(ang) : Math.sin(ang);
      const a2 = Math.atan2(ry, rx);
      const sx = ex - Math.cos(ang) * 2;
      const sy = ey - Math.sin(ang) * 2;
      const [dist2] = this.rayToBound(clamp(sx, ARENA.x + 1, ARENA.x + ARENA.w - 1), clamp(sy, ARENA.y + 1, ARENA.y + ARENA.h - 1), a2);
      const ex2 = sx + Math.cos(a2) * dist2;
      const ey2 = sy + Math.sin(a2) * dist2;
      this.schedule(0.05, () => {
        if (this.finished) return;
        this.beamClaim(sx, sy, ex2, ey2, side, tiles);
        this.beams.push({
          uid: this.nextBeamUid++,
          side,
          ownerUid: b.uid,
          x: sx,
          y: sy,
          angle: a2,
          width: 12,
          range: dist2,
          life: FLIP_TIME * 1.2,
          maxLife: FLIP_TIME * 1.2,
          color: '#e879f9',
          accent: '#ffffff',
        });
        this.addFx({ kind: 'ring', x: sx, y: sy, angle: a2, side, life: 0.24, size: 1.2, color: '#f0abfc', accent: '#ffffff' });
      });
    }
  }

  /** Distance to the arena wall along a ray, plus the wall axis that was hit. */
  private rayToBound(x: number, y: number, ang: number): [number, number, number] {
    const cx = Math.cos(ang);
    const cy = Math.sin(ang);
    let best = 4000;
    let nx = 0;
    let ny = 0;
    if (cx > 1e-6) {
      const d = (ARENA.x + ARENA.w - x) / cx;
      if (d > 0 && d < best) {
        best = d;
        nx = 1;
        ny = 0;
      }
    } else if (cx < -1e-6) {
      const d = (ARENA.x - x) / cx;
      if (d > 0 && d < best) {
        best = d;
        nx = 1;
        ny = 0;
      }
    }
    if (cy > 1e-6) {
      const d = (ARENA.y + ARENA.h - y) / cy;
      if (d > 0 && d < best) {
        best = d;
        nx = 0;
        ny = 1;
      }
    } else if (cy < -1e-6) {
      const d = (ARENA.y - y) / cy;
      if (d > 0 && d < best) {
        best = d;
        nx = 0;
        ny = 1;
      }
    }
    return [best, nx, ny];
  }

  /* ---------------------------- Contagion -------------------------- */

  private updateContagion(dt: number): void {
    void dt;
    const t = this.territory;
    for (const b of this.bodies) {
      if (!b.alive || b.role !== 'primary') continue;
      if (this.effectiveArchetype(b) !== 'poison') continue;
      const kit = b.kit;
      kit.poisonTimer -= DT;
      if (kit.poisonTimer > 0) continue;
      const level = kit.poisonLevel;
      kit.poisonTimer = Math.max(0.06, 1.2 - 0.18 * level);
      this.contagionTick(b, level, t);
    }
  }

  private contagionTick(b: FighterBody, level: number, t: TerritoryGrid): void {
    const side = b.side;
    const infectedIdx: number[] = [];
    for (let i = 0; i < t.total; i++) {
      if (t.infected[i] && t.owners[i] !== side && t.owners[i] < t.sideCount) infectedIdx.push(i);
    }
    if (infectedIdx.length === 0) return;
    // 1. Convert infected tiles (uncapped: the virus eats more cells as it levels).
    const flipCap = 3 + level * 3;
    let flipped = 0;
    for (let k = 0; k < infectedIdx.length && flipped < flipCap; k++) {
      const idx = infectedIdx[k];
      if (this.rng.chance(0.62)) {
        if (t.tryClaim(idx, side, { ignoreArmor: true }) === 'flip') flipped++;
      }
    }
    // 2. Spread outward in rings (uncapped radius, O(tiles) BFS so huge levels stay fast).
    const rings = 1 + Math.floor(level / 2);
    const frontier: number[] = [];
    const seen = new Set<number>();
    for (const idx of infectedIdx) {
      if (t.owners[idx] === side) continue;
      frontier.push(idx);
      seen.add(idx);
    }
    const newInfect: number[] = [];
    for (let step = 0; step < rings && frontier.length > 0; step++) {
      const next: number[] = [];
      for (const idx of frontier) {
        const col = idx % t.cols;
        const row = (idx / t.cols) | 0;
        for (let d = 0; d < 4; d++) {
          const c = col + (d === 0 ? 1 : d === 1 ? -1 : 0);
          const r = row + (d === 2 ? 1 : d === 3 ? -1 : 0);
          if (!t.inGrid(c, r)) continue;
          const nidx = r * t.cols + c;
          if (seen.has(nidx)) continue;
          if (t.owners[nidx] === side || t.owners[nidx] >= t.sideCount) continue;
          seen.add(nidx);
          next.push(nidx);
          if (!t.infected[nidx]) newInfect.push(nidx);
        }
      }
      frontier.length = 0;
      frontier.push(...next);
    }
    let spreadN = 0;
    for (const idx of newInfect) {
      if (t.infect(idx, side)) spreadN++;
    }
    this.addFx({ kind: 'venom', x: b.x, y: b.y, side, life: 0.3, size: 1.4 + level * 0.25, value: level, color: '#84cc16', accent: '#ecfccb' });
    if (flipped > 0 || spreadN > 0) {
      this.emit({ type: 'dot', side, uid: b.uid, x: b.x, y: b.y, damage: flipped + spreadN, kind: 'venom' });
    }
  }

  /* ----------------------------- Summons --------------------------- */

  private updateSummons(dt: number): void {
    const t = this.territory;

    // Magnet hijack auras: enemy summons inside a magnet's field switch sides.
    for (const m of this.bodies) {
      if (!m.alive || m.role !== 'primary') continue;
      if (this.effectiveArchetype(m) !== 'magnet') continue;
      const r = m.kit.magnetRadius;
      if (r <= 0) continue;
      for (const s of this.summons) {
        if (s.side === m.side || s.kind === 'orb') continue;
        const d = Math.hypot(s.x - m.x, s.y - m.y);
        if (d <= r * 1.15) this.hijackSummon(s, m);
      }
    }

    for (let i = this.summons.length - 1; i >= 0; i--) {
      const s = this.summons[i];
      const owner = this.bodies.find((b) => b.uid === s.ownerUid && b.alive) ?? null;
      switch (s.kind) {
        case 'bat':
          this.updateBat(s, owner, dt, t);
          break;
        case 'arrow':
          this.updateArrow(s, owner, dt, t);
          break;
        case 'glaive':
          this.updateGlaive(s, owner, dt, t);
          break;
        case 'orb':
          this.updateOrb(s, owner, dt);
          break;
      }
      if (s.life <= 0 && this.summons[i] === s) {
        // Instant recycle into the summon pool (swap-remove, O(1)).
        const last = this.summons.pop()!;
        if (last !== s) this.summons[i] = last;
        s.mega = 1;
        this.summonPool.push(s);
      }
    }
  }

  private hijackSummon(s: Summon, magnet: FighterBody): void {
    if (s.life < 0) return;
    const oldSide = s.side;
    s.side = magnet.side;
    s.ownerUid = magnet.uid;
    s.hijacked = true;
    magnet.kit.hijacks++;
    this.addFx({ kind: 'hijack', x: s.x, y: s.y, side: magnet.side, life: 0.3, size: 1, color: '#38bdf8', accent: '#fca5a5' });
    this.emit({ type: 'reflect', side: magnet.side, otherSide: oldSide, uid: magnet.uid, x: s.x, y: s.y, kind: s.kind });
    if (s.kind === 'arrow') {
      const c = this.territory.findEnemyCentroid(magnet.side);
      const ang = c.count > 0 ? Math.atan2(c.y - s.y, c.x - s.x) : Math.atan2(s.vy, s.vx);
      s.vx = Math.cos(ang) * s.speed;
      s.vy = Math.sin(ang) * s.speed;
      s.angle = ang;
    } else if (s.kind === 'bat') {
      const target = this.pickEnemyTileNear(s.x, s.y, magnet.side, 1, 6);
      if (target) {
        const dx = target.x - s.x;
        const dy = target.y - s.y;
        const len = Math.hypot(dx, dy) || 1;
        s.sx = s.x;
        s.sy = s.y;
        s.tx = target.x;
        s.ty = target.y;
        s.targetIdx = target.idx;
        s.cpx = (s.x + target.x) / 2 - (dy / len) * 60;
        s.cpy = (s.y + target.y) / 2 + (dx / len) * 60;
        s.t = 0;
        s.dur = 0.42;
        s.state = 'out';
      }
      s.color = '#38bdf8';
      s.accent = '#e0f2fe';
    } else if (s.kind === 'glaive') {
      const target = this.pickEnemyTileNear(magnet.x, magnet.y, magnet.side, 4, 10);
      if (target) {
        const dx = target.x - s.x;
        const dy = target.y - s.y;
        const len = Math.hypot(dx, dy) || 1;
        s.sx = s.x;
        s.sy = s.y;
        s.tx = target.x;
        s.ty = target.y;
        s.cpx = (s.x + target.x) / 2 - (dy / len) * 110;
        s.cpy = (s.y + target.y) / 2 + (dx / len) * 110;
        s.t = 0;
        s.dur = 0.62;
        s.state = 'out';
      }
      s.color = '#38bdf8';
      s.accent = '#e0f2fe';
    }
  }

  private updateBat(s: Summon, owner: FighterBody | null, dt: number, t: TerritoryGrid): void {
    s.t += dt;
    s.life -= dt;
    const u = clamp(s.t / s.dur, 0, 1);
    const e = 1 - (1 - u) * (1 - u);
    const px = (1 - e) * (1 - e) * s.sx + 2 * (1 - e) * e * s.cpx + e * e * s.tx;
    const py = (1 - e) * (1 - e) * s.sy + 2 * (1 - e) * e * s.cpy + e * e * s.ty;
    const pvx = px - s.x;
    const pvy = py - s.y;
    if (pvx !== 0 || pvy !== 0) s.angle = Math.atan2(pvy, pvx);
    s.x = px;
    s.y = py;
    s.spin += dt * 14;
    if (u < 1) return;
    // Bite: flip the target tile (armor absorbs it if present).
    const idx = s.targetIdx;
    const res = t.tryClaim(idx, s.side);
    const col = idx % t.cols;
    const row = (idx / t.cols) | 0;
    const bx = t.tileCenterX(col);
    const by = t.tileCenterY(row);
    // A Mega bat carries the combined power of its merged squadron.
    if (s.mega > 1) {
      const before = t.counts[s.side];
      t.claimNearestEnemy(bx, by, 2, s.mega - 1, s.side);
      const gained = t.counts[s.side] - before;
      if (gained > 0) this.hits[s.side] = (this.hits[s.side] ?? 0) + gained;
    }
    this.addFx({
      kind: 'batBite',
      x: bx,
      y: by,
      side: s.side,
      life: 0.36,
      size: 1,
      color: s.hijacked ? '#38bdf8' : '#7f1d1d',
      accent: s.accent,
    });
    this.addFx({ kind: 'spark', x: bx, y: by, side: s.side, life: 0.22, size: 0.8, color: s.color, accent: '#ffffff' });
    const biteOwner = owner ?? this.bodies.find((b) => b.uid === s.ownerUid) ?? null;
    if (res !== 'none' && biteOwner) {
      this.hits[s.side] = (this.hits[s.side] ?? 0) + 1;
      const arch = this.effectiveArchetype(biteOwner);
      if (arch === 'vampire') {
        biteOwner.kit.bitten++;
        if (biteOwner.kit.bitten % 6 === 0) {
          this.spawnBat(biteOwner);
          this.addFx({ kind: 'scythe', x: bx, y: by, angle: this.rng.range(0, 6.28), side: s.side, life: 0.26, size: 0.6, color: '#b91c1c', accent: '#ff6b6b' });
        }
      }
      // 3. Fire a blood orb flying back to the owner for the syphon look.
      if (biteOwner && this.summons.length < 48) {
        this.spawnSummon({
          kind: 'orb',
          side: s.side,
          ownerUid: biteOwner.uid,
          x: bx,
          y: by,
          sx: bx,
          sy: by,
          cpx: (bx + biteOwner.x) / 2,
          cpy: (by + biteOwner.y) / 2,
          tx: biteOwner.x,
          ty: biteOwner.y,
          vx: 0,
          vy: 0,
          speed: 0,
          t: 0,
          dur: this.rng.range(0.3, 0.42),
          life: 0.42,
          state: 'back',
          angle: 0,
          spin: 0,
          targetIdx: -1,
          tileTimer: 0,
          flips: 0,
          lastIdx: -1,
          hijacked: false,
          mega: 1,
          color: s.hijacked ? '#38bdf8' : '#ef4444',
          accent: '#fecaca',
        });
      }
    }
    // Loop: pick a fresh enemy tile and dive again until its lifetime runs out.
    const next = s.life > 0 ? this.pickEnemyTileNear(bx, by, s.side, 1.5, 7) : null;
    if (next) {
      const dx = next.x - bx;
      const dy = next.y - by;
      const len = Math.hypot(dx, dy) || 1;
      const curve = this.rng.sign() * this.rng.range(0.15, 0.4) * len;
      s.sx = bx;
      s.sy = by;
      s.tx = next.x;
      s.ty = next.y;
      s.cpx = (bx + next.x) / 2 + (-dy / len) * curve;
      s.cpy = (by + next.y) / 2 + (dx / len) * curve;
      s.targetIdx = next.idx;
      s.t = 0;
      s.dur = this.rng.range(0.4, 0.6);
      s.state = 'out';
    } else {
      s.life = 0;
    }
  }

  private updateOrb(s: Summon, owner: FighterBody | null, dt: number): void {
    s.t += dt;
    s.life -= dt;
    if (owner) {
      s.tx = owner.x;
      s.ty = owner.y;
    }
    const u = clamp(s.t / s.dur, 0, 1);
    s.x = s.sx + (s.tx - s.sx) * u;
    s.y = s.sy + (s.ty - s.sy) * u;
    if (u >= 1) s.life = 0;
  }

  private updateArrow(s: Summon, _owner: FighterBody | null, dt: number, t: TerritoryGrid): void {
    s.t += dt;
    s.life -= dt;
    s.x += s.vx * dt;
    s.y += s.vy * dt;
    s.angle = Math.atan2(s.vy, s.vx);
    if (s.x < ARENA.x - 6 || s.y < ARENA.y - 6 || s.x > ARENA.x + ARENA.w + 6 || s.y > ARENA.y + ARENA.h + 6) {
      s.life = 0;
      return;
    }
    const col = t.colAt(s.x);
    const row = t.rowAt(s.y);
    const idx = row * t.cols + col;
    if (idx === s.lastIdx) return;
    if (t.owners[idx] === s.side || t.owners[idx] >= t.sideCount) return;
    s.lastIdx = idx;
    const res = t.tryClaim(idx, s.side);
    if (res === 'none') return;
    s.flips++;
    this.hits[s.side] = (this.hits[s.side] ?? 0) + 1;
    this.addFx({ kind: 'spark', x: t.tileCenterX(col), y: t.tileCenterY(row), side: s.side, life: 0.2, size: 0.7, color: '#fbbf24', accent: '#ffffff' });
    if (s.mega > 1) {
      const before = t.counts[s.side];
      t.claimNearestEnemy(t.tileCenterX(col), t.tileCenterY(row), 1.2, s.mega - 1, s.side);
      const gained = t.counts[s.side] - before;
      if (gained > 0) this.hits[s.side] = (this.hits[s.side] ?? 0) + gained;
    }
  }

  /** A beam flips `tiles` enemy tiles spread along the part of the ray that crosses enemy land. */
  private beamClaim(x0: number, y0: number, x1: number, y1: number, side: number, tiles: number): void {
    const t = this.territory;
    const d = Math.hypot(x1 - x0, y1 - y0);
    const steps = Math.max(1, Math.ceil(d / (t.tileW * 0.5)));
    let startU = -1;
    for (let i = 0; i <= steps; i++) {
      const u = i / steps;
      if (t.ownerAtPoint(x0 + (x1 - x0) * u, y0 + (y1 - y0) * u) !== side) {
        startU = u;
        break;
      }
    }
    if (startU < 0) return;
    if (tiles <= 16) {
      for (let i = 0; i < tiles; i++) {
        const u = startU + (1 - startU) * ((i + 0.5) / tiles) * 0.92;
        t.claimNearestEnemy(x0 + (x1 - x0) * u, y0 + (y1 - y0) * u, 2.4, 1, side);
      }
    } else {
      // Uncapped beam power: sample 16 points along the ray, each claiming its share in one O(1) lookup.
      const pts = 16;
      const per = Math.ceil(tiles / pts);
      for (let i = 0; i < pts; i++) {
        const u = startU + (1 - startU) * ((i + 0.5) / pts) * 0.92;
        t.claimNearestEnemy(x0 + (x1 - x0) * u, y0 + (y1 - y0) * u, 2.4, per, side);
      }
    }
  }

  private updateGlaive(s: Summon, owner: FighterBody | null, dt: number, t: TerritoryGrid): void {
    s.t += dt;
    s.spin += dt * 22;
    const u = clamp(s.t / s.dur, 0, 1);
    const e = 1 - (1 - u) * (1 - u);
    const px = (1 - e) * (1 - e) * s.sx + 2 * (1 - e) * e * s.cpx + e * e * s.tx;
    const py = (1 - e) * (1 - e) * s.sy + 2 * (1 - e) * e * s.cpy + e * e * s.ty;
    s.angle = Math.atan2(py - s.y, px - s.x);
    s.x = px;
    s.y = py;
    s.tileTimer -= dt;
    if (s.tileTimer <= 0) {
      s.tileTimer = 0.055;
      const before = t.counts[s.side];
      t.claimNearestEnemy(s.x, s.y, 1.15, Math.max(1, s.mega), s.side);
      const gained = t.counts[s.side] - before;
      if (gained > 0) this.hits[s.side] = (this.hits[s.side] ?? 0) + gained;
    }
    if (u < 1) return;
    if (s.state === 'out') {
      // Turn around and return to the owner.
      const home = owner ?? this.primaryOf(s.side) ?? null;
      const hx = home ? home.x : ARENA.x + ARENA.w / 2;
      const hy = home ? home.y : ARENA.y + ARENA.h / 2;
      const dx = hx - s.x;
      const dy = hy - s.y;
      const len = Math.hypot(dx, dy) || 1;
      const curve = this.rng.sign() * Math.min(160, len * 0.45);
      s.sx = s.x;
      s.sy = s.y;
      s.tx = hx;
      s.ty = hy;
      s.cpx = (s.x + hx) / 2 - (dy / len) * curve;
      s.cpy = (s.y + hy) / 2 + (dx / len) * curve;
      s.t = 0;
      s.dur = 0.62;
      s.state = 'back';
      return;
    }
    // Caught: every 3 caught glaives adds +1 active glaive.
    if (s.hijacked) {
      const m = owner;
      if (m) {
        m.kit.boomCatches++;
        m.kit.hijacks++;
      }
    } else if (owner) {
      owner.kit.boomCatches++;
      owner.kit.boomGlaives = Math.max(0, owner.kit.boomGlaives - 1);
      this.addFx({
        kind: 'glaiveCatch',
        x: owner.x,
        y: owner.y,
        side: s.side,
        life: 0.28,
        size: 1,
        color: '#fbbf24',
        accent: '#ffffff',
      });
      this.emit({ type: 'ricochet', side: s.side, uid: owner.uid, x: owner.x, y: owner.y, kind: 'glaive' });
    }
    s.life = 0;
  }

  /* ------------------------- Beams / FX / Trails ------------------- */

  private updateBeams(dt: number): void {
    for (let i = this.beams.length - 1; i >= 0; i--) {
      const bm = this.beams[i];
      bm.life -= dt;
      if (bm.life <= 0) this.beams.splice(i, 1);
    }
  }

  private updateFx(dt: number): void {
    for (let i = this.fx.length - 1; i >= 0; i--) {
      const f = this.fx[i];
      f.t += dt;
      if (f.t >= f.life) {
        this.fx.splice(i, 1);
        this.fxPool.push(f);
      }
    }
  }

  /* ----------------------------- Summary --------------------------- */

  summary(): MatchSummary {
    const t = this.territory;
    const total = t.total;
    const w = this.winnerSide ?? 0;
    const wb = this.winnerBody ?? this.getPrimary(w) ?? this.bodies[0];
    const lb = this.loserBody ?? this.getPrimary(1 - w) ?? null;
    const pct = (s: number): number => ((t.counts[s] ?? 0) / total) * 100;
    const tiers = Math.max(...this.bodies.map((b) => Math.floor(b.kit.hitCount / 3)), 0);
    return {
      seed: this.seed,
      chaos: this.chaos,
      fighterA: this.defs[0]?.id ?? '',
      fighterB: this.defs[1]?.id ?? '',
      duration: this.time,
      frames: this.frame,
      finished: this.finished,
      timedOut: this.timedOut,
      winnerSide: this.winnerSide === null ? null : ((this.winnerSide & 1) as 0 | 1),
      winnerId: wb?.defId ?? '',
      winnerName: wb?.name ?? '',
      loserId: lb?.defId ?? '',
      loserName: lb?.name ?? '',
      hits: [this.hits[0] ?? 0, this.hits[1] ?? 0],
      firstHitSide: this.firstHitSide,
      firstHitTime: this.firstHitTime,
      firstHitName: this.firstHitName,
      firstHitScaleLabel: this.firstHitScaleLabel,
      overtimeTriggered: this.sawOvertime,
      overtimeTime: this.sawOvertime ? 30 : null,
      crateWinnerSide: null,
      crateWinAuto: false,
      crateWinBoth: false,
      crateBuff: null,
      crateSpawnTime: null,
      suddenDeath: this.sawSuddenDeath,
      suddenDeathTime: this.sawSuddenDeath ? 55 : null,
      damageScale: this.escalation.damageScale,
      finalTerritoryPct: [pct(0), pct(1)],
      lowestTerritoryPct: [this.lowestPct[0] ?? 100, this.lowestPct[1] ?? 100],
      powerTierReached: tiers,
      maxMultiplier: 1,
      powerTilesClaimed: [0, 0],
      comebackWinner: false,
      lowestHp: [this.lowestPct[0] ?? 100, this.lowestPct[1] ?? 100],
      clutchSide: null,
      clutchHp: null,
      clutchTime: null,
      lastStandSide: null,
      lastStandTime: null,
      lowHpSeen: [false, false],
      lowHpRecovered: [false, false],
      sub15ComebackSides: [false, false],
      clutchWinner: false,
      wallSlams: [this.hits[0] ?? 0, this.hits[1] ?? 0],
      parries: 0,
      clonesSpawned: this.clonesSpawned,
      swaps: this.bodies.reduce((n, b) => n + b.kit.wildSwaps, 0),
      koTime: this.finished ? this.time : null,
      finalHp: [pct(0), pct(1)],
      maxObservedSpeed: this.maxSpeedSeen,
      minObservedSpeed: Number.isFinite(this.minSpeedSeen) ? this.minSpeedSeen : 0,
      };
  }
}

/* Stubs kept for EscalationHost compatibility (escalation rules stay disabled). */
void (null as unknown as EscalationHost);

export function simulateMatch(
  defA: FighterDef,
  defB: FighterDef,
  chaos: ChaosRuleId,
  seed: number,
  maxFrames = MAX_FRAMES,
): { summary: MatchSummary; engine: MatchEngine } {
  const engine = new MatchEngine(defA, defB, chaos, seed, { collectEvents: false, maxFrames });
  while (!engine.finished && engine.frame < maxFrames) engine.step();
  return { summary: engine.summary(), engine };
}

void hashSeed;
