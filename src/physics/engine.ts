import { ARENA, DT, DIRECTOR, ARENA_SURGE } from '../config/layout';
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
import { matchPalette } from '../fighters/colors';
import { Escalation, type CrateState, type EscalationHost } from './escalation';
import { Rng, clamp, hashSeed } from './rng';
import { createSteeringState, type SteeringState } from './steering';
import { FLIP_TIME, TerritoryGrid, type ClaimOpts } from './territory';
import { CELLS, cellAt, traceCells, type CellEdge } from './boardGeometry';

/* ------------------------------------------------------------------ */
/* Limits & constants                                                  */
/* ------------------------------------------------------------------ */

export const MIN_SPEED = 240;
/** Legacy offline balance-script comparison reference; never used by physics. */
export const MAX_SPEED = 720;
export const DESPERATION_SECONDS = 60;
export const DESPERATION_THRESHOLD = .12;
export const DESPERATION_REARM = .30;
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
export const MAX_FRAMES = 10800; // 180s legacy caller safety timeout; normal matches finish by 149.35s

export const SURGE_SEQUENCE = ['hyper_speed','double_impact','frontline_orb','neon_blackout','time_distortion','shockwave_bounce'] as const;
export type ArenaSurgeKind = typeof SURGE_SEQUENCE[number];
export const SURGE_LABELS:Record<ArenaSurgeKind,string> = {
  hyper_speed:'HYPER SPEED',double_impact:'DOUBLE IMPACT',frontline_orb:'FRONTLINE ORB',neon_blackout:'NEON BLACKOUT',time_distortion:'TIME DISTORTION',shockwave_bounce:'SHOCKWAVE BOUNCE',
};
export const EVOLUTION_STAGES = ['BASE','AWAKENED','OVERCHARGED','ASCENDED','MYTHIC'] as const;
export function evolutionStage(hits:number):number {return hits>=48?4:hits>=26?3:hits>=12?2:hits>=4?1:0;}
export interface ArenaSurgeState { kind:ArenaSurgeKind;start:number;end:number; }
export interface FrontlineOrb {x:number;y:number;cells:[number,number];expires:number;}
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

// Power counters are linear, uncapped, and match the published rules.
const swordDepth = (hits: number) => 3 + 2 * Math.floor(hits / 2);
const arrowCount = (hits: number) => 1 + Math.floor(hits / 3);
const glaiveCount = (returns: number) => 1 + Math.floor(returns / 3);
const daggerFlurry = (hits: number) => 1 + Math.floor(hits / 2);
const rollMax = (hits: number) => 10 + 5 * Math.floor(hits / 5);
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
  wildRoll: number;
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
  snapBoost: number;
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
  evolutionHits: number;
  /** Extra merged clones stacked into this body (combined power = 1 + megaStacks). */
  megaStacks: number;
  durability: number;
  surge: number;
  surgeActive: boolean;
  arenaBoost: number;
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
  returnCredits?:number;
  color: string;
  accent: string;
}

export type EngineEventType =
  | 'hit'
  | 'border_bounce'
  | 'cell_flip'
  | 'lock_start'
  | 'cell_lock'
  | 'supply_cut' | 'supply_unstable' | 'supply_reconnect' | 'knockback'
  | 'surge_warning' | 'surge_start' | 'surge_end' | 'surge_orb_collect' | 'surge_orb_pop' | 'surge_shockwave'
  | 'evolution'
  | 'final_countdown'
  | 'final_count'
  | 'victory'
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
  fourth?: FighterDef;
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
  winnerSide: number | null;
  winnerId: string;
  finishReason?: 'conquest'|'lock'|'count'|null;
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
  finalTerritoryPct: number[];
  lowestTerritoryPct: number[];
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
    batCount: 1,
    cloneCount: 1,
    hijacks: 0,
    flurry: 2,
    cleaveDepth: 3,
    wildIs: def.archetype === 'wildcard',
    wildForm: null,
    wildTimer: 1.1,
    wildSwaps: 0,
    wildRoll: 1,
    cooldowns: new Map<number, number>(),
  };
}



/* ------------------------------------------------------------------ */
/* Engine                                                              */
/* ------------------------------------------------------------------ */

export class MatchEngine {
  readonly seed: number;
  readonly chaos: ChaosRuleId;
  readonly defs: FighterDef[];
  readonly sideColors: string[];
  readonly sideTiles: string[];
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
  private hits: number[] = [0, 0, 0, 0];
  private lowestPct: number[] = [100, 100, 100, 100];
  private firstHitSide: number | null = null;
  private firstHitTime: number | null = null;
  private firstHitName = '';
  private firstHitScaleLabel = '';
  private clonesSpawned = 0;
  private maxSpeedSeen = 0;
  private minSpeedSeen = Infinity;
  private readonly desperationUntil = [0,0,0,0];
  private readonly desperationArmed = [true,true,true,true];
  private sawOvertime = false;
  private sawSuddenDeath = false;
  private sweepFrames = 0;
  private trailingSample = 0;
  arenaSurge:ArenaSurgeState|null=null;
  surgeWarning:ArenaSurgeState|null=null;
  frontlineOrb:FrontlineOrb|null=null;
  overdriveSide:number|null=null;
  overdriveUntil=0;
  private nextSurge=ARENA_SURGE.INTERVAL;
  private readonly surgeRng:Rng;
  private lastSurge:ArenaSurgeKind|null=null;
  private distortionUntil=0;
  private nextSwap=WEAPON_SWAP_SECONDS;
  private swapCount=0;
  private readonly pendingClaims=new Map<number,{side:number;prev:number;opts:ClaimOpts}>();
  private readonly recoilPaths=new Map<number,number[]>();
  private readonly recoilRequests=new Map<number,{x:number;y:number;side:number}>();
  private resolvingClaim=false;
  private readonly eliminatedBy=new Map<number,number>();
  readonly cellSeconds = [0, 0, 0, 0];
  private scoredTime = 0;
  finalCountStarted: number | null = null;
  countdown = 0;
  finalReveal = false;
  readonly ripples: Array<{ x:number; y:number; t:number }> = [];
  finishReason: 'conquest' | 'lock' | 'count' | null = null;
  get averageCells(): number[] {
    return this.cellSeconds.map((v,i) => this.scoredTime>0 ? v/this.scoredTime : this.territory.counts[i]);
  }

  constructor(defA: FighterDef, defB: FighterDef, chaos: ChaosRuleId, seed: number, opts: MatchOptions = {}) {
    this.seed = seed >>> 0;
    this.chaos = chaos;
    this.collectEvents = opts.collectEvents ?? false;
    this.maxFrames = opts.maxFrames ?? MAX_FRAMES;
    this.rng = new Rng(this.seed);
    this.surgeRng = new Rng(this.seed ^ 0x35ca05);
    this.defs = [defA, defB, ...(opts.third ? [opts.third] : []), ...(opts.fourth ? [opts.fourth] : [])];
    this.sideCount = this.defs.length;
    this.arena = { x: ARENA.x, y: ARENA.y, w: ARENA.w, h: ARENA.h };
    this.bounds = { x: ARENA.x, y: ARENA.y, w: ARENA.w, h: ARENA.h };
    this.territory = new TerritoryGrid();
    this.territory.reset(this.sideCount);
    this.territory.armoredSides=new Set(this.defs.flatMap((d,i)=>d.archetype==="shield"?[i]:[]));
    for(let i=0;i<this.territory.total;i++)if(this.territory.armoredSides.has(this.territory.owners[i]))this.territory.armor[i]=2;
    this.escalation = new Escalation();

    const palette=matchPalette(this.defs);
    this.sideColors=palette.colors;
    this.sideTiles=palette.tiles;
    this.sideAccents = this.defs.map((d) => d.accent);

    // Spawn one primary fighter per side on its own territory.
    for (let s = 0; s < this.sideCount; s++) {
      const def = this.defs[s];
      const pos = this.homePoint(s);
      const body = this.spawnBody(s, def.id, 'primary', pos.x, pos.y);
      body.emblem = def.archetype;
      this.bodies.push(body);
      // Initial placement is the only time a body may be placed at a cell center.
      if(!this.territory.passable(cellAt(body.x,body.y),s)){
        const i=CELLS.findIndex((_,i)=>this.territory.passable(i,s));
        if(i>=0)Object.assign(body,CELLS[i].center);
      }
      body.prevX=body.x;body.prevY=body.y;
    }
    this.territory.claimGuard=(idx,side,opts)=>this.guardClaim(idx,side,opts);
    this.territory.onFlip=(idx,prev,side)=>this.onCellCaptured(idx,prev,side);
  }

  /* ------------------------- Setup helpers ------------------------- */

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
    const color = this.sideColors[side];
    const accent = def.accent;
    const launch:Partial<Record<Archetype,number>>={dagger:-.55,hammer:.67,shield:.14,bow:1.1,clone:-.3,laser:-.8,vampire:.45};
    const ang = (side%2?Math.PI:0)+(launch[def.archetype]??0)+this.rng.range(-.48,.48);
    const launchSpeed=def.baseSpeed*1.35*(role==='clone'?1.12:1);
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
      vx: Math.cos(ang) * launchSpeed,
      vy: Math.sin(ang) * launchSpeed,
      heading: ang,
      radius: role === 'clone' ? def.radius * 0.21 : def.radius,
      angle: ang,
      weaponAngle: ang,
      aimTimer: 0,
      borderCooldown: 0,
      snapBoost: 0,
      actionKind: '',
      actionT: 0,
      actionDur: 0,
      trail: [],
      hp: def.hp,
      maxHp: def.hp,
      shield: 0,
      baseSpeed: launchSpeed,
      speedMult: 1,
      damageMult: 1,
      sizeMult: 1,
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
      tierPulse: 0, evolutionHits: 0,
      megaStacks: 0,
      durability:3,surge:0,surgeActive:false,arenaBoost:1,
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
        const radius = 1 + Math.floor(kit.hitCount / 3);
        core = `RADIUS ${radius}`;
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
        core = `VIRUS ${1 + kit.poisonLevel}`;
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
        core = `ROLL ${kit.wildRoll}/${rollMax(kit.hitCount)}`;
        break;
    }
    return core;
  }

  private colonySize(side: number, body?: FighterBody): number {
    void body;
    return (this.primaryOf(side)?1:0)+this.bodies.reduce((n,b)=>n+(b.alive&&b.side===side&&b.isMini?1+b.megaStacks:0),0);
  }

  private liveBats(side: number): number {
    return this.summons.reduce((n,s)=>n+(s.kind==='bat'&&s.side===side&&s.life>0?s.mega:0),0);
  }

  private armorTiles(side: number): number {
    const t = this.territory;
    let n = 0;
    for (let i = 0; i < t.total; i++) {
      if (t.owners[i] === side && t.armor[i] > 0) n++;
    }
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
    if(part.kind==='spark'){
      const sparks=this.fx.filter(f=>f.kind==='spark');
      if(sparks.length>=2){const old=sparks[0];this.fx.splice(this.fx.indexOf(old),1);this.fxPool.push(old);}
    }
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
    if (this.fx.length > 60) {
      const old = this.fx.shift()!;
      this.fxPool.push(old);
    }
  }

  private updateArenaSurge():void {
    const eps=1e-7;
    if(this.overdriveSide!==null&&this.time>=this.overdriveUntil-eps){
      this.overdriveSide=null;this.overdriveUntil=0;
    }
    if(this.arenaSurge&&this.time>=this.arenaSurge.end-eps){
      if(this.frontlineOrb){
        const o=this.frontlineOrb;
        this.addFx({kind:'ring',x:o.x,y:o.y,side:0,life:.3,size:1.4,color:'#ffe8a2',accent:'#fff'});
        this.emit({type:'surge_orb_pop',x:o.x,y:o.y});this.frontlineOrb=null;
      }
      this.emit({type:'surge_end',value:this.arenaSurge.kind});
      this.arenaSurge=null;
    }
    if(this.nextSurge>=DIRECTOR.SUDDEN_DEATH_SECONDS)return;
    const options=SURGE_SEQUENCE.filter(k=>k!==this.lastSurge);
    if(!this.surgeWarning&&this.time>=this.nextSurge-ARENA_SURGE.WARNING-eps&&this.time<this.nextSurge-eps){
      const kind=this.surgeRng.pick(options);
      this.surgeWarning={kind,start:this.nextSurge,end:this.nextSurge+ARENA_SURGE.DURATION};
      this.emit({type:'surge_warning',value:kind});
    }
    if(this.time>=this.nextSurge-eps){
      const kind=this.surgeWarning?.kind??this.surgeRng.pick(options);
      const start=this.nextSurge;this.arenaSurge={kind,start,end:start+ARENA_SURGE.DURATION};
      this.surgeWarning=null;this.nextSurge+=ARENA_SURGE.INTERVAL;this.lastSurge=kind;
      if(kind==='frontline_orb')this.spawnFrontlineOrb(this.arenaSurge.end);
      this.emit({type:'surge_start',value:kind});
    }
  }

  private spawnFrontlineOrb(expires:number):void {
    const t=this.territory;
    const cores=this.bodies.filter(b=>b.alive&&b.role==='primary');
    let best=Infinity,orb:FrontlineOrb|null=null;
    for(let i=0;i<t.total;i++)for(const edge of CELLS[i].edges){
      const j=edge.neighbor;
      if(j<=i||t.owners[i]===t.owners[j])continue;
      if(!this.primaryOf(t.owners[i])||!this.primaryOf(t.owners[j]))continue;
      const x=(edge.a.x+edge.b.x)/2,y=(edge.a.y+edge.b.y)/2;
      const ds=cores.map(b=>Math.hypot(x-b.x,y-b.y)).sort((a,b)=>a-b);
      const score=(ds[0]??0)+(ds[1]??0)+.25*Math.abs((ds[0]??0)-(ds[1]??0))+(t.locked[i]||t.locked[j]?100000:0);
      if(score<best){best=score;orb={x,y,cells:[i,j],expires};}
    }
    this.frontlineOrb=orb;
  }

  private collectFrontlineOrb(side:number):void {
    const orb=this.frontlineOrb;
    if(!orb||this.time>=orb.expires-1e-7||!this.primaryOf(side))return;
    this.frontlineOrb=null;this.overdriveSide=side;this.overdriveUntil=this.time+ARENA_SURGE.DURATION;
    this.addFx({kind:'ring',x:orb.x,y:orb.y,side,life:.45,size:2,color:'#ffcc59',accent:'#fff'});
    this.emit({type:'surge_orb_collect',side,x:orb.x,y:orb.y,value:'OVERDRIVE'});
  }

  private sweepOrb(b:FighterBody,x:number,y:number,ex:number,ey:number):void {
    const o=this.frontlineOrb;if(!o||b.role!=='primary')return;
    const dx=ex-x,dy=ey-y,d2=dx*dx+dy*dy;
    const u=d2?clamp(((o.x-x)*dx+(o.y-y)*dy)/d2,0,1):0;
    if(Math.hypot(o.x-x-dx*u,o.y-y-dy*u)<=b.radius+19)this.collectFrontlineOrb(b.side);
  }

  private arenaImpact(b:FighterBody,ix:number,iy:number):void {
    const t=this.territory,unit=Math.max(t.tileW,t.tileH);
    if(this.frontlineOrb&&Math.hypot(ix-this.frontlineOrb.x,iy-this.frontlineOrb.y)<=unit*1.1)this.collectFrontlineOrb(b.side);
    if(this.overdriveSide===b.side&&this.time<this.overdriveUntil-1e-7&&b.role==='primary'){
      // Extra local shoulder around the border strike; projectiles still
      // fly to their own localized impacts, no wall-to-wall paint.
      t.claimCircle(ix,iy,unit*1.25,b.side);
    }
    if(this.arenaSurge?.kind==='shockwave_bounce'){
      const radius=unit*2.15;
      this.addFx({kind:'ring',x:ix,y:iy,side:b.side,life:.34,size:2.2,color:'#fef3c7',accent:b.color});
      this.shatterMinis(b.side,(x,y)=>Math.hypot(x-ix,y-iy)<=radius);
      for(const enemy of this.bodies){
        if(!enemy.alive||enemy.role!=='primary'||enemy.side===b.side||Math.hypot(enemy.x-ix,enemy.y-iy)>radius||this.recoilPaths.has(enemy.uid))continue;
        this.recoilRequests.set(enemy.uid,{x:ix,y:iy,side:b.side});
      }
      this.emit({type:'surge_shockwave',side:b.side,uid:b.uid,x:ix,y:iy});
    }
  }

  private updateArenaBoost(b:FighterBody,dt:number):void {
    const target=this.arenaSurge?.kind==='hyper_speed'?1.8:this.arenaSurge?.kind==='time_distortion'?(this.time<this.distortionUntil ? .52 :1+.12*Math.sin(this.time*15)**2):this.overdriveSide===b.side&&this.time<this.overdriveUntil-1e-7?1.8:1;
    // Start immediately, then ease back to the unmodified base speed.
    b.arenaBoost=target!==1?target:b.arenaBoost+clamp(1-b.arenaBoost,-dt*.85/ARENA_SURGE.FADE,dt*.85/ARENA_SURGE.FADE);
  }

  /** Temporary, side-wide multiplier, independent of uncapped kit progression
   * and arena surge effects. A low-territory episode can activate only once;
   * recovery above 30% rearms, but a running 60s buff is never reset/stacked. */
  desperationActive(side:number):boolean {
    return this.time < this.desperationUntil[side] && !!this.primaryOf(side);
  }
  desperationRemaining(side:number):number {return this.desperationActive(side)?this.desperationUntil[side]-this.time:0;}
  powerFactor(side:number):number {return this.desperationActive(side)?2:1;}
  movementSpeed(b:FighterBody):number {return b.baseSpeed*this.powerFactor(b.side)*b.arenaBoost;}
  private updateDesperation(side:number):void {
    const core=this.primaryOf(side);
    if(!core)return;
    const share=this.territory.frac(side);
    if(share>DESPERATION_REARM)this.desperationArmed[side]=true;
    if(share>0&&share<=DESPERATION_THRESHOLD&&this.desperationArmed[side]&&!this.desperationActive(side)){
      this.desperationArmed[side]=false;
      this.desperationUntil[side]=this.time+DESPERATION_SECONDS;
      this.emit({type:'last_stand',side,uid:core.uid,x:core.x,y:core.y});
    }
    for(const b of this.bodies)if(b.side===side&&b.alive)b.surgeActive=this.desperationActive(side);
  }

  /* ----------------------------- Step ------------------------------ */

  step(): void {
    if (this.finished) {
      // Hold cleanly on the final board: advance time so the outro stays alive.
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
    const t = this.territory;
    t.time = this.time;
    t.flipsThisStep = 0;
    if (this.finalCountStarted !== null) {
      const age = this.time - this.finalCountStarted;
      const next = Math.max(0, 3 - Math.floor(age + 1e-7));
      if (next !== this.countdown) {
        this.countdown = next;
        if(next>0)this.emit({type:'final_countdown',value:String(next)});
        else { this.finalReveal=true; this.emit({type:'final_count'}); }
      }
      this.updateFx(dt); this.updateBeams(dt); t.step(this.time,this.rng,0);
      if(age>=4.35) this.finishByCount();
      return;
    }
    this.updateArenaSurge();
    for(let side=0;side<this.sideCount;side++)this.updateDesperation(side);
    if (!t.lockActive && this.time >= DIRECTOR.OVERTIME_SECONDS - 1e-7) {
      t.enableLock(this.time);
      this.escalation.overtimeTriggered = true; this.escalation.overtimeTime=DIRECTOR.OVERTIME_SECONDS;
      this.emit({type:'lock_start'});
    }

    if(this.chaos==='weapon_swap' && this.time>=this.nextSwap-1e-7){
      this.swapWeapons();this.nextSwap+=WEAPON_SWAP_SECONDS;
    }
    // Snapshot so a newly spawned clone first moves next tick.
    for (const b of [...this.bodies]){
      this.updateBody(b,dt);
      this.flushPendingClaims();
      if(this.checkCoreEnd())return;
    }

    // Poison contagion per side.
    this.updateContagion(dt);
    this.flushPendingClaims();
    if(this.checkCoreEnd())return;

    // Summons (bats, glaives, arrows, orbs) + magnet hijack fields.
    this.updateSummons(dt);
    this.flushPendingClaims();
    if(this.checkCoreEnd())return;
    this.updateSupplyCuts();
    this.flushPendingClaims();
    if(this.checkCoreEnd())return;

    // Beams + FX + tile flip timers.
    this.updateBeams(dt);
    this.updateFx(dt);
    this.territory.step(this.time, this.rng, 0);

    // No relocation: a captured occupied pocket is handled at the claim site.
    for(const idx of t.armorCracks.splice(0)){
      const p=CELLS[idx].center;
      this.addFx({kind:'spark',x:p.x,y:p.y,side:t.owners[idx],life:.23,size:1.1,color:'#67e8f9',accent:'#fff'});
    }
    const locked = t.updateLocks(this.time,idx=>this.canLock(idx));
    if(locked)this.emit({type:'cell_lock',damage:locked});
    if(t.flipsThisStep)this.emit({type:'cell_flip',damage:t.flipsThisStep});
    for(let s=0;s<this.sideCount;s++)this.cellSeconds[s]+=t.counts[s]*dt;
    this.scoredTime+=dt;
    while(this.ripples.length && this.time-this.ripples[0].t>0.3)this.ripples.shift();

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
        if (b.trail.length > 26) b.trail.shift();
      }
    }

    this.checkEnd();
    if(!this.finished){
      for(let i=this.bodies.length-1;i>=0;i--)if(this.bodies[i].isMini&&!this.bodies[i].alive)this.bodies.splice(i,1);
    }
  }

  private checkEnd(): void {
    if (this.finished) return;
    const t = this.territory;
    const alive=Array.from({length:this.sideCount},(_,i)=>i).filter(i=>this.primaryOf(i)!==null);
    if (alive.length <= 1) {
      this.finishReason = 'conquest';
      this.finishMatch(alive[0] ?? 0, false);
      return;
    }
    const half = Math.ceil(t.total / 2);
    const lockWinners=alive.filter(s=>t.lockedCounts[s]>=half);
    if(lockWinners.length===1){
      this.finishReason='lock'; this.finishMatch(lockWinners[0],false); return;
    }
    if (this.time >= DIRECTOR.SUDDEN_DEATH_SECONDS-1e-7 || this.frame >= this.maxFrames) {
      this.finalCountStarted=this.time;
      this.sawSuddenDeath=true;
      this.countdown=3;
      this.emit({type:'final_countdown',value:'3'});
    }
  }

  private finishByCount(): void {
    const avg=this.averageCells, counts=this.territory.counts;
    // Stable tiebreak: current cells, then cumulative ownership, then seed.
    const candidates=Array.from({length:this.sideCount},(_,i)=>i).filter(i=>this.primaryOf(i)!==null);
    candidates.sort((a,b)=>(counts[b]+avg[b])-(counts[a]+avg[a]) || counts[b]-counts[a] || avg[b]-avg[a] || ((a+this.seed)%this.sideCount)-((b+this.seed)%this.sideCount));
    this.finishReason='count';
    this.finishMatch(candidates[0],true);
  }

  private finishMatch(winnerSide: number, timedOut: boolean): void {
    if (this.finished) return;
    const t = this.territory;
    this.finished = true;
    this.arenaSurge=null;this.surgeWarning=null;this.frontlineOrb=null;this.overdriveSide=null;this.overdriveUntil=0;
    for(const body of this.bodies)body.arenaBoost=1;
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
    // Preserve the actual final count and immutable locked cells.
    this.emit({type:'victory',side:winnerSide});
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
    // Winner stays exactly where the match ended.
  }

  /* --------------------------- Body update ------------------------- */

  private checkCoreEnd():boolean {
    const live=this.bodies.filter(b=>b.alive&&b.role==='primary');
    if(live.length>1)return false;
    this.finishReason='conquest';
    this.finishMatch(live[0]?.side??0,false);
    return true;
  }

  private popBody(b:FighterBody):void {
    if(!b.alive)return;
    b.alive=false;
    this.addFx({kind:'split',x:b.x,y:b.y,side:b.side,life:.38,size:b.isMini?.65:2.2,color:b.color,accent:'#fff'});
    this.addFx({kind:'ring',x:b.x,y:b.y,side:b.side,life:.35,size:b.isMini?.55:2.1,color:'#fff',accent:b.accent});
    this.emit({type:b.isMini?'mini_ko':'ko',side:b.side,uid:b.uid,x:b.x,y:b.y});
  }

  private guardClaim(idx:number, side:number, opts:ClaimOpts):boolean {
    if(this.resolvingClaim)return true;
    const t=this.territory,prev=t.owners[idx],core=this.primaryOf(prev);
    if(!core)return true;
    const start=cellAt(core.x,core.y);
    const path=this.recoilPaths.get(core.uid)??[];
    // Defer the entire local impact footprint, not just the cell under the core.
    // A crossing attack cannot erase all evacuation exits before it is resolved.
    const near=idx===start||CELLS[start].neighbors.includes(idx);
    const local=near||path.includes(idx)||Math.hypot(CELLS[idx].center.x-core.x,CELLS[idx].center.y-core.y)<Math.max(t.tileW,t.tileH)*3;
    if(!local&&!this.recoilRequests.has(core.uid))return true;
    if(!this.pendingClaims.has(idx)){
      this.pendingClaims.set(idx,{side,prev,opts:{...opts,ignoreArmor:true}});
      if(near||path.includes(idx)){
        const source=idx===start?this.primaryOf(side)??CELLS[idx].center:CELLS[idx].center;
        this.recoilRequests.set(core.uid,{x:source.x,y:source.y,side});
      }
    }
    return false;
  }

  private flushPendingClaims():void {
    if(!this.pendingClaims.size&&!this.recoilRequests.size)return;
    const t=this.territory;
    for(const [idx,p] of this.pendingClaims)if(t.owners[idx]!==p.prev||t.locked[idx]||!this.primaryOf(p.side))this.pendingClaims.delete(idx);
    const reserved=new Set<number>();
    for(const core of this.bodies.filter(b=>b.alive&&b.role==='primary')){
      const start=cellAt(core.x,core.y),request=this.recoilRequests.get(core.uid);
      let path=this.recoilPaths.get(core.uid);
      if(request||(!path?.length&&this.pendingClaims.has(start))){
        // Explore the PRE-capture walkable pocket. Queued attack cells are
        // traversable until the physical recoil has cleared them.
        const parent=new Map<number,number>([[start,-1]]),queue=[start];
        for(let q=0;q<queue.length;q++)for(const n of CELLS[queue[q]].neighbors){
          if(!parent.has(n)&&t.passable(n,core.side)){parent.set(n,queue[q]);queue.push(n);}
        }
        // Choose the largest connected region remaining after the attack.
        const visited=new Set<number>();let best:number[]=[];
        for(const i of queue){
          if(visited.has(i)||this.pendingClaims.has(i))continue;
          const component=[i];visited.add(i);
          for(let j=0;j<component.length;j++)for(const n of CELLS[component[j]].neighbors){
            if(parent.has(n)&&!visited.has(n)&&!this.pendingClaims.has(n)){visited.add(n);component.push(n);}
          }
          if(component.length>best.length)best=component;
        }
        if(best.length){
          const source=request??this.primaryOf(this.pendingClaims.get(start)?.side??-1)??{x:core.x-Math.cos(core.heading),y:core.y-Math.sin(core.heading)};
          let ax=core.x-source.x,ay=core.y-source.y;const norm=Math.hypot(ax,ay)||1;ax/=norm;ay/=norm;
          let target=best[0],score=-Infinity;
          for(const i of best){
            if(i===start&&best.length>1)continue;
            const dx=CELLS[i].center.x-core.x,dy=CELLS[i].center.y-core.y,d=Math.hypot(dx,dy);
            const rank=(dx*ax+dy*ay)/Math.max(1,d)*95-d;
            if(rank>score){score=rank;target=i;}
          }
          path=[];for(let i=target;i!==-1;i=parent.get(i)??-1)path.unshift(i);
          this.recoilPaths.set(core.uid,path);
          if(request){
            core.flashFrames=15;core.snapBoost=.25;this.hitstopFrames=Math.max(this.hitstopFrames,HITSTOP_35MS_FRAMES);
            this.addFx({kind:'spark',x:core.x,y:core.y,side:core.side,life:.25,size:1.6,color:'#fff',accent:core.color});
            this.emit({type:'knockback',side:core.side,otherSide:request.side,uid:core.uid,x:core.x,y:core.y});
          }
        }else{
          // Every walkable cell in this actual pocket is under attack.
          // A distant disconnected island is not an escape destination.
          this.recoilPaths.delete(core.uid);path=undefined;
          // Keep the last occupied cell until disconnected surviving land has
          // resolved its supply fuse. Never jump across the board or declare
          // a core dead with friendly land still surviving.
          const incoming=[...this.pendingClaims].filter(([i,p])=>p.prev===core.side&&t.owners[i]===core.side).length;
          if(t.counts[core.side]>incoming){
            reserved.add(start);
            for(const n of CELLS[start].neighbors)if(t.passable(n,core.side)){reserved.add(n);break;}
          }
        }
        this.recoilRequests.delete(core.uid);
      }
      if(path?.length){reserved.add(start);for(const i of path)reserved.add(i);}
      if(this.pendingClaims.has(start)&&t.counts[core.side]>[...this.pendingClaims.values()].filter(p=>p.prev===core.side).length)reserved.add(start);
    }
    // Commit all other hits now; a reserved corridor is captured progressively
    // behind the moving core. Commit occupied cells last when a pocket is crushed.
    const occupied=new Set(this.bodies.filter(b=>b.alive&&b.role==='primary').map(b=>cellAt(b.x,b.y)));
    const entries=[...this.pendingClaims].sort((a,b)=>Number(occupied.has(a[0]))-Number(occupied.has(b[0])));
    this.resolvingClaim=true;
    try{
      for(const [idx,p] of entries){
        if(reserved.has(idx))continue;
        this.pendingClaims.delete(idx);t.tryClaim(idx,p.side,p.opts);
      }
    }finally{this.resolvingClaim=false;}
  }

  private advanceRecoil(b:FighterBody,dt:number):boolean {
    const path=this.recoilPaths.get(b.uid);
    if(!path?.length)return false;
    const t=this.territory;
    let budget=Math.max(1350,b.baseSpeed*1.35,this.movementSpeed(b))*dt;
    while(path.length&&budget>1e-6){
      const target=path[0],current=cellAt(b.x,b.y);
      // Adjacent Voronoi sites are not guaranteed a center-to-center segment
      // that avoids third cells. Travel through the actual shared edge midpoint.
      const edge=current!==target?CELLS[current]?.edges.find(e=>e.neighbor===target):undefined;
      const p=edge?{x:(edge.a.x+edge.b.x)/2+edge.nx*.08,y:(edge.a.y+edge.b.y)/2+edge.ny*.08}:CELLS[target].center;
      const dx=p.x-b.x,dy=p.y-b.y,d=Math.hypot(dx,dy);
      if(d<.001){if(!edge)path.shift();continue;}
      const step=Math.min(d,budget),x=b.x+dx*step/d,y=b.y+dy*step/d;
      let safe=true;traceCells(b.x,b.y,x,y,i=>{if(!t.passable(i,b.side))safe=false;return safe;});
      if(!safe){this.recoilPaths.delete(b.uid);this.recoilRequests.set(b.uid,{x:b.x-dx,y:b.y-dy,side:this.pendingClaims.get(cellAt(b.x,b.y))?.side??-1});break;}
      this.sweepOrb(b,b.x,b.y,x,y);b.heading=Math.atan2(dy,dx);b.angle=b.heading;b.x=x;b.y=y;budget-=step;
      if(step>=d-1e-6&&!edge)path.shift();
    }
    if(!path.length)this.recoilPaths.delete(b.uid);
    b.vx=Math.cos(b.heading)*Math.max(1350,b.baseSpeed*1.35,this.movementSpeed(b));b.vy=Math.sin(b.heading)*Math.max(1350,b.baseSpeed*1.35,this.movementSpeed(b));
    b.steering.timer=0;
    return true;
  }

  private onCellCaptured(idx:number,prev:number,side:number):void {
    // A single restored seam tile must cancel the fuse immediately, even
    // when another attack severs it again later in the same physics tick.
    const t=this.territory,core=this.primaryOf(side);
    this.updateDesperation(prev);this.updateDesperation(side);
    if(this.frontlineOrb?.cells.includes(idx))this.collectFrontlineOrb(side);
    if(core&&CELLS[idx].neighbors.some(n=>t.owners[n]===side&&t.cutKind[n])){
      const main=t.pocket(cellAt(core.x,core.y),side);
      if(main.has(idx)){
        let saved=0;
        for(const n of main)if(t.cutKind[n]){if(t.cutKind[n]===2){saved++;t.reconnectTimers[n]=.34;}t.clearCut(n);}
        if(saved){
          this.emit({type:'supply_reconnect',side,damage:saved,x:CELLS[idx].center.x,y:CELLS[idx].center.y});
        }
      }
    }
    for(const b of this.bodies){
      if(!b.alive||b.side!==prev||cellAt(b.x,b.y)!==idx)continue;
      this.popBody(b);
      if(b.role==='primary'){
        this.eliminatedBy.set(prev,side);
        for(const other of this.bodies)if(other.side===prev&&other.alive)this.popBody(other);
        for(const s of this.summons)if(s.side===prev)s.life=0;
      }
    }
  }

  private updateSupplyCuts():void {
    const t=this.territory;
    const flips:Array<{idx:number;side:number;prev:number}>=[];
    for(let side=0;side<this.sideCount;side++){
      const core=this.primaryOf(side);
      const main=core?t.pocket(cellAt(core.x,core.y),side):new Set<number>();
      const visited=new Set(main);
      let saved=0;
      for(const i of main)if(t.cutKind[i]){
        if(t.cutKind[i]===2){saved++;t.reconnectTimers[i]=.34;}
        t.clearCut(i);
      }
      if(saved&&core){
        this.emit({type:'supply_reconnect',side,damage:saved,x:core.x,y:core.y});
      }
      for(let idx=0;idx<t.total;idx++){
        if(t.owners[idx]!==side||visited.has(idx))continue;
        const island=t.pocket(idx,side);island.forEach(i=>visited.add(i));
        const adjacent=new Map<number,number>();
        let wall=false,cutter=this.eliminatedBy.get(side)??-1,latest=-Infinity;
        for(const i of island)for(const e of CELLS[i].edges){
          const n=e.neighbor;if(n<0){wall=true;continue;}
          const owner=t.owners[n];if(owner===side)continue;
          adjacent.set(owner,(adjacent.get(owner)??0)+1);
          if(this.primaryOf(owner)&&t.previousOwner[n]===side&&t.changedAt[n]>latest){latest=t.changedAt[n];cutter=owner;}
        }
        const interior=!wall&&adjacent.size===1;
        if(!wall&&!interior&&core){island.forEach(i=>t.clearCut(i));continue;}
        if(interior)cutter=[...adjacent.keys()][0];
        if(cutter<0||!this.primaryOf(cutter))cutter=[...adjacent].filter(([s])=>this.primaryOf(s)).sort((a,b)=>b[1]-a[1]||a[0]-b[0])[0]?.[0]??-1;
        if(cutter<0||!this.primaryOf(cutter))continue;
        const kind=interior?1:2;
        const eligible=[...island].filter(i=>!t.locked[i]);
        if(!eligible.length)continue;
        // A continuing cut keeps its age. Reconnection resets all timers above.
        const existing=eligible.filter(i=>t.cutKind[i]===kind&&t.cutBy[i]===cutter);
        const since=existing.length?Math.min(...existing.map(i=>t.cutSince[i])):this.time;
        const ready=since+(kind===2?3:0);
        // A seam-inward graph distance distributes the domino over 0.4s.
        const depth=new Map<number,number>(),queue=eligible.filter(i=>CELLS[i].neighbors.some(n=>t.owners[n]===cutter));
        if(!queue.length)queue.push(eligible[0]);
        queue.forEach(i=>depth.set(i,0));
        let maxDepth=0;
        for(let q=0;q<queue.length;q++)for(const n of CELLS[queue[q]].neighbors){
          if(island.has(n)&&!t.locked[n]&&!depth.has(n)){const d=depth.get(queue[q])!+1;depth.set(n,d);maxDepth=Math.max(maxDepth,d);queue.push(n);}
        }
        if(!existing.length&&kind===2)this.emit({type:'supply_unstable',side:cutter,otherSide:side,damage:eligible.length});
        for(const i of eligible){
          if(t.cutKind[i]!==kind||t.cutBy[i]!==cutter||t.cutDue[i]<0){
            t.cutSince[i]=since;t.cutBy[i]=cutter;t.cutKind[i]=kind;t.cutDue[i]=ready+.4*(depth.get(i)??maxDepth)/Math.max(1,maxDepth);
          }
          if(this.time+1e-7>=t.cutDue[i])flips.push({idx:i,side:cutter,prev:side});
        }
      }
    }
    const totals=new Map<string,number>();
    for(const f of flips){
      if(t.owners[f.idx]!==f.prev||t.locked[f.idx])continue;
      if(t.tryClaim(f.idx,f.side,{ignoreArmor:true})!=='flip')continue;
      const p=CELLS[f.idx].center;
      this.addFx({kind:'split',x:p.x,y:p.y,side:f.side,life:.24,size:.46,color:this.sideColors[f.side],accent:'#fff'});
      const k=f.side+':'+f.prev;totals.set(k,(totals.get(k)??0)+1);
    }
    for(const [k,n] of totals){const [side,otherSide]=k.split(':').map(Number);this.emit({type:'supply_cut',side,otherSide,damage:n});}
  }

  private canLock(idx:number):boolean {
    const t=this.territory;
    // Never lock a cell underneath any live body or while an attack owns
    // a pending claim. Avoid trapping any primary behind solid walls.
    if(this.pendingClaims.has(idx)||[...this.recoilPaths.values()].some(p=>p.includes(idx))||this.bodies.some(b=>b.alive&&cellAt(b.x,b.y)===idx))return false;
    for(const b of this.bodies){
      if(!b.alive||b.role!=='primary')continue;
      const start=cellAt(b.x,b.y);
      const before=t.pocket(start,b.side,true);
      const after=t.pocket(start,b.side,true,idx);
      if(before.has(idx)&&after.size<Math.min(2,before.size))return false;
      const frontier=(p:Set<number>,excluded:number)=>[...p].some(i=>CELLS[i].neighbors.some(n=>n!==excluded&&!t.locked[n]&&t.owners[n]!==b.side));
      if(frontier(before,-1)&&!frontier(after,idx))return false;
    }
    return true;
  }

  private swapWeapons():void {
    const cores=this.bodies.filter(b=>b.alive&&b.role==='primary');
    if(cores.length<2)return;
    // Rotate actual kits between cores, retaining each fighter's identity,
    // color, location and accumulated movement speed.
    const kits=cores.map(b=>b.kit);
    const cloneCounts=cores.map(b=>this.colonySize(b.side)-1);
    for(const b of this.bodies)if(b.alive&&b.isMini)this.popBody(b);
    for(const s of this.summons)s.life=0;
    this.territory.infected.fill(0);this.territory.toxicPools=[];
    this.territory.armoredSides.clear();
    for(let i=0;i<cores.length;i++){
      const b=cores[i],from=(i+1)%cores.length;
      b.kit=kits[from];b.emblem=this.effectiveArchetype(b);
      b.actionKind='';b.actionT=0;b.actionDur=0;b.aimTimer=0;
      b.flashFrames=12;b.tierPulse=.5;
      b.kit.boomGlaives=0;
      if(b.emblem==='shield')this.territory.armoredSides.add(b.side);
      if(b.emblem==='clone'&&cloneCounts[from])this.splitColony(b,cloneCounts[from],false);
      this.addFx({kind:'ring',x:b.x,y:b.y,side:b.side,life:.5,size:2,color:'#fff',accent:b.color});
      this.emit({type:'weapon_swap',uid:b.uid,side:b.side,x:b.x,y:b.y,value:b.emblem});
    }
    for(let i=0;i<this.territory.total;i++)if(!this.territory.locked[i])this.territory.armor[i]=this.territory.armoredSides.has(this.territory.owners[i])?2:0;
    this.swapCount++;
  }

  private pickTarget(b: FighterBody): void {
    const st=b.steering,t=this.territory;
    st.timer=this.rng.range(.5,1.05);
    const start=cellAt(b.x,b.y),pocket=t.pocket(start,b.side,true);
    if(this.pendingClaims.has(start)){
      const exit=CELLS[start].neighbors.find(n=>t.passable(n,b.side));
      if(exit!==undefined){st.targetX=CELLS[exit].center.x;st.targetY=CELLS[exit].center.y;return;}
    }
    // Pick an exposed enemy edge reachable from this pocket, not a distant
    // island or a wall. Fall back to an interior point if already enclosed.
    let best=-Infinity, target=CELLS[start]?.center??{x:b.x,y:b.y};
    for(const i of pocket)for(const n of CELLS[i].neighbors){
      if(t.owners[n]===b.side||t.locked[n])continue;
      const p=CELLS[n].center,dx=p.x-b.x,dy=p.y-b.y;
      const primary=b.isMini?this.primaryOf(b.side):null;
      const preferred=b.isMini?95:b.emblem==='hammer'?300:b.emblem==='shield'?110:b.emblem==='bow'?360:180;
      const score=(dx*Math.cos(b.heading)+dy*Math.sin(b.heading))*.45-Math.abs(Math.hypot(dx,dy)-preferred)+this.rng.range(0,25)-(primary?Math.hypot(p.x-primary.x,p.y-primary.y)*1.3:0);
      if(score>best){best=score;target=p;}
    }
    if(best===-Infinity){
      const inside=[...pocket].filter(i=>i!==start);
      if(inside.length)target=CELLS[inside[Math.floor(this.rng.next()*inside.length)]].center;
    }
    const main=b.isMini?this.primaryOf(b.side):null;
    if(main&&Math.hypot(main.x-b.x,main.y-b.y)>210&&pocket.has(cellAt(main.x,main.y))){
      target={x:main.x,y:main.y};
    }
    st.targetX=target.x;st.targetY=target.y;
  }

  private updateBody(b: FighterBody, dt: number): void {
    if(!b.alive)return;
    if(!this.territory.passable(cellAt(b.x,b.y),b.side)){this.popBody(b);return;}
    b.prevX=b.x; b.prevY=b.y;
    b.flashFrames=Math.max(0,b.flashFrames-1);
    b.squashFrames=Math.max(0,b.squashFrames-1);
    b.tierPulse=Math.max(0,b.tierPulse-dt);
    b.aimTimer=Math.max(0,b.aimTimer-dt);
    b.snapBoost=Math.max(0,b.snapBoost-dt);
    if(b.actionDur>0 && (b.actionT+=dt)>=b.actionDur){b.actionDur=0;b.actionKind='';}
    this.updateArenaBoost(b,dt);
    b.surgeActive=this.desperationActive(b.side);
    b.surge+=clamp((b.surgeActive?1:0)-b.surge,-dt*6,dt*8);
    if(this.advanceRecoil(b,dt))return;
    const kit=b.kit;
    kit.fireTimer-=dt; kit.magnetTimer=Math.max(0,kit.magnetTimer-dt);
    const t=this.territory, st=b.steering;
    // Gently retarget outside rebound boost. A reflected heading stays straight
    // for the burst rather than immediately steering into the same wall.
    st.timer-=dt;
    if(st.timer<=0)this.pickTarget(b);
    if(b.snapBoost===0){
      const desired=Math.atan2(st.targetY-b.y,st.targetX-b.x);
      const turn=b.isMini?4.2:b.emblem==='dagger'?3.2:b.emblem==='hammer'?1.25:b.emblem==='shield'?2.5:b.emblem==='bow'?1.15:2.1;
      b.heading=wrapAngle(b.heading+clamp(wrapAngle(desired-b.heading),-turn*dt,turn*dt));
    }
    let speed=this.movementSpeed(b);
    let remaining=dt;
    while(remaining>1e-7&&b.alive){
      const sub=Math.min(remaining,Math.min(t.tileW,t.tileH)*.35/speed);
      const vx=Math.cos(b.heading)*speed,vy=Math.sin(b.heading)*speed;
      const x=b.x,y=b.y,ex=x+vx*sub,ey=y+vy*sub;
      let collision:{idx:number,edge:CellEdge|null,u:number}|null=null;
      traceCells(x,y,ex,ey,(idx,edge,u)=>{
        if(!t.passable(idx,b.side)){collision={idx,edge,u};return false;}
        return true;
      });
      const hit=collision as {idx:number,edge:CellEdge|null,u:number}|null;
      if(!hit&&t.passable(cellAt(ex,ey),b.side)){
        b.x=ex;b.y=ey;this.sweepOrb(b,x,y,ex,ey);
        if(b.isMini&&this.crossesBeam(b.side,x,y,ex,ey)){this.popBody(b);break;}
        remaining-=sub;continue;
      }
      const u=Math.max(0,(hit?.u??0)-.02/Math.max(.02,Math.hypot(ex-x,ey-y)));
      const sx=x+(ex-x)*u,sy=y+(ey-y)*u;
      if(t.passable(cellAt(sx,sy),b.side)){b.x=sx;b.y=sy;this.sweepOrb(b,x,y,sx,sy);}
      if(b.isMini&&this.crossesBeam(b.side,x,y,b.x,b.y)){this.popBody(b);break;}
      const edge=hit?.edge,nx=edge?.nx??Math.cos(b.heading),ny=edge?.ny??Math.sin(b.heading);
      const incoming=b.heading,dot=vx*nx+vy*ny;
      const inward=Math.atan2(-ny,-nx),reflected=Math.atan2(vy-2*dot*ny,vx-2*dot*nx);
      const delta=wrapAngle(reflected-inward);
      b.heading=inward+Math.sign(delta||1)*clamp(Math.abs(delta),35*Math.PI/180,65*Math.PI/180);
      // Positive, unbounded growth at every real rebound. The incremental
      // gain eases gradually, not the accumulated speed (no speed ceiling).
      const genuine=dot>1e-6&&(hit?.u??0)>1e-5;
      if(genuine)b.baseSpeed+=(this.effectiveArchetype(b)==='dagger'?36:18)/Math.sqrt(1+b.baseSpeed/3500);
      speed=this.movementSpeed(b);
      b.snapBoost=.18;b.squashFrames=4;b.squashNx=nx;b.squashNy=ny;
      b.trail.push({x:b.x,y:b.y,t:this.time});if(b.trail.length>26)b.trail.shift();
      if(genuine&&hit&&hit.idx>=0&&t.owners[hit.idx]!==b.side&&!t.locked[hit.idx]){
        this.ripples.push({x:b.x,y:b.y,t:this.time});if(this.ripples.length>50)this.ripples.shift();
        this.emit({type:'border_bounce',side:b.side,uid:b.uid,x:b.x,y:b.y});
        this.onBorderHit(b,hit.idx%t.cols,Math.floor(hit.idx/t.cols),incoming);
      }else if(genuine)this.onWallBounce(b);
      // At a shared vertex numerical zero-length contacts still consume a
      // tiny slice of time; turn toward the current cell center when needed.
      if((hit?.u??0)<1e-5){
        const center=CELLS[cellAt(b.x,b.y)]?.center;
        if(center)b.heading=Math.atan2(center.y-b.y,center.x-b.x);
      }
      remaining-=Math.min(remaining,Math.max(sub*(hit?.u??0),.00015));
      if(!this.primaryOf(b.side)||this.bodies.filter(p=>p.alive&&p.role==='primary').length<=1)break;
    }
    b.angle=b.heading;
    if(b.aimTimer<=0)b.weaponAngle=b.heading;
    b.vx=Math.cos(b.heading)*speed; b.vy=Math.sin(b.heading)*speed;
    this.maxSpeedSeen=Math.max(this.maxSpeedSeen,speed);
    this.minSpeedSeen=Math.min(this.minSpeedSeen,speed);
  }

  private onWallBounce(b: FighterBody): void {
    if (b.role !== 'primary') {this.emit({type:'wall_bounce',side:b.side,uid:b.uid,x:b.x,y:b.y});return;}
    const arch = this.effectiveArchetype(b);
    if (arch === 'bow') {
      b.actionKind='draw';b.actionT=0;b.actionDur=.24;
      b.kit.bounces++;
      this.fireVolley(b);
    }
    this.emit({ type: 'wall_bounce', side: b.side, uid: b.uid, x: b.x, y: b.y });
  }

  private onBorderHit(b: FighterBody, bc: number, br: number, ang: number): void {
    const t=this.territory;
    const p=CELLS[br*t.cols+bc].center;
    b.weaponAngle=ang; b.aimTimer=0.24;
    this.arenaImpact(b,p.x,p.y);
    if(b.role==='clone'){
      const primary=this.primaryOf(b.side);
      if(!primary)return;
      const weight=(1+b.megaStacks)*this.powerFactor(b.side);
      t.claimNearestEnemy(p.x,p.y,0,weight,b.side);
      this.hits[b.side]=(this.hits[b.side]??0)+1;
      b.actionKind='pulse';b.actionT=0;b.actionDur=.2;
      this.emit({type:'hit',side:b.side,uid:b.uid,x:p.x,y:p.y,kind:'melee'});
      if(--b.durability<=0)this.popBody(b);
      return;
    }
    this.dispatchAttack(b,p.x,p.y,ang,bc,br);
    // Two genuine scaling credits, including modulo thresholds and one
    // main-fighter return per Boomerang throw (never recursive).
    if(this.arenaSurge?.kind==='double_impact')this.dispatchAttack(b,p.x,p.y,ang,bc,br);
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

    const factor=this.powerFactor(side);
    const oldStage=evolutionStage(b.evolutionHits);
    kit.hitCount++;b.evolutionHits++;
    const stage=evolutionStage(b.evolutionHits);
    if(stage>oldStage){
      this.emit({type:'evolution',side,uid:b.uid,x:b.x,y:b.y,value:String(stage),label:EVOLUTION_STAGES[stage]});
      b.tierPulse=.4;
      if(stage===3)this.hitstopFrames=Math.max(this.hitstopFrames,7);
    }
    if(this.arenaSurge?.kind==='time_distortion'&&this.time>=this.distortionUntil+.18)this.distortionUntil=this.time+.18;
    this.noteHit(side, b);

    switch (arch) {
      case 'hammer': {
        const rawTier = Math.floor(kit.hitCount / 3);
        const tier = rawTier;
        const power = 1 + 2 * rawTier;
        // Uncapped: 0 -> 1x1, 1 -> 3x3, 2 -> 5x5, 3 -> 7x7, 4 -> 9x9 ... until the board is wiped.
        const half = (1+rawTier)*factor;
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
          delay: 0,
          size: 1 + tier * 0.28,
          value: power,
          tier,
          color: b.color,
          accent: b.accent,
        });
        this.emit({ type: 'hit', side, uid: b.uid, x: ix, y: iy, kind: 'slam', heavy: true });
        this.hitstopFrames = Math.max(this.hitstopFrames, HITSTOP_35MS_FRAMES);
        {
          // The shockwave ring at the impact flips the nearest (2*half+1)^2 enemy tiles,
          // so its yield never drops as the target pocket shrinks.
          const radius=(half*Math.max(tw,th)+Math.min(tw,th)*.15*factor)*(this.arenaSurge?.kind==='double_impact'?1.25:1);
          this.shatterMinis(side,(x,y)=>Math.hypot(x-ix,y-iy)<=radius);
          t.claimCircle(ix,iy,radius,side);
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
        }
        break;
      }

      case 'vampire': {
        b.actionKind = 'slash';
        b.actionT = 0;
        b.actionDur = 0.26;
        this.addFx({ kind: 'scythe', x: ix, y: iy, angle: ang, side, life: 0.36, size: 1, color: b.color, accent: '#ff6b6b' });
        if (kit.hitCount % 3 === 0) kit.batCount++;
        this.spawnBat(b,kit.batCount);
        this.emit({ type: 'hit', side, uid: b.uid, x: ix, y: iy, kind: 'scythe' });
        break;
      }

      case 'sword': {
        kit.cleaveDepth = swordDepth(kit.hitCount);
        const depth = kit.cleaveDepth*factor;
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
        const cellSize=Math.max(tw,th),length=depth*cellSize;
        const halfWidth=cellSize*factor*(this.arenaSurge?.kind==='double_impact'?1.55:1.25);
        const candidates=CELLS.map((c,i)=>({i,along:(c.center.x-ix)*dx+(c.center.y-iy)*dy,across:Math.abs(-(c.center.x-ix)*dy+(c.center.y-iy)*dx)}))
          .filter(p=>p.along>=-cellSize*.5&&p.along<=length&&p.across<=halfWidth);
        candidates.sort((a,b)=>a.along-b.along||a.across-b.across);
        // Three-cell shoulder follows the deep central crescent, one hit per cell.
        for(const p of candidates)t.tryClaim(p.i,side);
        this.shatterMinis(side,(x,y)=>{const rx=x-ix,ry=y-iy;return rx*dx+ry*dy>=-cellSize*.5&&rx*dx+ry*dy<=length&&Math.abs(-rx*dy+ry*dx)<=halfWidth;});
        this.emit({ type: 'hit', side, uid: b.uid, x: ix, y: iy, kind: 'melee', heavy: depth >= 6 });
        break;
      }

      case 'laser': {
        const beams = (1 + Math.floor(kit.hitCount / 3))*factor;
        kit.laserShots++;
        const baseAng = ang;
        b.weaponAngle = baseAng;
        b.aimTimer = 0.4;
        b.actionKind = 'recoil';
        b.actionT = 0;
        b.actionDur = 0.24;
        const ox = ix;
        const oy = iy;
        this.addFx({ kind: 'beamCharge', x: ox, y: oy, angle: baseAng, side, life: 0.2, size: 1, color: '#f0abfc', accent: '#ffffff' });
        this.emit({ type: 'shoot', side, uid: b.uid, x: ox, y: oy, kind: 'laser', heavy: beams >= 4 });
        this.fireBeamVolley(b, ox, oy, baseAng, beams);
        break;
      }

      case 'clone': {
        t.claimNearestEnemy(ix, iy, 0, Math.max(1, b.megaStacks + 1)*factor, side);
        b.actionKind = 'pulse';
        b.actionT = 0;
        b.actionDur = 0.2;
        this.addFx({ kind: 'ring', x: ix, y: iy, side, life: 0.28, size: 0.9, color: b.color, accent: '#ffffff' });
        this.emit({ type: 'hit', side, uid: b.uid, x: ix, y: iy, kind: 'melee' });
        if (kit.hitCount === 1 || kit.hitCount % 2 === 0) this.splitColony(b,factor);
        break;
      }

      case 'shield': {
        const wave = kit.hitCount % 4 === 0;
        const perpX = -dy;
        const perpY = dx;
        // Uncapped phalanx width: every 4th hit widens the wall by a tile on each side.
        const span = wave ? (4+2*Math.floor(kit.hitCount/4))*factor : 0;
        b.actionKind='bash'; b.actionT=0; b.actionDur=wave?0.32:0.22;
        if(wave){
          const reach=span*Math.max(tw,th)/2*(this.arenaSurge?.kind==='double_impact'?1.25:1);
          const strip:number[]=[];
          // Each polygon intersects the flat wave at most once.
          for(let i=0;i<t.total;i++){
            const p=CELLS[i].center, rx=p.x-ix, ry=p.y-iy;
            if(Math.abs(rx*perpX+ry*perpY)<=reach && Math.abs(rx*dx+ry*dy)<=Math.max(tw,th)*0.75*factor && t.owners[i]!==side)strip.push(i);
          }
          strip.sort((a,b)=>Math.hypot(CELLS[a].center.x-ix,CELLS[a].center.y-iy)-Math.hypot(CELLS[b].center.x-ix,CELLS[b].center.y-iy));
          this.shatterMinis(side,(x,y)=>Math.abs((x-ix)*perpX+(y-iy)*perpY)<=reach&&Math.abs((x-ix)*dx+(y-iy)*dy)<=Math.max(tw,th)*.75*factor);
          for(const idx of strip.slice(0,span))t.tryClaim(idx,side,{armor:2});
        }else if(factor===2)t.claimNearestEnemy(ix,iy,2,factor,side,{armor:2});
        else t.tryClaim(_br*t.cols+_bc,side,{armor:2});
        if (wave) {
          this.addFx({
            kind: 'shieldWave',
            x: ix,
            y: iy,
            angle: ang,
            side,
            life: 0.46,
            size: 1,
            value: span,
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
        const radTiles = (2.1 + level * 0.35)*factor;
        this.infectArea(ix, iy, radTiles, side);
        t.tryClaim(_br*t.cols+_bc,side);
        t.addToxicPool(side, ix, iy, tw * 1.45*factor, 10);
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
        this.throwGlaive(b,ix,iy,glaiveCount(b.kit.boomCatches)*factor);
        this.emit({ type: 'hit', side, uid: b.uid, x: ix, y: iy, kind: 'melee' });
        break;
      }

      case 'dagger': {
        kit.flurry = daggerFlurry(kit.hitCount);
        const flurry = kit.flurry*factor;

        b.actionKind = 'flurry';
        b.actionT = 0;
        b.actionDur = 0.15;
        // Local connected flurry around the collision, not distant
        // unrelated frontline cells. Reach still grows without a cap.
        t.claimNearestEnemy(ix,iy,(2+Math.sqrt(kit.flurry))*factor,(2+kit.flurry)*factor,side);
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
        const rip = (3 + tier * 2)*factor;
        const fieldR = (2.4 + kit.hitCount * 0.18) * tw*factor;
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
        kit.wildRoll=1+Math.floor(this.rng.next()*rollMax(kit.hitCount));
        b.actionKind='pulse';b.actionT=0;b.actionDur=.3;
        this.addFx({kind:'ring',x:ix,y:iy,side,life:.35,size:2,color:b.color,accent:b.accent});
        t.claimNearestEnemy(ix, iy, 0, kit.wildRoll*factor, side);
        this.addFx({ kind: 'spark', x: ix, y: iy, angle: ang, side, life: 0.26, size: 1, color: b.color, accent: b.accent });
        this.emit({ type: 'hit', side, uid: b.uid, x: ix, y: iy, kind: 'melee' });
        break;
      }
    }
  }

  /* --------------------------- Power helpers ----------------------- */

  /** Continuous query against the short-lived visible beam, including a
   * swept summon crossing it between two simulation ticks. */
  private crossesBeam(side:number,x0:number,y0:number,x1:number,y1:number):boolean{
    for(const beam of this.beams){
      if(beam.side===side||beam.life<=0)continue;
      const dx=Math.cos(beam.angle),dy=Math.sin(beam.angle);
      const ax=(x0-beam.x)*dx+(y0-beam.y)*dy,ay=-(x0-beam.x)*dy+(y0-beam.y)*dx;
      const bx=(x1-beam.x)*dx+(y1-beam.y)*dy,by=-(x1-beam.x)*dy+(y1-beam.y)*dx;
      const radius=20;
      let enter=0,exit=1;
      for(const [a,b,min,max] of [[ax,bx,-radius,beam.range+radius],[ay,by,-radius,radius]]){
        const delta=b-a;
        if(Math.abs(delta)<1e-9){if(a<min||a>max){enter=2;break;}continue;}
        const lo=(min-a)/delta,hi=(max-a)/delta;
        enter=Math.max(enter,Math.min(lo,hi));exit=Math.min(exit,Math.max(lo,hi));
      }
      if(enter<=exit)return true;
    }
    return false;
  }

  private shatterMinis(side:number,hit:(x:number,y:number)=>boolean):void {
    for(const b of this.bodies)if(b.alive&&b.isMini&&b.side!==side&&hit(b.x,b.y))this.popBody(b);
    for(const s of this.summons)if(s.life>0&&s.kind==='bat'&&s.side!==side&&hit(s.x,s.y)){
      s.life=0;
      this.addFx({kind:'split',x:s.x,y:s.y,side:s.side,life:.25,size:.6,color:s.color,accent:'#fff'});
      this.emit({type:'mini_ko',side:s.side,x:s.x,y:s.y,kind:'bat'});
    }
  }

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
        if (t.owners[idx] === side || t.owners[idx] >= t.sideCount || t.locked[idx]) continue;
        const dx=CELLS[idx].center.x-wx;
        const dy=CELLS[idx].center.y-wy;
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

  private splitColony(primary: FighterBody, add=1, countSpawn=true): void {
    const side=primary.side,t=this.territory;
    if(!t.counts[side])return;
    if(countSpawn){primary.kit.cloneCount+=add;this.clonesSpawned+=add;}
    const living=this.bodies.filter(b=>b.alive&&b.side===side&&b.role==='clone');
    const real=Math.min(add,Math.max(0,CLONE_MERGE_LIMIT-living.length));
    for(let i=0;i<real;i++){
      const clone=this.spawnBody(side,'clone','clone',primary.x,primary.y);
      clone.x=clone.prevX=primary.x;clone.y=clone.prevY=primary.y;
      clone.color=primary.color;clone.accent=primary.accent;
      this.bodies.push(clone); living.push(clone);
    }
    const excess=add-real;
    if(excess>0 && living.length){
      const sorted=living.slice().sort((a,b)=>a.megaStacks-b.megaStacks);
      for(let i=0;i<sorted.length;i++){
        const n=Math.floor(excess/sorted.length)+(i<excess%sorted.length?1:0);
        if(!n)continue;
        const host=sorted[i];host.megaStacks+=n;
        host.sizeMult=1+Math.log1p(host.megaStacks)*.16;host.tierPulse=0.5;
      }
    }
    this.emit({type:'clone_spawn',side,uid:primary.uid,x:primary.x,y:primary.y,damage:primary.kit.cloneCount});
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
        if (t.owners[idx] === side || t.owners[idx] >= t.sideCount || t.locked[idx]) continue;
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
          if (t.owners[idx] !== side && t.owners[idx] < t.sideCount && !t.locked[idx]) cand.push(idx);
        }
      }
    }
    if (cand.length === 0) return null;
    const idx = cand[Math.floor(this.rng.next() * cand.length)];
    return {...CELLS[idx].center,idx};
  }

  /* ---------------------- Summon pool & merging -------------------- */

  private spawnSummon(init: Omit<Summon, 'uid'>): Summon {
    init.returnCredits??=0;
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
  private mergeIntoMega(side: number, kind: SummonKind, weight=1): Summon | null {
    let host: Summon | null = null;
    for (const s of this.summons) {
      if (s.kind !== kind || s.side !== side || s.life<=0) continue;
      if (!host || s.mega < host.mega) host = s;
    }
    if (!host) return null;
    host.mega += weight;
    host.life = Math.max(host.life, 3);
    return host;
  }

  private spawnBat(owner: FighterBody, count=1): void {
    const side = owner.side;
    count*=this.powerFactor(side);
    const visual=Math.min(count,Math.max(1,SQUADRON_MERGE_LIMIT-this.activeSummonsCount()));
    for(let v=0;v<visual;v++){
    const weight=Math.floor(count/visual)+(v<count%visual?1:0);
    const target = this.pickEnemyTileNear(owner.x, owner.y, side, 2.5, 7.5);
    if (!target) return;
    const dx = target.x - owner.x;
    const dy = target.y - owner.y;
    const len = Math.hypot(dx, dy) || 1;
    if (this.activeSummonsCount() >= SQUADRON_MERGE_LIMIT) {
      const mega = this.mergeIntoMega(side, 'bat',weight);
      if (mega) {
        this.addFx({ kind: 'spark', x: mega.x, y: mega.y, side, life: 0.22, size: 0.8, color: '#ef4444', accent: '#ffffff' });
        this.emit({ type: 'shoot', side, uid: owner.uid, x: owner.x, y: owner.y, kind: 'bat' });
        continue;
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
      mega: weight,
      color: owner.color,
      accent: owner.accent,
    });
    this.addFx({ kind: 'spark', x: owner.x, y: owner.y, angle: Math.atan2(dy, dx), side, life: 0.22, size: 0.8, color: '#ef4444', accent: '#ffffff' });
    this.emit({ type: 'shoot', side, uid: owner.uid, x: owner.x, y: owner.y, kind: 'bat' });
    }
  }

  /* ------------------------------ Bow ------------------------------ */

  private fireVolley(b: FighterBody): void {
    const t = this.territory;
    const kit = b.kit;
    const side = b.side;
    const arrows = arrowCount(kit.bounces)*this.powerFactor(side);
    const centroid = t.findEnemyCentroid(side);
    const baseAng = centroid.count > 0 ? Math.atan2(centroid.y - b.y, centroid.x - b.x) : b.heading;
    b.weaponAngle = baseAng;
    b.aimTimer = 0.35;
    const ox = b.x + Math.cos(baseAng) * (b.radius + 8);
    const oy = b.y + Math.sin(baseAng) * (b.radius + 8);
    const visual=Math.min(arrows,Math.max(1,SQUADRON_MERGE_LIMIT-this.activeSummonsCount()));
    for (let k = 0; k < visual; k++) {
      const weight=Math.floor(arrows/visual)+(k<arrows%visual?1:0);
      const ang = baseAng + (visual===1?0:(k/(visual-1)-0.5)*Math.min(1.7,0.1*(arrows-1)));
      const sp = 920;
      const targets=CELLS.map((p,i)=>({i,p:p.center})).filter(o=>t.owners[o.i]!==side&&!t.locked[o.i]);
      if(!targets.length)break;
      targets.sort((a,c)=>Math.abs(wrapAngle(Math.atan2(a.p.y-oy,a.p.x-ox)-ang))*220+Math.abs(Math.hypot(a.p.x-ox,a.p.y-oy)-480)-
        (Math.abs(wrapAngle(Math.atan2(c.p.y-oy,c.p.x-ox)-ang))*220+Math.abs(Math.hypot(c.p.x-ox,c.p.y-oy)-480)));
      const target=targets[Math.min(targets.length-1,k%Math.min(12,targets.length))];
      const aim=Math.atan2(target.p.y-oy,target.p.x-ox);
      if (this.activeSummonsCount() >= SQUADRON_MERGE_LIMIT) {
        const mega = this.mergeIntoMega(side, 'arrow',weight);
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
        tx: target.p.x,
        ty: target.p.y,
        vx: Math.cos(aim) * sp,
        vy: Math.sin(aim) * sp,
        speed: sp,
        t: 0,
        dur: 2.2,
        life: 2.2,
        state: 'out',
        angle: aim,
        spin: 0,
        targetIdx: target.i,
        tileTimer: 0,
        flips: 0,
        lastIdx: -1,
        hijacked: false,
        mega: weight,
        color: b.color,
        accent: b.accent,
      });
    }
    this.addFx({ kind: 'arrowFire', x: ox, y: oy, angle: baseAng, side, life: 0.24, size: arrows, color: '#f59e0b', accent: '#ffffff' });
    this.emit({ type: 'shoot', side, uid: b.uid, x: ox, y: oy, kind: 'arrow', damage: arrows });
  }

  /* --------------------------- Boomerang --------------------------- */

  private throwGlaive(b: FighterBody, tx: number, ty: number,count=1): void {
    const side = b.side;
    b.kit.fireTimer=0.72;
    const available=Math.min(count,Math.max(1,SQUADRON_MERGE_LIMIT-this.activeSummonsCount()));
    for(let k=0;k<available;k++){
    const weight=Math.floor(count/available)+(k<count%available?1:0);
    if(this.activeSummonsCount()>=SQUADRON_MERGE_LIMIT){
      const merged=this.mergeIntoMega(side,'glaive',weight);
      if(merged){merged.returnCredits=(merged.returnCredits??0)+(k===0?1:0);b.kit.boomGlaives+=weight;continue;}
    }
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
    b.kit.boomGlaives+=weight;
    b.weaponAngle = Math.atan2(dy, dx);
    b.aimTimer = 0.3;
    this.spawnSummon({
      kind: 'glaive',
      returnCredits:k===0?1:0,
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
      mega: weight,
      color:b.color,
      accent:b.accent,
    });
    this.emit({ type: 'shoot', side, uid: b.uid, x: b.x, y: b.y, kind: 'boomerang' });
    }
  }

  /* ------------------------------ Laser ---------------------------- */

  private fireBeamVolley(b: FighterBody, ox: number, oy: number, baseAng: number, beams: number): void {
    for(let k=0;k<beams;k++){
      const ang=baseAng+(beams===1?0:(k/(beams-1)-0.5)*Math.min(1.5,(beams-1)*0.13));
      const [dist]=this.rayToBound(ox,oy,ang);
      const ex=ox+Math.cos(ang)*dist, ey=oy+Math.sin(ang)*dist;
      this.shatterMinis(b.side,(x,y)=>{
        const rx=x-ox,ry=y-oy,d=rx*Math.cos(ang)+ry*Math.sin(ang);
        return d>=0&&d<=dist&&Math.abs(-rx*Math.sin(ang)+ry*Math.cos(ang))<=20;
      });
      this.territory.claimRay(ox,oy,ex,ey,b.side);
      this.beams.push({uid:this.nextBeamUid++,side:b.side,ownerUid:b.uid,x:ox,y:oy,angle:ang,width:13,range:dist,life:FLIP_TIME,maxLife:FLIP_TIME,color:b.color,accent:'#ffffff'});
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
      kit.poisonTimer = 1.2 / (1 + level * 0.35);
      this.contagionTick(b, level, t);
    }
  }

  private contagionTick(b: FighterBody, level: number, t: TerritoryGrid): void {
    const side = b.side;
    const infectedIdx: number[] = [];
    for (let i = 0; i < t.total; i++) {
      if (t.infected[i] === side+1 && t.owners[i] !== side && t.owners[i] < t.sideCount) infectedIdx.push(i);
    }
    if (infectedIdx.length === 0) return;
    // 1. Convert infected tiles (uncapped: the virus eats more cells as it levels).
    const flipCap = (3 + level * 3)*this.powerFactor(side);
    let flipped = 0;
    for (let k = 0; k < infectedIdx.length && flipped < flipCap; k++) {
      const idx = infectedIdx[k];
      if (this.rng.chance(0.62)) {
        if (t.tryClaim(idx, side) === 'flip') flipped++;
      }
    }
    // 2. Spread outward in rings (uncapped radius, O(tiles) BFS so huge levels stay fast).
    const rings = (1 + level)*this.powerFactor(side);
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
        for (const nidx of CELLS[idx].neighbors) {
          if (seen.has(nidx)) continue;
          if (t.owners[nidx] === side || t.owners[nidx] >= t.sideCount || t.locked[nidx]) continue;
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
      if (r <= 0 || m.kit.magnetTimer<=0) continue;
      for (const s of this.summons) {
        if (s.side === m.side || s.kind === 'orb'||s.life<=0) continue;
        const d = Math.hypot(s.x - m.x, s.y - m.y);
        if (d <= r * 1.15) this.hijackSummon(s, m);
      }
    }

    for (let i = this.summons.length - 1; i >= 0; i--) {
      const s = this.summons[i];
      const owner = this.bodies.find((b) => b.uid === s.ownerUid && b.alive) ?? null;
      if(s.life>0&&owner)switch (s.kind) {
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
      if(!owner)s.life=0;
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
    s.hijacked = true;s.returnCredits=0;
    s.color=magnet.color;s.accent=magnet.accent;
    magnet.kit.hijacks+=s.mega;
    this.addFx({ kind: 'hijack', x: s.x, y: s.y, side: magnet.side, life: 0.3, size: 1, color: '#38bdf8', accent: '#fca5a5' });
    this.emit({ type: 'reflect', side: magnet.side, otherSide: oldSide, uid: magnet.uid, x: s.x, y: s.y, kind: s.kind });
    if (s.kind === 'arrow') {
      const target=this.pickEnemyTileNear(s.x,s.y,magnet.side,1,8);
      if(target){
        s.tx=target.x;s.ty=target.y;s.targetIdx=target.idx;
        const ang=Math.atan2(s.ty-s.y,s.tx-s.x);
        s.vx=Math.cos(ang)*s.speed;s.vy=Math.sin(ang)*s.speed;s.angle=ang;s.life=Math.max(s.life,2.2);
      }else s.life=0;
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
      s.color = magnet.color;
      s.accent = magnet.accent;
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
      s.color = magnet.color;
      s.accent = magnet.accent;
    }
  }

  private updateBat(s: Summon, owner: FighterBody | null, dt: number, t: TerritoryGrid): void {
    s.t += dt;
    s.life -= dt;
    const u = clamp(s.t / s.dur, 0, 1);
    const e = 1 - (1 - u) * (1 - u);
    const px = (1 - e) * (1 - e) * s.sx + 2 * (1 - e) * e * s.cpx + e * e * s.tx;
    const py = (1 - e) * (1 - e) * s.sy + 2 * (1 - e) * e * s.cpy + e * e * s.ty;
    if(this.crossesBeam(s.side,s.x,s.y,px,py)){
      s.life=0;
      this.addFx({kind:'split',x:s.x,y:s.y,side:s.side,life:.25,size:.6,color:s.color,accent:'#fff'});
      this.emit({type:'mini_ko',side:s.side,x:s.x,y:s.y,kind:'bat'});
      return;
    }
    const pvx = px - s.x;
    const pvy = py - s.y;
    if (pvx !== 0 || pvy !== 0) s.angle = Math.atan2(pvy, pvx);
    s.x = px;
    s.y = py;
    s.spin += dt * 14;
    if (u < 1) return;
    // Bite: flip the target tile (armor absorbs it if present).
    const idx = s.targetIdx;
    const beforeBite=t.counts[s.side];
    t.tryClaim(idx, s.side);
    const {x:bx,y:by}=CELLS[idx].center;
    // A Mega bat carries the combined power of its merged squadron.
    if (s.mega > 1) {
      const before = t.counts[s.side];
      t.claimNearestEnemy(bx, by, 0, s.mega - 1, s.side);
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
    const bitten=t.counts[s.side]-beforeBite;
    if (bitten>0 && biteOwner) {
      this.hits[s.side] = (this.hits[s.side] ?? 0) + 1;
      const arch = this.effectiveArchetype(biteOwner);
      if (arch === 'vampire') {
        const old=biteOwner.kit.bitten;
        biteOwner.kit.bitten+=bitten;
        const add=Math.floor(biteOwner.kit.bitten/10)-Math.floor(old/10);
        if (add>0) {
          biteOwner.kit.batCount+=add; this.spawnBat(biteOwner,add);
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
    s.t+=dt;s.life-=dt;
    const dx=s.tx-s.x,dy=s.ty-s.y,d=Math.hypot(dx,dy);
    if(d>s.speed*dt){
      s.x+=dx/d*s.speed*dt;s.y+=dy/d*s.speed*dt;s.angle=Math.atan2(dy,dx);return;
    }
    s.x=s.tx;s.y=s.ty;s.life=0;
    // Each arrow is an airborne impact, never a painted path. Merged arrows
    // retain their exact impact count, distributed across distinct local spots.
    const start=cellAt(s.x,s.y);
    if(start<0)return;
    const candidates=[start,...CELLS[start].neighbors].filter(i=>t.owners[i]!==s.side&&!t.locked[i]);
    const used=new Set<number>();
    const impact=(i:number,weight:number)=>{
      if(used.has(i))return;
      const cluster=[i,...CELLS[i].neighbors].filter(n=>!used.has(n)&&t.owners[n]!==s.side&&!t.locked[n]);
      for(const n of cluster.slice(0,weight)){
        used.add(n);const r=t.tryClaim(n,s.side);
        if(r==='flip'){s.flips++;this.hits[s.side]=(this.hits[s.side]??0)+1;}
        if(r!=='none'){const p=CELLS[n].center;this.addFx({kind:'spark',x:p.x,y:p.y,side:s.side,life:.2,size:.7,color:s.color,accent:'#fff'});}
      }
    };
    if(candidates.length)impact(candidates[0],3);
    if(s.mega>1){
      const rest=CELLS.map((_,i)=>i).filter(i=>t.owners[i]!==s.side&&!t.locked[i]&&!used.has(i));
      // Interleave distant spots rather than creating a connected bridge.
      rest.sort((a,b)=>((a*73)%t.total)-((b*73)%t.total));
      let remaining=s.mega-1;
      for(const i of rest){if(remaining<=0)break;if(used.has(i))continue;impact(i,3);remaining--;}
    }
  }

  private updateGlaive(s: Summon, owner: FighterBody | null, dt: number, t: TerritoryGrid): void {
    s.t += dt;
    s.spin += dt * 22;
    if(s.state==='back'&&owner){s.tx=owner.x;s.ty=owner.y;}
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
      if(t.ownerAtPoint(s.x,s.y)>=0 && t.ownerAtPoint(s.x,s.y)!==s.side)t.claimNearestEnemy(s.x,s.y,0,s.mega,s.side);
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
    // Only a completed main-fighter volley grants one return credit.
    // Projectile multiplicity/mega weight never recursively grows power.
    if(!s.hijacked&&owner&&owner.role==='primary'&&this.effectiveArchetype(owner)==='boomerang'){
      owner.kit.boomCatches+=s.returnCredits??0;
      owner.kit.boomGlaives=Math.max(0,owner.kit.boomGlaives-s.mega);
      this.addFx({kind:'glaiveCatch',x:owner.x,y:owner.y,side:s.side,life:.28,size:1,color:'#fbbf24',accent:'#fff'});
      this.emit({type:'ricochet',side:s.side,uid:owner.uid,x:owner.x,y:owner.y,kind:'glaive'});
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
      winnerSide: this.winnerSide,
      winnerId: wb?.defId ?? '',
      finishReason:this.finishReason,
      winnerName: wb?.name ?? '',
      loserId: lb?.defId ?? '',
      loserName: lb?.name ?? '',
      hits: [this.hits[0] ?? 0, this.hits[1] ?? 0],
      firstHitSide: this.firstHitSide,
      firstHitTime: this.firstHitTime,
      firstHitName: this.firstHitName,
      firstHitScaleLabel: this.firstHitScaleLabel,
      overtimeTriggered: this.sawOvertime,
      overtimeTime: this.sawOvertime ? DIRECTOR.OVERTIME_SECONDS : null,
      crateWinnerSide: null,
      crateWinAuto: false,
      crateWinBoth: false,
      crateBuff: null,
      crateSpawnTime: null,
      suddenDeath: this.sawSuddenDeath,
      suddenDeathTime: this.sawSuddenDeath ? DIRECTOR.SUDDEN_DEATH_SECONDS : null,
      damageScale: this.escalation.damageScale,
      finalTerritoryPct: this.defs.map((_,i)=>pct(i)),
      lowestTerritoryPct: this.defs.map((_,i)=>this.lowestPct[i]??100),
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
      swaps: this.swapCount,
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
