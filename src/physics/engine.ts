import { P } from '../theme/palette';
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
import { Rng, ShuffleBag, clamp, hashSeed } from './rng';
import { createSteeringState, type SteeringState } from './steering';
import { Chains,nearestFront,bfs } from '../sim/geometricMath';
import { attack,advanceChains,volley,autonomousShot } from '../sim/attacks';
import { TerritoryGrid, type ClaimOpts } from './territory';
import { CELLS, cellAt, traceCells, type CellEdge, setArenaGrid} from './boardGeometry';

/* ------------------------------------------------------------------ */
/* Limits & constants                                                  */
/* ------------------------------------------------------------------ */

export const MIN_SPEED = 240;
/** Legacy offline balance-script comparison reference; never used by physics. */
export const MAX_SPEED = 720;
export const WALL_RESTITUTION = 1.0;
export const DOUBLE_INTERVAL_SECONDS = 5.0;
export const WIN_TERRITORY_PCT = 100.0;
/** Above this many active summons per fighter, new units merge into Mega units (power stays uncapped). */
export const MAX_POOL = 512;
export const SQUADRON_MERGE_LIMIT = MAX_POOL;
/** Fixed clone pool boundary; never merge/hide below the pool ceiling. */
export const CLONE_MERGE_LIMIT = MAX_POOL;
/** Fixed pooled capacity; never early-merge or hide live projectiles. */
export const PER_FIGHTER_PROJECTILES = MAX_POOL;
export const MAX_LIVE_PROJECTILES = MAX_POOL;
/** Rebound angle from the wall normal stays inside 38deg..58deg. */
export const REBOUND_MIN_DEG = 38;
export const REBOUND_MAX_DEG = 58;

/** True Knockout: the match ended without Final Count and the defeated primary
 * has 0 tiles left on the board. Final Count and core-wipe wins return false. */
export function isKnockoutFinish(e: MatchEngine): boolean {
  if (!e.finished || e.finishReason === 'count' || e.winnerSide === null) return false;
  const loser = e.loserBody?.side;
  return loser !== undefined && e.territory.counts[loser] === 0;
}
/** Minimum |vx| and |vy| share of total speed after every bounce (anti-flat drift). */
export const MIN_AXIS_FLOOR = .34;
/** Sub-step length as a fraction of the smaller tile edge. */
export const SUBSTEP_TILE = .35;
/** Crisp readable launch speed band for every fighter (~250-270 px/s). */
export const BASE_LAUNCH_SPEED = 260;
/** Progressive additive speed ramp. Starts at t = 22.0s (+3 px/s²), then
 * steps up sharply after 0:30 (+5), 1:00 (+5) and 1:20 (+2). Uncapped. */
export const SPEED_RAMP_START = 22.0;
export const SPEED_RAMP_PER_SECOND = 3.0;
/** Non-stacking 2× speed burst refreshed on physical impact or attack.
 * Holds full 2× for the first 0.38s, then eases back to 1× by 0.68s. */
export const IMPACT_SPEED_MULTIPLIER = 2;
export const IMPACT_BURST_SECONDS = .68;
const IMPACT_RECOVERY_SECONDS = .30;
export const LAVA_STEP_SECONDS = 8;
export const LAVA_STEP_PX = 24;
export const LAVA_STEP_CAP = 220;
export const WEAPON_SWAP_SECONDS = 10;
export const PILLAR_SPEED_MULT = 1.85;
export const MAX_FRAMES = 10800; // legacy caller safety timeout; normal matches finish by ~114.4s
export const FINAL_COUNT_SECONDS = 3.0;
export const FINAL_RUSH_MULTIPLIER = 1.7;

export const SURGE_SEQUENCE = ['hyper_speed','double_impact','frontline_orb','meteor_burst','shockwave_bounce'] as const;
export type ArenaSurgeKind = typeof SURGE_SEQUENCE[number];
export const SURGE_LABELS:Record<ArenaSurgeKind,string> = {
  hyper_speed:'HYPER SPEED',double_impact:'DOUBLE IMPACT',frontline_orb:'FRONTLINE ORB',meteor_burst:'METEOR BURST',shockwave_bounce:'SHOCKWAVE BOUNCE',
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
const swordDepth = (hits: number) => 4 + 3 * Math.floor(hits / 2);
const arrowCount = (hits: number) => 2 + Math.floor(hits / 2);
const glaiveCount = (returns: number) => 2 + Math.floor(returns / 2);
const daggerFlurry = (hits: number) => 2 + Math.floor(hits * .85);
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
  wildLabel: string;
  wildBadgeT: number;
  beamWidth: number;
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
  /** Seconds since this fighter last touched an enemy border or clashed. */
  ownTerritoryAge: number;
  /** Incremented per outer/friendly wall bounce (stress-test metric). */
  wallHits: number;
  /** Incremented per enemy-border hit / clash (stress-test metric). */
  borderHits: number;
  actionKind: string;
  actionT: number;
  actionDur: number;
  trail: Array<{ x: number; y: number; t: number }>;
  hp: number;
  maxHp: number;
  shield: number;
  baseSpeed: number;
  physicalHits:number;
  impactBurstUntil: number;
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
  | 'morph'
  | 'clashStar'
  | 'meteorBurst'
  | 'dominoPop'
  | 'savedRipple'
  | 'evoRing'
  | 'imprint'
  | 'hijackSnap';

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
  | 'repel'
  | 'heal'
  | 'dot'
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
  finalRush?: boolean;
  powerTierReached: number;
  maxMultiplier: number;
  powerTilesClaimed: [number, number];
  comebackWinner: boolean;
  lowestHp: [number, number];
  lowHpSeen: [boolean, boolean];
  lowHpRecovered: [boolean, boolean];
  sub15ComebackSides: [boolean, boolean];
  wallSlams: [number, number];
  /** Outer/friendly wall bounces per side (primary fighter). */
  wallHits: number[];
  /** Enemy-border hits + clashes per side (primary fighter). */
  borderHits: number[];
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
    wildLabel: '',
    wildBadgeT: 0,
    beamWidth: def.tuning.beamWidth ?? 5,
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
  finished = false;
  timedOut = false;
  winnerSide: number | null = null;
  winnerBody: FighterBody | null = null;
  readonly countLosers:FighterBody[]=[];
  loserBody: FighterBody | null = null;

  sideCount: number;
  private events: EngineEvent[] = [];
  private collectEvents: boolean;
  private maxFrames: number;
  private nextUid = 1;
  private nextEventId = 1;
  private nextFxUid = 1;
  private nextSummonUid = 1;
  readonly chains=new Chains();
  chainStep=0;
  private hits: number[] = [0, 0, 0, 0];
  private lowestPct: number[] = [100, 100, 100, 100];
  private firstHitSide: number | null = null;
  private firstHitTime: number | null = null;
  private firstHitName = '';
  private firstHitScaleLabel = '';
  private clonesSpawned = 0;
  private maxSpeedSeen = 0;
  private minSpeedSeen = Infinity;
  private sawOvertime = false;
  private sawSuddenDeath = false;
  private sweepFrames = 0;
  arenaSurge:ArenaSurgeState|null=null;
  surgeWarning:ArenaSurgeState|null=null;
  frontlineOrb:FrontlineOrb|null=null;
  overdriveSide:number|null=null;
  overdriveUntil=0;
  private nextSurge=ARENA_SURGE.INTERVAL;
  /** 1-based ordinal of the latest started Chaos Surge (0 before the first). */
  surgeOrdinal=0;
  private readonly surgeRng:Rng;
  private readonly surgeBag:ShuffleBag<ArenaSurgeKind>;
  private wildBag:number[]=[];
  private wildLowStreak=0;
  private readonly clashCooldown=new Map<number,number>();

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
    setArenaGrid(2 + (opts.third ? 1 : 0) + (opts.fourth ? 1 : 0));
    this.seed = seed >>> 0;
    this.chaos = chaos;
    this.collectEvents = opts.collectEvents ?? false;
    this.maxFrames = opts.maxFrames ?? MAX_FRAMES;
    this.rng = new Rng(this.seed);
    this.surgeRng = new Rng(this.seed ^ 0x35ca05);
    this.surgeBag = new ShuffleBag<ArenaSurgeKind>(SURGE_SEQUENCE, this.surgeRng);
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
    // Normalize the starter stat into the 250-270 px/s launch band (no doubling).
    const launchSpeed=BASE_LAUNCH_SPEED+clamp((def.baseSpeed-420)*.0625,-10,10);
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
      radius: role === 'clone' ? def.radius * 0.20 : def.radius,
      angle: ang,
      weaponAngle: ang,
      aimTimer: 0,
      borderCooldown: 0,
      snapBoost: 0,
      ownTerritoryAge: 0,
      wallHits: 0,
      borderHits: 0,
      actionKind: '',
      actionT: 0,
      actionDur: 0,
      trail: [],
      hp: def.hp,
      maxHp: def.hp,
      shield: 0,
      baseSpeed: launchSpeed,
      physicalHits:0, impactBurstUntil: -1,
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
    return this.bodies[side];
  }

  /** Live archetype of a side's primary fighter (Wildcard morphs over time). */
  liveArchetype(side: number): Archetype {
    const b = this.getPrimary(side);
    return b ? this.effectiveArchetype(b) : 'sword';
  }

  private primaryOf(side: number): FighterBody | null {
    const p=this.bodies[side];return p?.alive?p:null;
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
        core = `GLAIVES ${glaiveCount(kit.hitCount)}`;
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
    if(part.kind==='imprint'){let count=0,old=-1;for(let i=0;i<this.fx.length;i++)if(this.fx[i].kind==='imprint'){if(old<0)old=i;count++;}if(count>=16&&old>=0){const prev=this.fx[old];this.fx[old]=this.fx[this.fx.length-1];this.fx.pop();this.fxPool.push(prev);}}
    if(part.kind==='spark'){
      let count=0,old=-1;
      for(let i=0;i<this.fx.length;i++)if(this.fx[i].kind==='spark'){if(old<0)old=i;if(++count>=2)break;}
      if(count>=2&&old>=0){const prev=this.fx[old];this.fx[old]=this.fx[this.fx.length-1];this.fx.pop();this.fxPool.push(prev);}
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
    f.color = part.color ?? P.WARM_PAPER;
    f.accent = part.accent ?? P.WARM_PAPER;
    this.fx.push(f);
    if (this.fx.length > 60) {
      const old = this.fx.shift()!;
      this.fxPool.push(old);
    }
  }

  /** Public FX hook for attack patterns simulated outside the engine file. */
  spawnFx(part: Partial<EngineFx> & { kind: FxKind; x: number; y: number }): void { this.addFx(part); }

  private updateArenaSurge():void {
    const eps=1e-7;
    if(this.overdriveSide!==null&&this.time>=this.overdriveUntil-eps){
      this.overdriveSide=null;this.overdriveUntil=0;
    }
    if(this.arenaSurge&&this.time>=this.arenaSurge.end-eps){
      if(this.frontlineOrb){
        const o=this.frontlineOrb;
        this.addFx({kind:'ring',x:o.x,y:o.y,side:0,life:.3,size:1.4,color:P.MOON_CREAM,accent:P.WARM_PAPER});
        this.emit({type:'surge_orb_pop',x:o.x,y:o.y});this.frontlineOrb=null;
      }
      this.emit({type:'surge_end',value:this.arenaSurge.kind});
      this.arenaSurge=null;
    }
    if(this.nextSurge>=DIRECTOR.SUDDEN_DEATH_SECONDS)return;
    // Shuffle-bag deck: every surge type appears once in random order before any repeats.
    if(!this.surgeWarning&&this.time>=this.nextSurge-ARENA_SURGE.WARNING-eps&&this.time<this.nextSurge-eps){
      const kind=this.surgeBag.draw();
      this.surgeWarning={kind,start:this.nextSurge,end:this.nextSurge+ARENA_SURGE.DURATION};
      this.emit({type:'surge_warning',value:kind});
    }
    if(this.time>=this.nextSurge-eps){
      const kind=this.surgeWarning?.kind??this.surgeBag.draw();
      const start=this.nextSurge;this.arenaSurge={kind,start,end:start+ARENA_SURGE.DURATION};
      this.surgeOrdinal++;
      this.surgeWarning=null;this.nextSurge+=ARENA_SURGE.INTERVAL;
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
    this.addFx({kind:'ring',x:orb.x,y:orb.y,side,life:.45,size:2,color:P.GOLD,accent:P.WARM_PAPER});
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
    if(this.arenaSurge?.kind==='meteor_burst'&&b.role==='primary'&&this.time>=b.borderCooldown){
      // A localized extra capture blast on each real border strike, never
      // a purely cosmetic surge or an extra scaling credit per captured tile.
      t.claimCircle(ix,iy,unit*1.45,b.side);
      this.addFx({kind:'meteorBurst',x:ix,y:iy,side:b.side,life:.46,size:1.5,color:b.color,accent:P.GOLD});
      this.emit({type:'surge_shockwave',side:b.side,uid:b.uid,x:ix,y:iy});
    }
    if(this.arenaSurge?.kind==='shockwave_bounce'){
      const radius=unit*2.15;
      this.addFx({kind:'ring',x:ix,y:iy,side:b.side,life:.34,size:2.2,color:P.WARM_PAPER,accent:b.color});
      this.shatterMinis(b.side,(x,y)=>Math.hypot(x-ix,y-iy)<=radius);
      for(const enemy of this.bodies){
        if(!enemy.alive||enemy.role!=='primary'||enemy.side===b.side||Math.hypot(enemy.x-ix,enemy.y-iy)>radius||this.recoilPaths.has(enemy.uid))continue;
        this.recoilRequests.set(enemy.uid,{x:ix,y:iy,side:b.side});
      }
      this.emit({type:'surge_shockwave',side:b.side,uid:b.uid,x:ix,y:iy});
    }
  }

  private updateArenaBoost(b:FighterBody,dt:number):void {
    const target=this.arenaSurge?.kind==='hyper_speed'?2:this.overdriveSide===b.side&&this.time<this.overdriveUntil-1e-7?1.8:1;
    // Start immediately, then ease back to the unmodified base speed.
    b.arenaBoost=target!==1?target:b.arenaBoost+clamp(1-b.arenaBoost,-dt*.85/ARENA_SURGE.FADE,dt*.85/ARENA_SURGE.FADE);
  }

  /** FINAL COUNT hyper-rush: all remaining fighters run at ~1.7x while the 3-2-1 runs. */
  finalRushActive():boolean { return this.finalCountStarted!==null && !this.finished; }
  powerFactor(_side:number):number { return this.finalRushActive()?FINAL_RUSH_MULTIPLIER:1; }
  /** Physical impact kicks the current speed into double gear. Repeated
   * hits refresh the burst, not its multiplier; uncapped power is unchanged. */
  impactMultiplier(b:FighterBody):number {
    const left=b.impactBurstUntil-this.time;
    if(left<=0)return 1;
    // Full 2× while more than IMPACT_RECOVERY_SECONDS remain, then linear ease.
    return 1+(IMPACT_SPEED_MULTIPLIER-1)*Math.min(1,left/IMPACT_RECOVERY_SECONDS);
  }
  private triggerImpact(b:FighterBody,physical=false):void {
    // Dispatching a power on the same contact refreshes the burst only.
    // Square-root accumulation avoids exponential acceleration in narrow lanes.
    if(physical && b.role==='primary'){
      const n=b.physicalHits++;
      b.baseSpeed+=4.2/(Math.sqrt(1+(n+1)/20)+Math.sqrt(1+n/20));
    }
    b.impactBurstUntil=this.time+IMPACT_BURST_SECONDS;
  }
  movementSpeed(b:FighterBody):number {return b.baseSpeed*this.powerFactor(b.side)*b.arenaBoost*this.impactMultiplier(b);}
  /* Low-territory clutch overdrive removed: no 6s bailout and no replacement. */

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
    this.time += DT;
    this.frame++;
    // Progressive additive speed ramp: +3 px/s² from t = 22s, then steeper
    // ledger steps after 0:30 (+5), 1:00 (+5) and 1:20 (+2). No upper cap.
    if (this.time > SPEED_RAMP_START) {
      const rampDt = Math.min(DT, this.time - SPEED_RAMP_START);
      const ramp = SPEED_RAMP_PER_SECOND + (this.time > 30 ? 5 : 0) + (this.time > 60 ? 5 : 0) + (this.time > 80 ? 2 : 0);
      for (const b of this.bodies) if (b.alive) b.baseSpeed += ramp * rampDt;
    }
    const dt = DT;
    const t = this.territory;
    t.time = this.time;
    t.flipsThisStep = 0;
    if (this.finalCountStarted !== null) {
      // FINAL COUNT: combat stays 100% live for 3.0s at hyper-rush speed with 3-2-1 beats.
      const age = this.time - this.finalCountStarted;
      const next = Math.max(0, 3 - Math.floor(age + 1e-7));
      if (next !== this.countdown) {
        this.countdown = next;
        if(next>0)this.emit({type:'final_countdown',value:String(next)});
        else { this.finalReveal=true; this.emit({type:'final_count'}); }
      }
      if(age>=FINAL_COUNT_SECONDS-1e-7){this.finishByCount();return;}
    }
    this.updateArenaSurge();
    if (this.sideCount===2 && !t.lockActive && this.time >= DIRECTOR.OVERTIME_SECONDS - 1e-7) {
      t.enableLock(this.time);
      this.escalation.overtimeTriggered = true; this.escalation.overtimeTime=DIRECTOR.OVERTIME_SECONDS;
      this.emit({type:'lock_start'});
    }

    if(this.chaos==='weapon_swap' && this.time>=this.nextSwap-1e-7){
      this.swapWeapons();this.nextSwap+=WEAPON_SWAP_SECONDS;
    }
    // Snapshot so a newly spawned clone first moves next tick.
    for(let i=0,count=this.bodies.length;i<count;i++){
      const b=this.bodies[i];
      this.updateBody(b,dt);
      this.flushPendingClaims();
      if(this.checkCoreEnd())return;
    }
    this.resolveClashes();

    this.chainStep=0;
    advanceChains(this,dt,(side,hit)=>this.shatterMinis(side,hit));
    this.flushPendingClaims();
    if(this.checkCoreEnd())return;

    // Summons (bats, glaives, arrows, orbs) + magnet hijack fields.
    this.updateSummons(dt);
    this.updateToxicPools(dt);
    this.flushPendingClaims();
    if(this.checkCoreEnd())return;
    this.updateSupplyCuts();
    this.flushPendingClaims();
    if(this.checkCoreEnd())return;

    // Beams + FX + tile flip timers.
    this.updateBeams(dt);
    this.updateFx(dt);
    this.capProjectiles();
    this.territory.step(this.time, this.rng, 0);

    // No relocation: a captured occupied pocket is handled at the claim site.
    for(let ck=t.armorCracks.length-1;ck>=0;ck--){
      const idx=t.armorCracks[ck];t.armorCracks[ck]=t.armorCracks[t.armorCracks.length-1];t.armorCracks.pop();
      const p=CELLS[idx].center;
      this.addFx({kind:'spark',x:p.x,y:p.y,side:t.owners[idx],life:.23,size:1.1,color:P.LIGHT_AQUA,accent:P.WARM_PAPER});
    }
    const shrinkLocked = t.updateShrink(this.time);
    const locked = t.updateLocks(this.time,idx=>this.canLock(idx));
    if(shrinkLocked)this.emit({type:'cell_lock',damage:shrinkLocked});
    if(locked)this.emit({type:'cell_lock',damage:locked});
    if(t.flipsThisStep)this.emit({type:'cell_flip',damage:t.flipsThisStep,value:String(this.chainStep)});
    for(let s=0;s<this.sideCount;s++)this.cellSeconds[s]+=t.counts[s]*dt;
    this.scoredTime+=dt;
    while(this.ripples.length && this.time-this.ripples[0].t>0.3)this.ripples.shift();

    // Track lowest territory and telemetry.
    for (let s = 0; s < this.sideCount; s++) {
      this.lowestPct[s] = Math.min(this.lowestPct[s] ?? 100, this.territory.pct(s));
    }
    if (this.escalation.overtimeTriggered) this.sawOvertime = true;
    if (this.escalation.suddenDeath) this.sawSuddenDeath = true;

    this.checkEnd();
    if(!this.finished){
      for(let i=this.bodies.length-1;i>=0;i--)if(this.bodies[i].isMini&&!this.bodies[i].alive){
        this.bodies[i]=this.bodies[this.bodies.length-1];this.bodies.pop();
      }
    }
  }

  private checkEnd(): void {
    if (this.finished) return;
    let aliveCount=0,lastAlive=0;
    for(let s=0;s<this.sideCount;s++)if(this.primaryOf(s)!==null){aliveCount++;lastAlive=s;}
    if (aliveCount <= 1) {
      this.finishReason = 'conquest';
      this.finishMatch(lastAlive, false);
      return;
    }
    if (this.finalCountStarted===null && (this.time >= DIRECTOR.SUDDEN_DEATH_SECONDS - 1e-7 || this.frame >= this.maxFrames)) {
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
    candidates.sort((a,b)=>counts[b]-counts[a] || avg[b]-avg[a] || ((a+this.seed)%this.sideCount)-((b+this.seed)%this.sideCount));
    this.finishReason='count';
    this.finishMatch(candidates[0],true);
  }

  private finishMatch(winnerSide: number, timedOut: boolean): void {
    if (this.finished) return;
    const t = this.territory;
    this.finished = true;this.chains.clear();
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
          if(timedOut)this.countLosers.push(b);
          this.addFx({ kind: 'split', x: b.x, y: b.y, side: b.side, life: 0.5, size: 2.2, color: b.color, accent: P.WARM_PAPER });
          this.addFx({ kind: 'ring', x: b.x, y: b.y, side: b.side, life: 0.55, size: 2.6, color: P.WARM_PAPER, accent: b.accent });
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
    let surviving=-1;
    for(let i=0;i<this.sideCount;i++)if(this.bodies[i].alive){
      if(surviving>=0)return false;
      surviving=i;
    }
    this.finishReason='conquest';
    this.finishMatch(Math.max(0,surviving),false);
    return true;
  }

  /** Early-game pacing: no fighter is wiped out before 20s. A doomed primary
   * re-anchors on a fresh paper foothold near its position (once per 2s). */
  private paperAnchor(b:FighterBody):boolean {
    if(this.time>=20)return false;
    const t=this.territory,side=b.side;
    let startIdx=cellAt(b.x,b.y);
    if(startIdx<0){const col=clamp(Math.floor((b.x-ARENA.x)/t.tileW),0,t.cols-1),row=clamp(Math.floor((b.y-ARENA.y)/t.tileH),0,t.rows-1);startIdx=row*t.cols+col;}
    const pick:number[]=[],seen=new Set<number>([startIdx]),q=[startIdx];
    while(q.length&&pick.length<6){
      const cur=q.shift()!;
      if(!t.locked[cur])pick.push(cur);
      for(const n of CELLS[cur].neighbors)if(!seen.has(n)){seen.add(n);q.push(n);}
    }
    if(!pick.length)return false;
    let sx=0,sy=0,claimed=0;
    const prevResolving=this.resolvingClaim;
    this.resolvingClaim=true;
    for(const idx of pick){
      const r=t.tryClaim(idx,side,{ignoreArmor:true});
      if(r==='flip')claimed++;
      sx+=CELLS[idx].center.x;sy+=CELLS[idx].center.y;
    }
    this.resolvingClaim=prevResolving;
    if(claimed===0)return false;
    b.x=sx/pick.length;b.y=sy/pick.length;
    b.heading=Math.atan2(ARENA.y+ARENA.h/2-b.y,ARENA.x+ARENA.w/2-b.x);
    const c=CELLS[pick[0]].center;
    this.addFx({kind:'savedRipple',x:c.x,y:c.y,side,life:.22,size:2.2,color:P.WARM_PAPER,accent:P.GOLD});
    this.addFx({kind:'ring',x:b.x,y:b.y,side,life:.35,size:1.6,color:b.color,accent:P.WARM_PAPER});
    return true;
  }

  private popBody(b:FighterBody):void {
    if(!b.alive)return;
    if(b.role==='primary'&&this.paperAnchor(b))return;
    b.alive=false;
    this.addFx({kind:'split',x:b.x,y:b.y,side:b.side,life:.38,size:b.isMini?.65:2.2,color:b.color,accent:P.WARM_PAPER});
    this.addFx({kind:'ring',x:b.x,y:b.y,side:b.side,life:.35,size:b.isMini?.55:2.1,color:P.WARM_PAPER,accent:b.accent});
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
            core.flashFrames=15;core.snapBoost=.25;
            this.addFx({kind:'spark',x:core.x,y:core.y,side:core.side,life:.25,size:1.6,color:P.WARM_PAPER,accent:core.color});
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
    this.cutsDirty=true;
    // A single restored seam tile must cancel the fuse immediately, even
    // when another attack severs it again later in the same physics tick.
    const t=this.territory,core=this.primaryOf(side);
    if(this.frontlineOrb?.cells.includes(idx))this.collectFrontlineOrb(side);
    if(core&&CELLS[idx].neighbors.some(n=>t.owners[n]===side&&t.cutKind[n])){
      const main=t.pocket(cellAt(core.x,core.y),side);
      if(main.has(idx)){
        let saved=0;
        for(const n of main)if(t.cutKind[n]){if(t.cutKind[n]===2){saved++;}t.clearCut(n);}
        if(saved){
          // White-gold SAVED pulse ripple rushing across the rescued tiles.
          this.addFx({kind:'savedRipple',x:CELLS[idx].center.x,y:CELLS[idx].center.y,side,life:.22,size:2.4,value:saved,color:P.WARM_PAPER,accent:P.GOLD});
          this.emit({type:'supply_reconnect',side,damage:saved,x:CELLS[idx].center.x,y:CELLS[idx].center.y});
        }
      }
    }
    for(const b of this.bodies){
      if(!b.alive||b.side!==prev||cellAt(b.x,b.y)!==idx)continue;
      this.popBody(b);
      if(b.role==='primary'&&!b.alive){
        this.eliminatedBy.set(prev,side);
        for(const other of this.bodies)if(other.side===prev&&other.alive)this.popBody(other);
        for(const s of this.summons)if(s.side===prev)s.life=0;
      }
    }
  }

  private cutsDirty=true;
  private nextCut=Infinity;
  private updateSupplyCuts():void {
    // Connectivity can only change on an ownership mutation. Wake up at
    // the earliest pending domino deadline even when no shots are fired.
    if(!this.cutsDirty&&this.time+1e-7<this.nextCut)return;
    this.cutsDirty=false;this.nextCut=Infinity;
    const t=this.territory;
    const flips:Array<{idx:number;side:number;prev:number}>=[];
    for(let side=0;side<this.sideCount;side++){
      const core=this.primaryOf(side);
      const main=core?t.pocket(cellAt(core.x,core.y),side):new Set<number>();
      const visited=new Set(main);
      let saved=0;
      for(const i of main)if(t.cutKind[i]){
        if(t.cutKind[i]===2)saved++;
        t.clearCut(i);
      }
      if(saved&&core){
        this.addFx({kind:'savedRipple',x:core.x,y:core.y,side,life:.22,size:2.4,value:saved,color:P.WARM_PAPER,accent:P.GOLD});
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
          this.nextCut=Math.min(this.nextCut,t.cutDue[i]);
          if(this.time+1e-7>=t.cutDue[i])flips.push({idx:i,side:cutter,prev:side});
        }
      }
    }
    const totals=new Map<string,number>();
    let dominoStep=0;
    for(const f of flips){
      if(t.owners[f.idx]!==f.prev||t.locked[f.idx])continue;
      if(t.tryClaim(f.idx,f.side,{ignoreArmor:true})!=='flip')continue;
      const p=CELLS[f.idx].center;
      this.addFx({kind:'split',x:p.x,y:p.y,side:f.side,life:.24,size:.46,color:this.sideColors[f.side],accent:P.WARM_PAPER});
      // Staggered domino wave pop with rising pitch (value carries the step index).
      this.addFx({kind:'dominoPop',x:p.x,y:p.y,side:f.side,life:.4,size:1,value:dominoStep++,color:this.sideColors[f.side],accent:P.WARM_PAPER});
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
      this.addFx({kind:'ring',x:b.x,y:b.y,side:b.side,life:.5,size:2,color:P.WARM_PAPER,accent:b.color});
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
    if(b.isMini){
      const a=nearestFront(t,b,b.side,true),dist=Math.max(t.tileW,Math.hypot(target.x-b.x,target.y-b.y));
      target={x:target.x*.65+(b.x+Math.cos(a)*dist)*.35,y:target.y*.65+(b.y+Math.sin(a)*dist)*.35};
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
    if(b.role==='primary')b.ownTerritoryAge+=dt;
    if(b.actionDur>0 && (b.actionT+=dt)>=b.actionDur){b.actionDur=0;b.actionKind='';}
    this.updateArenaBoost(b,dt);
    b.surgeActive=this.finalRushActive()||this.arenaSurge?.kind==='hyper_speed'||(this.overdriveSide===b.side&&this.time<this.overdriveUntil-1e-7);
    b.surge+=clamp((b.surgeActive?1:0)-b.surge,-dt*6,dt*8);
    if(this.advanceRecoil(b,dt))return;
    const kit=b.kit;
    kit.fireTimer-=dt; kit.magnetTimer=Math.max(0,kit.magnetTimer-dt);kit.wildBadgeT=Math.max(0,kit.wildBadgeT-dt);
    if(b.role==='primary'&&this.time>.35&&!this.finished)this.updateAutonomousAttack(b,dt);
    const t=this.territory, st=b.steering;
    // Gently retarget outside rebound boost. A reflected heading stays straight
    // for the burst rather than immediately steering into the same wall.
    st.timer-=dt;
    if(st.timer<=0)this.pickTarget(b);
    // A reflected wall rebound commits to a straight burst toward enemy
    // territory. Only fall back to AI steering if that straight line would
    // immediately clip an impassable (locked) face, so a fighter can never
    // get pinned in a corner with a stale heading.
    if(b.snapBoost===0||this.lineBlocked(b)){
      const desired=Math.atan2(st.targetY-b.y,st.targetX-b.x);
      const turn=b.isMini?4.2:b.emblem==='dagger'?3.2:b.emblem==='hammer'?1.25:b.emblem==='shield'?2.5:b.emblem==='bow'?1.15:2.1;
      b.heading=wrapAngle(b.heading+clamp(wrapAngle(desired-b.heading),-turn*dt,turn*dt));
    }
    let speed=this.movementSpeed(b);
    let remaining=dt;
    while(remaining>1e-7&&b.alive){
      const sub=Math.min(remaining,Math.min(t.tileW,t.tileH)*SUBSTEP_TILE/speed);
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
      const genuine=dot>1e-6&&(hit?.u??0)>1e-5;
      b.heading=inward+Math.sign(delta||1)*clamp(Math.abs(delta),REBOUND_MIN_DEG*Math.PI/180,REBOUND_MAX_DEG*Math.PI/180);
      // 45deg corner bevels: corner hits always deflect cleanly back into the board.
      if(genuine){
        const cw=Math.max(t.tileW,t.tileH)*1.35;
        const nearL=b.x-ARENA.x<cw,nearR=ARENA.x+ARENA.w-b.x<cw;
        const nearT=b.y-ARENA.y<cw,nearB=ARENA.y+ARENA.h-b.y<cw;
        if((nearL||nearR)&&(nearT||nearB))b.heading=Math.atan2(nearT?1:-1,nearL?1:-1);
      }
      // Enforce both a minimum X and Y velocity floor after every bounce.
      b.heading=this.enforceAxisFloors(b.heading);
      // A real physical rebound kicks into double-speed momentum.
      if(genuine)this.triggerImpact(b,true);
      speed=this.movementSpeed(b);
      b.snapBoost=.18;b.squashFrames=4;b.squashNx=nx;b.squashNy=ny;
      b.trail.push({x:b.x,y:b.y,t:this.time});if(b.trail.length>4)b.trail.shift();
      if(genuine&&hit&&hit.idx>=0&&t.owners[hit.idx]!==b.side&&!t.locked[hit.idx]){
        this.ripples.push({x:b.x,y:b.y,t:this.time});if(this.ripples.length>50)this.ripples.shift();
        this.emit({type:'border_bounce',side:b.side,uid:b.uid,x:b.x,y:b.y});
        this.onBorderHit(b,hit.idx%t.cols,Math.floor(hit.idx/t.cols),incoming);
      }else if(genuine)this.onWallBounce(b,inward);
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

  /** True when a straight segment of `tiles` tiles along `heading` stays inside passable cells. */
  private clearLine(b: FighterBody, heading: number, tiles: number): boolean {
    const t = this.territory, step = Math.min(t.tileW, t.tileH) * tiles;
    const ex = b.x + Math.cos(heading) * step, ey = b.y + Math.sin(heading) * step;
    let ok = true, first = true;
    traceCells(b.x, b.y, ex, ey, (idx, _e, u) => {
      if (first) { first = false; return true; }
      if (idx < 0 || t.locked[idx]) { ok = false; return false; }
      return t.owners[idx]===b.side && u <= 1;
    });
    return ok;
  }

  /** True when the committed straight heading would hit an impassable (locked) face within ~1.6 tiles. */
  private lineBlocked(b: FighterBody): boolean {
    return !this.clearLine(b, b.heading, 1.6);
  }

  /** Never let a fighter ride flat along a wall or drift with near-zero X or Y speed. */
  private enforceAxisFloors(heading: number): number {
    const x=Math.cos(heading),y=Math.sin(heading);
    const minimum=Math.asin(MIN_AXIS_FLOOR);
    const a=clamp(Math.atan2(Math.abs(y),Math.abs(x)),minimum,Math.PI/2-minimum);
    return Math.sign(y||1)*(x<0?Math.PI-a:a);
  }

  /** Direct fighter-vs-fighter frontline clash: recoil, ink star + shock ring (no simulation freeze). */
  private resolveClashes(): void {
    const cores = this.bodies.filter((b) => b.alive && b.role === 'primary');
    const t = this.territory;
    for (let i = 0; i < cores.length; i++) {
      for (let j = i + 1; j < cores.length; j++) {
        const a = cores[i], c = cores[j];
        if (a.side === c.side) continue;
        const dx = c.x - a.x, dy = c.y - a.y, d = Math.hypot(dx, dy);
        const min = a.radius + c.radius + 4;
        if (d >= min || d < 1e-4) continue;
        const last = Math.max(this.clashCooldown.get(a.uid) ?? -1, this.clashCooldown.get(c.uid) ?? -1);
        if (this.time - last < 0.4) continue;
        this.clashCooldown.set(a.uid, this.time); this.clashCooldown.set(c.uid, this.time);
        a.ownTerritoryAge=0; c.ownTerritoryAge=0; a.borderHits++; c.borderHits++;
        const nx = dx / d, ny = dy / d, overlap = (min - d) * 0.5 + 0.5;
        const ax = a.x - nx * overlap, ay = a.y - ny * overlap;
        const cx = c.x + nx * overlap, cy = c.y + ny * overlap;
        if (t.passable(cellAt(ax, ay), a.side)) { a.x = ax; a.y = ay; }
        if (t.passable(cellAt(cx, cy), c.side)) { c.x = cx; c.y = cy; }
        const recoil = (b: FighterBody, sx: number, sy: number) => {
          const hx = Math.cos(b.heading), hy = Math.sin(b.heading), dot = hx * sx + hy * sy;
          const h = dot > 0 ? Math.atan2(hy - 2 * dot * sy, hx - 2 * dot * sx) : b.heading;
          b.heading = this.enforceAxisFloors(h);
          b.angle = b.heading; b.weaponAngle = b.heading; b.aimTimer = Math.max(b.aimTimer, 0.22);
          b.snapBoost = 0.22; b.flashFrames = 12;
          this.triggerImpact(b,true);
          const speed=this.movementSpeed(b);b.vx=Math.cos(b.heading)*speed;b.vy=Math.sin(b.heading)*speed;
        };
        recoil(a, nx, ny); recoil(c, -nx, -ny);
        const ix = (a.x + c.x) / 2, iy = (a.y + c.y) / 2;
        // Sharp 4-point comic-ink star burst + white shock ring at the impact point.
        this.addFx({ kind: 'clashStar', x: ix, y: iy, side: a.side, angle: Math.atan2(ny, nx), life: 0.18, size: 1.35, color: P.WARM_PAPER, accent: P.GOLD });
        this.addFx({ kind: 'ring', x: ix, y: iy, side: a.side, life: 0.26, size: 1.5, color: P.WARM_PAPER, accent: P.GOLD });
        this.emit({ type: 'clash', side: a.side, otherSide: c.side, uid: a.uid, x: ix, y: iy, damage: (this.hits[a.side] ?? 0) + (this.hits[c.side] ?? 0) });
      }
    }
  }

  private readonly frontFlags = new Uint8Array(26*36);
  private readonly frontQueue = new Uint16Array(26*36);

  // Compare exposed four-connected segments by length, then by proximity.
  private largestFront(b:FighterBody){
    const t=this.territory, flags=this.frontFlags, queue=this.frontQueue;
    flags.fill(0);
    for(let i=0;i<t.total;i++){
      if(t.locked[i]||t.owners[i]===b.side)continue;
      for(const j of CELLS[i].neighbors)if(t.passable(j,b.side)){flags[i]=1;break;}
    }
    let best=-1,size=0,distance=Infinity;
    for(let i=0;i<t.total;i++){
      if(!flags[i])continue;
      let n=1,nearest=i,d=Infinity;
      queue[0]=i;flags[i]=0;
      for(let k=0;k<n;k++){
        const cell=CELLS[queue[k]],p=cell.center;
        const ds=(p.x-b.x)**2+(p.y-b.y)**2;
        if(ds<d){nearest=queue[k];d=ds;}
        for(const j of cell.neighbors)if(flags[j]){flags[j]=0;queue[n++]=j;}
      }
      if(n>size||(n===size&&d<distance)){best=nearest;size=n;distance=d;}
    }
    return CELLS[best]?.center;
  }

  private onWallBounce(b:FighterBody,inward:number):void {
    const t=this.territory;
    if(b.role==='primary'){
      b.wallHits++;
      if(t.ownerAtPoint(b.x,b.y)===b.side){
        // Anti-empty-space guarantee: after >0.75s inside own territory
        // without touching an enemy border or clashing, bias hard into the
        // largest enemy frontline segment.
        const hunt=b.ownTerritoryAge>0.75;
        let tx:number,ty:number;
        if(hunt){
          const target=this.largestFront(b)??t.findBorderTarget(b.side,b.x,b.y,b.heading);
          tx=target.x;ty=target.y;
        }else{
          // Nearest active enemy frontline tile (touches at least one own tile),
          // preferring the side of the wall the fighter is bouncing off.
          const reflected=b.heading;
          const fallback=nearestFront(t,b,b.side,true);
          let best=Infinity,bx=b.x+Math.cos(fallback)*t.tileW*3,by=b.y+Math.sin(fallback)*t.tileW*3;
          for(let i=0;i<t.total;i++){
            const o=t.owners[i];
            if(o===b.side||o>=t.sideCount||t.locked[i])continue;
            let edge=false;
            for(const e of CELLS[i].edges){if(e.neighbor>=0&&t.owners[e.neighbor]===b.side){edge=true;break;}}
            if(!edge)continue;
            const c=CELLS[i].center,d=Math.hypot(c.x-b.x,c.y-b.y);
            const aim=Math.abs(wrapAngle(Math.atan2(c.y-b.y,c.x-b.x)-reflected));
            const score=d+aim*t.tileW*0.9;
            if(score<best){best=score;bx=c.x;by=c.y;}
          }
          tx=bx;ty=by;
        }
        const toTarget=Math.atan2(ty-b.y,tx-b.x);
        // Natural spread: ±14° normally, ±8° after camping >0.75s.
        const spread=(hunt?8:14)*Math.PI/180;
        const jitter=this.rng.range(-spread,spread);
        // The redirect must have a clear path: if locked/cut walls sit between
        // the fighter and that target, scan nearby angles (starting with the
        // same natural jitter) so a corner can never pin the fighter forever.
        let chosen=this.enforceAxisFloors(toTarget+jitter), clear=this.clearLine(b,chosen,2.4);
        for(let k=1;k<=22&&!clear;k++){
          for(const sgn of (k===1?[jitter<0?-1:1,-(jitter<0?-1:1)]:[1,-1])){
            const cand=wrapAngle(toTarget+sgn*k*8*Math.PI/180);
            if(this.clearLine(b,cand,2.4)){chosen=cand;clear=true;break;}
          }
        }
        if(clear){
          b.heading=chosen;
          b.angle=b.heading;
          b.aimTimer=0.12;b.weaponAngle=b.heading;
          b.snapBoost=.75;
        }else{
          // Entire fan blocked (deep locked pocket): hand control back to the
          // steering AI toward the current reachable pocket edge.
          b.snapBoost=0;
        }
      }
      this.addFx({ kind: 'spark', x: b.x, y: b.y, side: b.side, life: 0.22, size: 1.05, color: P.WARM_PAPER, accent: b.color });
    }
    this.emit({ type: 'wall_bounce', side: b.side, uid: b.uid, x: b.x, y: b.y });
  }

  private onBorderHit(b: FighterBody, bc: number, br: number, ang: number): void {
    const t=this.territory;
    const p=CELLS[br*t.cols+bc].center;
    b.ownTerritoryAge=0; b.borderHits++;
    b.weaponAngle=ang; b.aimTimer=0.24;
    this.arenaImpact(b,p.x,p.y);
    if(b.role==='clone'){
      const primary=this.primaryOf(b.side);
      if(!primary)return;
      const weight=(1+b.megaStacks)*this.powerFactor(b.side);
      for(const {id,d} of bfs(br*t.cols+bc,i=>t.owners[i]!==b.side&&!t.locked[i],weight))
        this.chains.queue.push(id,b.side,this.time*1000+d*24,d,b.color,'clone');
      this.hits[b.side]=(this.hits[b.side]??0)+1;
      b.actionKind='pulse';b.actionT=0;b.actionDur=.305;
      this.emit({type:'hit',side:b.side,uid:b.uid,x:p.x,y:p.y,kind:'melee'});
      if(--b.durability<=0)this.popBody(b);
      return;
    }
    // Attack throttle: corner-grazing substeps must never fire a burst of
    // volleys in one frame (keeps live pooled projectiles bounded).
    if(this.time>=b.borderCooldown){
      b.borderCooldown=this.time+.06;
      this.dispatchAttack(b,p.x,p.y,ang,bc,br);
      // Two genuine scaling credits, including modulo thresholds and one
      // main-fighter return per Boomerang throw (never recursive).
      if(this.arenaSurge?.kind==='double_impact')this.dispatchAttack(b,p.x,p.y,ang,bc,br);
    }
  }

  /* --------------------------- Attack dispatch --------------------- */

  private dispatchAttack(b: FighterBody, ix: number, iy: number, ang: number, _bc: number, _br: number): void {
    const t = this.territory;
    const kit = b.kit;
    const side = b.side;
    const arch = this.effectiveArchetype(b);
    const factor=this.powerFactor(side);
    this.triggerImpact(b);
    const oldStage=evolutionStage(b.evolutionHits);
    kit.hitCount++;b.evolutionHits++;
    const stage=evolutionStage(b.evolutionHits);
    if(stage>oldStage){
      this.emit({type:'evolution',side,uid:b.uid,x:b.x,y:b.y,value:String(stage),label:EVOLUTION_STAGES[stage]});
      b.tierPulse=.32;
      // 0.35s upward cardstock aura ring on the weapon itself.
      this.addFx({kind:'evoRing',x:b.x,y:b.y,side,angle:b.weaponAngle,life:.32,size:1.5+stage*.22,value:stage,color:b.color,accent:P.WARM_PAPER});
    }
    this.noteHit(side,b);
    const pose:Partial<Record<Archetype,string>>={hammer:'slam',sword:'lunge',clone:'pulse',vampire:'slash',shield:'bash',bow:'draw',laser:'recoil',boomerang:'fling',poison:'bite',dagger:'flurry'};
    b.actionKind=pose[arch]??'pulse';b.actionT=0;b.actionDur=.305;
    if(arch==='bow'){kit.bounces++;this.fireVolley(b);return;}
    if(arch==='vampire'){
      if(kit.hitCount%3===0)kit.batCount++;
      this.spawnBat(b,kit.batCount);
    }else attack(this,b,_br*t.cols+_bc,ang);
    if(arch==='clone'&&kit.hitCount%2===0)this.splitColony(b,factor);
    if(arch==='hammer'){
      this.addFx({kind:'crack',x:ix,y:iy,side,angle:ang,life:.38,size:1.2,color:b.color,accent:P.GOLD});
      // Fading crater imprint on the captured tiles.
      this.addFx({kind:'imprint',x:ix,y:iy,side,angle:ang,life:1.4,size:1.25,color:P.DEEP_INK,accent:P.GOLD});
    }
    const projectile=arch==='laser'||arch==='boomerang';
    this.emit({type:projectile?'shoot':'hit',side,uid:b.uid,x:ix,y:iy,kind:arch==='hammer'?'slam':projectile?arch:'melee',heavy:arch==='hammer'});
  }

  /** Continuous, wall-independent archetype cadence: autonomous clones, bats,
   * acid puddles and magnet pulses, plus ranged fire for Bow/Boomerang/Laser/Dagger. */
  private updateAutonomousAttack(b: FighterBody, dt: number): void {
    const arch=this.effectiveArchetype(b),kit=b.kit,t=this.territory,f=this.powerFactor(b.side);
    if(arch==='clone'){
      kit.cloneSpawnTimer-=dt;
      if(kit.cloneSpawnTimer<=0){kit.cloneSpawnTimer=Math.max(.03,.1-Math.min(.06,kit.hitCount*.004+this.time*.0009));this.splitColony(b,1);}
      return;
    }
    if(arch==='vampire'){
      kit.siphonTimer-=dt;
      if(kit.siphonTimer<=0){
        kit.siphonTimer=.35;
        const n=Math.max(1,Math.round((1+Math.floor(kit.hitCount/6))*f));
        kit.batCount=Math.max(kit.batCount,n);
        this.spawnBat(b,n);
      }
      return;
    }
    if(arch==='poison'){
      kit.poisonDropTimer-=dt;
      if(kit.poisonDropTimer<=0){
        kit.poisonDropTimer=Math.max(.3,1.0-kit.hitCount*.02);
        const target=this.pickEnemyTileNear(b.x,b.y,b.side,0,8);
        if(target)this.dropPoisonPool(b,target.x,target.y,Math.max(1,1+Math.floor(kit.hitCount/6)));
      }
      return;
    }
    if(arch==='magnet'){
      if(kit.magnetTimer<=0){
        kit.magnetTimer=.5;kit.magnetRadius=(2.4+kit.hitCount*.18)*t.tileW*f;
        const near=this.pickEnemyTileNear(b.x,b.y,b.side,0,4);
        if(near)this.claimEnemyNear(near.x,near.y,b.side,kit.magnetRadius,'magnet');
      }
      return;
    }
    if(kit.fireTimer<=0){
      const haste=1+Math.min(2.2,kit.hitCount*.05+this.time*.008);
      kit.fireTimer=(arch==='bow'?.28:arch==='boomerang'?.32:arch==='laser'?.5:arch==='dagger'?.4:99)/haste;
      if(kit.fireTimer<90){autonomousShot(this,b,arch);this.emit({type:'shoot',side:b.side,uid:b.uid,x:b.x,y:b.y,kind:arch});}
    }
  }

  /** Drop overlapping acid puddles that corrode enemy tiles over time. */
  dropPoisonPool(b: FighterBody, x: number, y: number, count=1): void {
    const t=this.territory,kit=b.kit,f=this.powerFactor(b.side);
    const tier=Math.floor(kit.hitCount/3);
    const radius=(1.55+tier*.42+kit.hitCount*.025)*t.tileW*Math.min(f,2);
    for(let i=0;i<count;i++){
      const a=i*2.39996,xo=x+Math.cos(a)*(i?t.tileW*.55:0),yo=y+Math.sin(a)*(i?t.tileW*.55:0);
      t.addToxicPool(b.side,xo,yo,radius,256);
      const pool=t.toxicPools[t.toxicPools.length-1];if(pool){pool.life=3.4;pool.maxLife=3.4;pool.bleedAccum=.25;}
    }
    this.addFx({kind:'ring',x,y,side:b.side,life:.45,size:1.5,color:P.POISON,accent:P.WARM_PAPER});
  }

  /** Corrode one nearest enemy tile within `radius` and seed neighbour infection. */
  private claimEnemyNear(x: number, y: number, side: number, radius: number, tag: string): boolean {
    const t=this.territory;
    const c0=Math.max(0,t.colAt(x-radius)),c1=Math.min(t.cols-1,t.colAt(x+radius));
    const r0=Math.max(0,t.rowAt(y-radius)),r1=Math.min(t.rows-1,t.rowAt(y+radius));
    let best=-1,bestD=Infinity;
    for(let r=r0;r<=r1;r++)for(let c=c0;c<=c1;c++){
      const idx=r*t.cols+c;
      if(t.owners[idx]===side||t.locked[idx]||t.owners[idx]>=t.sideCount)continue;
      const p=CELLS[idx].center,d=Math.hypot(p.x-x,p.y-y);
      if(d<=radius&&d<bestD){bestD=d;best=idx;}
    }
    if(best<0)return false;
    const tint=tag==='poison'?P.POISON:P.CLONE;
    const res=t.tryClaim(best,side);
    if(res!=='flip')return false;
    const p=CELLS[best].center;
    t.flipGlow[best]=tint;this.chainStep++;t.flipsThisStep++;
    for(const n of CELLS[best].neighbors)if(t.owners[n]!==side&&t.owners[n]<t.sideCount&&!t.locked[n])t.infect(n,side);
    this.addFx({kind:'spark',x:p.x,y:p.y,side,life:.24,size:.9,color:tint,accent:P.WARM_PAPER});
    return true;
  }

  /** Acid puddle corrosion: telegraph-safe autonomous creep over adjacent enemy tiles. */
  private updateToxicPools(dt: number): void {
    const t=this.territory,unit=Math.max(t.tileW,t.tileH);
    for(let i=t.toxicPools.length-1;i>=0;i--){
      const p=t.toxicPools[i];
      p.life-=dt;p.bleedAccum+=dt;
      if(p.life<=0){t.toxicPools[i]=t.toxicPools[t.toxicPools.length-1];t.toxicPools.pop();continue;}
      if(p.bleedAccum>=.34){
        p.bleedAccum-=.34;
        if(this.getPrimary(p.side)?.alive)this.claimEnemyNear(p.x,p.y,p.side,p.radius,'poison');
      }
    }
    void unit;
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
      this.addFx({kind:'split',x:s.x,y:s.y,side:s.side,life:.25,size:.6,color:s.color,accent:P.WARM_PAPER});
      this.emit({type:'mini_ko',side:s.side,x:s.x,y:s.y,kind:'bat'});
    }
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

  private readonly pickScratch = { x: 0, y: 0, idx: 0 };
  private pickEnemyTileNear(px: number, py: number, side: number, minTiles: number, maxTiles: number): { x: number; y: number; idx: number } | null {
    const t = this.territory;
    const cc = t.colAt(px);
    const cr = t.rowAt(py);
    const rad = Math.ceil(maxTiles);
    let chosen = -1, seen = 0;
    for (let r = Math.max(0, cr - rad); r <= Math.min(t.rows - 1, cr + rad); r++) {
      for (let c = Math.max(0, cc - rad); c <= Math.min(t.cols - 1, cc + rad); c++) {
        const idx = r * t.cols + c;
        if (t.owners[idx] === side || t.owners[idx] >= t.sideCount || t.locked[idx]) continue;
        const d = Math.hypot(c - cc, r - cr);
        if (d < minTiles || d > maxTiles) continue;
        seen++;
        if (this.rng.next() < 1 / seen) chosen = idx;
      }
    }
    if (chosen < 0) {
      // Fall back: any enemy tile in the arena.
      for (let r = 0; r < t.rows; r++) {
        for (let c = 0; c < t.cols; c++) {
          const idx = r * t.cols + c;
          if (t.owners[idx] === side || t.owners[idx] >= t.sideCount || t.locked[idx]) continue;
          seen++;
          if (this.rng.next() < 1 / seen) chosen = idx;
        }
      }
    }
    if (chosen < 0) return null;
    const p = CELLS[chosen].center;
    this.pickScratch.x = p.x; this.pickScratch.y = p.y; this.pickScratch.idx = chosen;
    return this.pickScratch;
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

  private activeSummonsCount(side?: number): number {
    let n = 0;
    for (const s of this.summons) if (s.kind !== 'orb' && s.life > 0 && (side === undefined || s.side === side)) n++;
    return n;
  }

  /** Live visual projectiles (rays + summons + clones) for one fighter. */
  liveProjectiles(side: number): number {
    let n = 0;
    for (const r of this.chains.rays) if (r.side === side) n++;
    for (const s of this.summons) if (s.side === side && s.life > 0) n++;
    for (const b of this.bodies) if (b.alive && b.isMini && b.side === side) n++;
    return n;
  }

  /** Merge excess entities into compatible hosts, preserving their accumulated weights. */
  private capProjectiles(): void {
    for (let guard = 0; guard < 1200; guard++) {
      let dropSide = -1, count = 0;
      for (let s = 0; s < this.sideCount; s++) {
        const n = this.liveProjectiles(s);
        if (n > PER_FIGHTER_PROJECTILES && n > count) { count = n; dropSide = s; }
      }
      const total = this.liveProjectiles(0) + (this.sideCount > 1 ? this.liveProjectiles(1) : 0) + (this.sideCount > 2 ? this.liveProjectiles(2) : 0) + (this.sideCount > 3 ? this.liveProjectiles(3) : 0);
      if (dropSide < 0 && total <= MAX_LIVE_PROJECTILES) break;
      if (!this.collapseOneProjectile(dropSide >= 0 ? dropSide : undefined) && (dropSide < 0 || !this.collapseOneProjectile())) break;
    }
  }

  /** Merge or retire the oldest live projectile; returns false when nothing can be collapsed.
   * Single-pass O(n) per kind (no nested some/find scans). */
  private collapseOneProjectile(onlySide?: number): boolean {
    const rays = this.chains.rays;
    // Fixed scratch counters: no Map/string keys per tick.
    const counts = this.collapseRayCounts;
    const kindIndex = (k: string) => k === 'laser' ? 0 : k === 'arrow' ? 1 : k === 'glaive' ? 2 : k === 'shard' ? 3 : 4;
    for (let pass = 0; pass < 2; pass++) {
      const restrict = pass === 0 && onlySide !== undefined;
      counts.fill(0);
      for (const r of rays) counts[r.side * 5 + kindIndex(r.kind)]++;
      let victimIdx = -1, bestAge = -1;
      for (let i = 0; i < rays.length; i++) {
        const r = rays[i];
        if (restrict && r.side !== onlySide) continue;
        if (counts[r.side * 5 + kindIndex(r.kind)] < 2) continue;
        if (r.age > bestAge) { bestAge = r.age; victimIdx = i; }
      }
      if (victimIdx >= 0) {
        const victim = rays[victimIdx];
        let host: (typeof rays)[number] | null = null;
        for (const r of rays) {
          if (r === victim || r.side !== victim.side || r.kind !== victim.kind) continue;
          if (!host || r.age < host.age) host = r;
        }
        if (host) host.weight += victim.weight;
        this.chains.retire(victimIdx);
        return true;
      }
      // If the preferred side had nothing to collapse, fall back to any side when
      // the global cap is the reason we are here.
      if (!restrict) continue;
    }
    // Merge the oldest bat into a same-side Mega bat (power preserved).
    const batCounts = this.collapseSideCounts;batCounts.fill(0);
    for (const s of this.summons) if (s.kind === 'bat' && s.life > 0) batCounts[s.side]++;
    let bat: (typeof this.summons)[number] | null = null;
    for (const s of this.summons) {
      if (s.kind !== 'bat' || s.life <= 0) continue;
      if (onlySide !== undefined && s.side !== onlySide) continue;
      if (batCounts[s.side] < 2) continue;
      if (!bat || s.mega < bat.mega) bat = s;
    }
    if (bat) {
      let host: (typeof this.summons)[number] | null = null;
      for (const s of this.summons) {
        if (s === bat || s.kind !== 'bat' || s.side !== bat.side || s.life <= 0) continue;
        if (!host || s.mega > host.mega) host = s;
      }
      if (host) { host.mega += bat.mega; host.life = Math.max(host.life, 3); }
      bat.life = 0;
      return true;
    }
    // Merge the oldest mini clone into a same-side Mega clone.
    const cloneCounts = this.collapseSideCounts;cloneCounts.fill(0);
    for (const b of this.bodies) if (b.alive && b.isMini) cloneCounts[b.side]++;
    let mini: FighterBody | null = null;
    for (const b of this.bodies) {
      if (!b.alive || !b.isMini) continue;
      if (onlySide !== undefined && b.side !== onlySide) continue;
      if (cloneCounts[b.side] < 2) continue;
      if (!mini || b.megaStacks > mini.megaStacks) mini = b;
    }
    if (mini) {
      let host: FighterBody | null = null;
      for (const b of this.bodies) {
        if (b === mini || !b.alive || !b.isMini || b.side !== mini.side) continue;
        host = b; break;
      }
      if (host) {
        host.megaStacks += mini.megaStacks + 1;
        host.sizeMult = 1 + Math.log1p(host.megaStacks) * 0.16;
        host.tierPulse = 0.5;
      }
      mini.alive = false;
      return true;
    }
    return false;
  }
  private readonly collapseRayCounts = new Int32Array(20);
  private readonly collapseSideCounts = new Int32Array(4);

  /**
   * Wildcard Gambler roll with mild shuffle-bag variance: normal rolls stay
   * uncapped and chaotic, but three 1-2 cell duds in a row never happen.
   */
  rollWildcard(max: number, factor: number): number {
    if (max <= 2) return Math.max(1, max) * factor;
    if (this.wildBag.length === 0) {
      this.wildBag = [0.02, 0.22, 0.45, 0.68, 0.92];
      for (let i = this.wildBag.length - 1; i > 0; i--) {
        const j = Math.floor(this.rng.next() * (i + 1));
        [this.wildBag[i], this.wildBag[j]] = [this.wildBag[j], this.wildBag[i]];
      }
    }
    const frac = this.wildBag.pop() as number;
    const roll = 1 + Math.floor(frac * max);
    if (roll <= 2) {
      this.wildLowStreak++;
      if (this.wildLowStreak >= 2) {
        this.wildLowStreak = 0;
        const rerolled = Math.max(3, 1 + Math.floor((0.45 + this.rng.next() * 0.5) * max));
        return rerolled * factor;
      }
    } else this.wildLowStreak = 0;
    return roll * factor;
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
    if(this.activeSummonsCount(side)>=SQUADRON_MERGE_LIMIT){
      const mega=this.mergeIntoMega(side,'bat',count);
      if(mega)this.emit({type:'shoot',side,uid:owner.uid,x:owner.x,y:owner.y,kind:'bat'});
      return;
    }
    const visual=Math.min(count,Math.max(1,SQUADRON_MERGE_LIMIT-this.activeSummonsCount(side)));
    for(let v=0;v<visual;v++){
    const weight=Math.floor(count/visual)+(v<count%visual?1:0);
    const target = this.pickEnemyTileNear(owner.x, owner.y, side, 2.5, 7.5);
    if (!target) return;
    const dx = target.x - owner.x;
    const dy = target.y - owner.y;
    const len = Math.hypot(dx, dy) || 1;
    if (this.activeSummonsCount(side) >= SQUADRON_MERGE_LIMIT) {
      const mega = this.mergeIntoMega(side, 'bat',weight);
      if (mega) {
        this.addFx({ kind: 'spark', x: mega.x, y: mega.y, side, life: 0.22, size: 0.8, color: P.BADGE_RED, accent: P.WARM_PAPER });
        this.emit({ type: 'shoot', side, uid: owner.uid, x: owner.x, y: owner.y, kind: 'bat' });
        continue;
      }
    }
    const k=Math.ceil(v/2),ox=owner.x+(v%2?1:-1)*16*k,oy=owner.y-14*k;
    const curve = this.rng.sign() * this.rng.range(0.18, 0.42) * len;
    this.spawnSummon({
      kind: 'bat',
      side,
      ownerUid: owner.uid,
      x: ox,y: oy,sx: ox,sy: oy,
      cpx: (owner.x + target.x) / 2 + (-dy / len) * curve,
      cpy: (owner.y + target.y) / 2 + (dx / len) * curve,
      tx: target.x,
      ty: target.y,
      vx: 520*dx / len,
      vy: 520*dy / len,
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
    this.addFx({ kind: 'spark', x: owner.x, y: owner.y, angle: Math.atan2(dy, dx), side, life: 0.22, size: 0.8, color: P.BADGE_RED, accent: P.WARM_PAPER });
    this.emit({ type: 'shoot', side, uid: owner.uid, x: owner.x, y: owner.y, kind: 'bat' });
    }
  }

  /* ------------------------------ Bow ------------------------------ */

  private fireVolley(b:FighterBody):void{
    volley(this,b);
    this.emit({type:'shoot',side:b.side,uid:b.uid,x:b.x,y:b.y,kind:'arrow'});
  }

  private updateSummons(dt: number): void {
    const t = this.territory;

    // Magnet hijack auras: enemy summons inside a magnet's field switch sides.
    for (const m of this.bodies) {
      if (!m.alive || m.role !== 'primary') continue;
      if (this.effectiveArchetype(m) !== 'magnet') continue;
      const r = m.kit.magnetRadius;
      if (r <= 0 || m.kit.magnetTimer<=0) continue;
      for (const s of this.summons) {
        if (s.side === m.side ||s.life<=0) continue;
        const d = Math.hypot(s.x - m.x, s.y - m.y);
        if (d <= r) this.hijackSummon(s, m);
      }
    }

    for (let i = this.summons.length - 1; i >= 0; i--) {
      const s = this.summons[i];
      const owner = this.bodies.find((b) => b.uid === s.ownerUid && b.alive) ?? null;
      if(s.life>0&&owner)switch (s.kind) {
        case 'bat':
          this.updateBat(s, dt, t);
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
    this.addFx({ kind: 'hijack', x: s.x, y: s.y, side: magnet.side, life: 0.3, size: 1, color: P.DAGGER, accent: P.MOON_CREAM });
    // Electric polarity-swap ring snap (no simulation freeze).
    this.addFx({ kind: 'hijackSnap', x: s.x, y: s.y, side: magnet.side, life: 0.15, size: 1, color: magnet.color, accent: P.DAGGER });
    this.emit({ type: 'reflect', side: magnet.side, otherSide: oldSide, uid: magnet.uid, x: s.x, y: s.y, kind: s.kind });
    const speed=Math.hypot(s.vx,s.vy)||520;
    const reverse=Math.atan2(-s.vy,-s.vx);
    this.chains.launch('reversed',magnet.side,s,reverse,speed,0,500,s.mega);
    s.vx*=-1;s.vy*=-1;s.life=0;
  }

  creditBite(side:number){this.hits[side]++;}
  private updateBat(s: Summon, dt: number, t: TerritoryGrid): void {
    s.t += dt;
    s.life -= dt;
    const u = clamp(s.t / s.dur, 0, 1);
    const e = 1 - (1 - u) * (1 - u);
    const px = (1 - e) * (1 - e) * s.sx + 2 * (1 - e) * e * s.cpx + e * e * s.tx;
    const py = (1 - e) * (1 - e) * s.sy + 2 * (1 - e) * e * s.cpy + e * e * s.ty;
    if(this.crossesBeam(s.side,s.x,s.y,px,py)){
      s.life=0;
      this.addFx({kind:'split',x:s.x,y:s.y,side:s.side,life:.25,size:.6,color:s.color,accent:P.WARM_PAPER});
      this.emit({type:'mini_ko',side:s.side,x:s.x,y:s.y,kind:'bat'});
      return;
    }
    const pvx = px - s.x;
    const pvy = py - s.y;
    if (pvx !== 0 || pvy !== 0){s.angle=Math.atan2(pvy,pvx);s.vx=pvx/dt;s.vy=pvy/dt;}
    s.x = px;
    s.y = py;
    s.spin += dt * 14;
    if (u < 1) return;
    // Bite: flip the target tile (armor absorbs it if present).
    const idx = s.targetIdx;
    const {x:bx,y:by}=CELLS[idx].center;
    // Merged bites spend the original squad's credits in expanding rings.
    // A stolen-cell milestone upgrades the next core volley only.
    const queue=this.chains.queue;
    queue.push(idx,s.side,this.time*1000,0,s.color,'bat');
    if(s.mega>1){
      const cells=bfs(idx,i=>i!==idx&&t.owners[i]!==s.side&&!t.locked[i],s.mega-1);
      for(const {id,d} of cells)queue.push(id,s.side,this.time*1000+d*28,d,s.color,'bat');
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

  private updateBeams(dt: number): void {
    for (let i = this.beams.length - 1; i >= 0; i--) {
      const bm = this.beams[i];
      bm.life -= dt;
      if (bm.life <= 0) { this.beams[i]=this.beams[this.beams.length-1]; this.beams.pop(); }
    }
  }

  private updateFx(dt: number): void {
    for (let i = this.fx.length - 1; i >= 0; i--) {
      const f = this.fx[i];
      f.t += dt;
      if (f.t >= f.life) {
        this.fx[i]=this.fx[this.fx.length-1]; this.fx.pop();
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
      finalRush: this.finalCountStarted!==null,
      powerTierReached: tiers,
      maxMultiplier: 1,
      powerTilesClaimed: [0, 0],
      comebackWinner: false,
      lowestHp: [this.lowestPct[0] ?? 100, this.lowestPct[1] ?? 100],
      lowHpSeen: [false, false],
      lowHpRecovered: [false, false],
      sub15ComebackSides: [false, false],
      wallSlams: [this.hits[0] ?? 0, this.hits[1] ?? 0],
      wallHits: this.defs.map((_,i)=>this.getPrimary(i)?.wallHits??0),
      borderHits: this.defs.map((_,i)=>this.getPrimary(i)?.borderHits??0),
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
