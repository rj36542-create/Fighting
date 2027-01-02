import {TimeStop,SHARDS} from './clutch';
import {cardStart,LAND} from './introTiming';
import { targets, impact, contact, scoreAt } from './finish';
import {TileBatch} from '../audio/tileBatch';
import { SfxEngine, type SfxType } from '../audio/sfxEngine';
import { ARENA, DT, DIRECTOR } from '../config/layout';
import { defaultArenaForChaos, getChaosRule } from '../fighters/chaosRules';
import { getFighter } from '../fighters/registry';
import { type ArenaTheme, type ChaosRuleDef, type ChaosRuleId, type FighterDef } from '../fighters/types';
import { MatchEngine, isKnockoutFinish, type EngineEvent, type MatchSummary } from '../physics/engine';
import { clamp, Rng } from '../physics/rng';
import { PhysicsCards } from '../render25d/physicsCards';
import { WorldRenderer } from '../render25d/worldRenderer';
import { prepareVfxTints } from '../render25d/vfxSpritePlayer';
import {
  applyMatchResult,
  cloneLeaderboard,
  rankedEntries,
  type LeaderboardData,
  type MatchResultSummary,
  type RankedEntry,
} from '../state/leaderboard';
import {
  HudRenderer,
  OUTRO_GEOM,
  type Banner,
  type DirectorPhase,
  type HudState,
  type OutroData,
} from './hudOverlays';
import { buildMatchScript, makeMatchId, type MatchScript, type ScriptFacts } from './scriptGenerator';

export interface DirectorOptions {
  defA: FighterDef;
  defB: FighterDef;
  defC?:FighterDef;
  defD?:FighterDef;
  chaos: ChaosRuleId;
  arena?: ArenaTheme;
  seed: number;
  /** Pre-match ladder snapshot. */
  leaderboard: LeaderboardData;
  /** Shared live SFX engine (optional; one is created when omitted). */
  sfx?: SfxEngine;
  onComplete?: (result: DirectorResult) => void;
}

export interface DirectorResult {
  matchId: string;
  winnerId: string;
  loserId: string;
  chaos: ChaosRuleId;
  seed: number;
  arenaTheme: ArenaTheme;
  summary: MatchSummary;
  facts: ScriptFacts;
  leaderboardBefore: LeaderboardData;
  leaderboardAfter: LeaderboardData;
  result: MatchResultSummary;
  ranksBefore: Record<string, number>;
  script: MatchScript;
  totalDuration: number;
  frames: number;
}

function titleName(name: string): string {
  return name
    .toLowerCase()
    .split(/\s+/)
    .map((w) => (w ? w.charAt(0).toUpperCase() + w.slice(1) : w))
    .join(' ');
}

/**
 * Shorts Director timeline (docs 02–05):
 *   5.0s animated intro splash → live deterministic physics (uncapped) →
 *   3.8s upgraded Knockout finale → 3.8s dynamic leaderboard outro.
 *
 * One `stepFrame()` = exactly 1/60s of timeline. The same class drives the
 * headless exporter and the interactive app, so both are frame-identical.
 */
export class Director {
  readonly opts: DirectorOptions;
  readonly chaos: ChaosRuleDef;
  readonly arenaTheme: ArenaTheme;
  readonly engine: MatchEngine;
  readonly renderer: WorldRenderer;
  readonly cards: PhysicsCards;
  readonly hud: HudRenderer;
  readonly sfx: SfxEngine;
  readonly leaderboardBefore: LeaderboardData;

  phase: DirectorPhase = 'intro';
  frame = 0;
  timelineT = 0;
  introT = 0;
  /** Seconds since the bell; used by the intro card exit animation. */
  exitT: number = 99;
  fightElapsed = 0;
  koT = 0;
  outroT = 0;

  banners: Banner[] = [];
  debugShowSafe = false;

  private readonly ranks:(number|null)[];
  private readonly rankA: number | null;
  private readonly rankB: number | null;
  private readonly ranksBefore: Record<string, number>;

  // Cue bookkeeping (deterministic, frame-based).
  readonly stop=new TimeStop();
  private readonly testStop=typeof location!=='undefined' && new URLSearchParams(location.search).get('testTimeStop')==='1';
  private stillTime=0;
  private introCues = new Set<string>();
  private outroCues = new Set<string>();
  private microZoomT = 0;
  private readonly captures=new TileBatch();
  private stampImpactAt = -1;

  private lastScaleSfxAt = -10;
  private lastSwapSfxAt = -10;
  private lastLavaSfxAt = -10;
  private lastRepelSfxAt = -10;

  private comboCount = 0;
  private comboSide = -1;
  private lastComboAt = -10;



  private lastOrbSfxAt = -10;
  private lastShockSfxAt = -10;

  // Actual moment tracking for the generated script.
  private firstHitAt: number | null = null;
  private firstHitSeen = false;
  private crateAt: number | null = null;
  private suddenAt: number | null = null;
  private strikes = 0;
  private fightStartAt: number = DIRECTOR.INTRO_SECONDS;
  private koTimelineT = 0;
  /** True KO (0 tiles left) gets the explosive finale; Final Count gets a plain card. */
  private koFinale = false;
  private outroStartedAt = 0;
  private finalDuration = 0;

  private outroData: OutroData | null = null;
  private lbAfter: LeaderboardData | null = null;
  private resSummary: MatchResultSummary | null = null;
  private resultInfo: DirectorResult | null = null;
  private fxRng: Rng;

  constructor(opts: DirectorOptions) {
    this.opts = opts;
    this.chaos = getChaosRule(opts.chaos);
    this.arenaTheme = opts.arena ?? defaultArenaForChaos(opts.chaos);
    this.engine = new MatchEngine(opts.defA, opts.defB, opts.chaos, opts.seed, { collectEvents: true, third:opts.defC,fourth:opts.defD });
    // Lazy per-match VFX tinting: only the 2-4 active fighters' colors are tinted.
    prepareVfxTints(this.engine.sideColors);
    this.renderer = new WorldRenderer(this.arenaTheme, opts.seed);
    this.cards = new PhysicsCards(opts.seed);
    this.hud = new HudRenderer();
    this.sfx = opts.sfx ?? new SfxEngine((opts.seed ^ 0x5f3759df) >>> 0);
    this.sfx.resetLog();
    this.leaderboardBefore = cloneLeaderboard(opts.leaderboard);
    this.fxRng = new Rng((opts.seed ^ 0x51f15e5) >>> 0);

    const ranked = rankedEntries(this.leaderboardBefore);
    this.ranksBefore = {};
    for (const e of ranked) this.ranksBefore[e.id] = e.rank;
    this.ranks=this.engine.defs.map(d=>this.rankBadge(d));
    this.rankA = this.rankBadge(opts.defA);
    this.rankB = this.rankBadge(opts.defB);

    // Open on the centered 1.03x intro push (clamped 1.00 → 1.08 micro-zoom camera).
    this.renderer.camera.snap(ARENA.x + ARENA.w / 2, ARENA.y + ARENA.h / 2, 1);
  }

  private rankBadge(def: FighterDef): number | null {
    const rec = this.leaderboardBefore.records[def.id];
    const games = (rec?.wins ?? 0) + (rec?.losses ?? 0);
    if (def.kind === 'custom' && games === 0) return null;
    return this.ranksBefore[def.id] ?? null;
  }

  /* --------------------------- public API --------------------------- */

  get totalDuration(): number {
    if (this.phase === 'finished') return this.finalDuration;
    return this.timelineT;
  }

  get result(): DirectorResult | null {
    return this.resultInfo;
  }

  get outro(): OutroData | null {
    return this.outroData;
  }

  get fightClock(): number {
    return this.engine.time;
  }

  /** Video-timeline second of the knockout (0 before the KO). */
  get koAt(): number {
    return this.koTimelineT;
  }

  /** Legacy compatibility helper (power-up tiles spawn automatically in V3). */
  forceCrate(): boolean {
    return false;
  }

  /** Render the current frame (world + HUD overlays) at 1080×1920. */
  render(ctx: CanvasRenderingContext2D): void {
    this.renderer.render(ctx, this.engine, this.timelineT-this.stillTime);
    this.hud.draw(ctx, this.hudState());
  }

  hudState(): HudState {
    return {
      phase: this.phase,
      stop:this.stop,
      introT: this.introT,
      exitT: this.exitT,
      fightElapsed: this.fightElapsed,
      koT: this.koT,
      koFinale: this.koFinale,
      outroT: this.phase === 'finished' ? Math.max(this.outroT, DIRECTOR.OUTRO_SECONDS) : this.outroT,
      timelineT: this.timelineT,
      dt: DT,
      defA: this.opts.defA,
      defB: this.opts.defB,
      chaos: this.chaos,
      engine: this.engine,
      ranks:this.ranks,
      rankA: this.rankA,
      rankB: this.rankB,
      banners: this.banners,
      arenaTheme:this.arenaTheme,
      outro: this.outroData,
      cards: this.cards,
      camera: this.renderer.camera,
      tierPulse: this.renderer.juice.tierPulse,
      tierPulseColor: this.renderer.juice.tierPulseColor,
      showSafeGuides: this.debugShowSafe,
    };
  }

  /** Render the logged SFX cues into a base64 WAV for the MP4 mux. */
  renderAudioWavBase64(): string {
    const dur = (this.finalDuration || this.timelineT) + 0.05;
    return this.sfx.renderWavBase64(dur);
  }

  /* ----------------------------- stepping --------------------------- */

  stepFrame(dt: number = DT): void {
    if (this.phase === 'finished') return;
    this.frame++;
    this.timelineT += dt;
    switch (this.phase) {
      case 'intro':
        this.stepIntro(dt);
        break;
      case 'fight':
        this.stepFight(dt);
        break;
      case 'ko':
        this.stepKo(dt);
        break;
      case 'outro':
        this.stepOutro(dt);
        break;
      default:
        break;
    }
  }

  private playSfx(type: SfxType, opts: { pan?: number; gain?: number; pitch?: number;chainStep?:number } = {}): void {
    this.sfx.play(type, { t: this.timelineT, pan: opts.pan ?? 0, gain: opts.gain, pitch: opts.pitch,chainStep:opts.chainStep });
  }

  private panFor(x: number | undefined): number {
    return clamp(((x ?? 540) - 540) / 540, -1, 1) * 0.65;
  }

  private setMicro(sec: number): void {
    this.microZoomT = Math.max(this.microZoomT, sec);
  }

  /* ------------------------------ intro ----------------------------- */

  private stepIntro(dt: number): void {
    this.introT += dt;
    const t = this.introT;
    // 0.0-1.2s fighters lock in; 1.2-3.6s WHAT DO YOU THINK? / WHO WILL WIN + ?;
    // 3.6-5.0s 3-2-1-FIGHT! and whip-off launch.
    for(let i=0;i<this.engine.sideCount;i++){
      const start=cardStart(this.engine.sideCount,i);
      const pan=this.engine.sideCount===3&&i===2?0:i%2?.5:-.5;
      if(t>=start+.08&&!this.introCues.has('fall'+i)){
        this.introCues.add('fall'+i);
        this.playSfx('whoosh',{pan,gain:.44});
      }
      if(t>=start+LAND&&!this.introCues.has('land'+i)){
        this.introCues.add('land'+i);
        this.playSfx('card_drop_thud',{pan,gain:.72,pitch:.95+.035*i});
      }
    }
    if (t >= 1.2 && !this.introCues.has('think')) {
      this.introCues.add('think');
      this.playSfx('scale_up_chime', { gain: 0.44 });
    }
    if (t >= 1.78 && !this.introCues.has('whoWillWin')) {
      this.introCues.add('whoWillWin');
      this.playSfx('card_drop_thud', { gain: 0.86, pitch: 1.12 });
      this.playSfx('whoosh', { gain: 0.42 });
    }
    if (t >= 2.55 && !this.introCues.has('question')) {
      this.introCues.add('question');
      this.playSfx('card_drop_thud', { gain: 0.62, pitch: 1.32 });
    }
    // 3-2-1-FIGHT!: crisp CC0 beat clicks, rising pitch each beat.
    if (t >= 3.71 && !this.introCues.has('count3')) {
      this.introCues.add('count3');
      this.playSfx('lock_click', { gain: 0.72, pitch: 1.0 });
      this.playSfx('card_drop_thud', { gain: 0.3, pitch: 1.0 });
    }
    if (t >= 4.01 && !this.introCues.has('count2')) {
      this.introCues.add('count2');
      this.playSfx('lock_click', { gain: 0.76, pitch: 1.12 });
      this.playSfx('card_drop_thud', { gain: 0.3, pitch: 1.12 });
    }
    if (t >= 4.31 && !this.introCues.has('count1')) {
      this.introCues.add('count1');
      this.playSfx('lock_click', { gain: 0.8, pitch: 1.26 });
      this.playSfx('card_drop_thud', { gain: 0.34, pitch: 1.26 });
    }
    if (t >= 4.61 && !this.introCues.has('fight')) {
      this.introCues.add('fight');
      this.playSfx('lock_click', { gain: 0.9, pitch: 1.5 });
      this.playSfx('scale_up_chime', { gain: 0.42 });
      this.playSfx('card_drop_thud', { gain: 0.4, pitch: 1.46 });
    }
    if (t >= 4.62 && !this.introCues.has('whip')) {
      this.introCues.add('whip');
      this.playSfx('whoosh', { gain: 0.5 });
    }
    this.renderer.updateCamera(this.engine, dt, { intro: true, introT: t });
    this.renderer.juice.update(dt);
    if (t >= DIRECTOR.INTRO_SECONDS) this.beginFight();
  }

  private beginFight(): void {
    this.phase = 'fight';
    this.exitT = 0;
    this.fightElapsed = 0;
    this.fightStartAt = this.timelineT;
    this.playSfx('bell_start', { gain: 0.78 });
    this.playSfx('crowd_roar', { gain: 0.32 });
    // FIGHT! launch burst on the exact clear frame: one dust ring per fighter.
    for (const b of this.engine.bodies) {
      if (!b.alive) continue;
      this.engine.spawnFx({ kind: 'clashStar', x: b.x, y: b.y, life: 0.28, size: 1.25, color: b.color, accent: b.color });
    }
    this.renderer.camera.posLambda = 6.2;
    this.renderer.camera.zoomLambda = 7.5;
  }

  /* ------------------------------ fight ----------------------------- */

  private beatAt=0;
  private beat=0;
  private stepFight(dt: number): void {
    if(this.stop.pause(this.engine,dt,this.testStop && this.engine.time>=2)){
      this.stillTime+=dt;
      if(this.stop.elapsed===0)this.playSfx('surge_stamp',{pitch:.94});
      return;
    }
    if(this.timelineT>=this.beatAt){
      const interval=this.engine.arenaSurge ? .34 : this.engine.territory.lockActive ? .44 : .64;
      this.sfx.play('ambient_pulse',{t:this.timelineT,gain:.12,pitch:this.beat++%4===3?82.4/55:1});
      this.beatAt=this.timelineT+interval;
    }
    this.exitT = Math.min(99, this.exitT + dt);
    this.fightElapsed += dt;
    // Zero active-combat hitstop / slow-mo: exactly one deterministic 60 Hz step per frame.
    this.engine.step();
    this.captures.tick(this.timelineT,this.engine.territory.flipsThisStep,dt,this.sfx,this.engine.finished);
    const events = this.engine.drainEvents();
    if (events.length > 0) this.processEvents(events);
    if (this.microZoomT > 0) this.microZoomT = Math.max(0, this.microZoomT - dt);
    const zoomBias = 0.08 * clamp(this.microZoomT / 0.28, 0, 1);
    this.renderer.updateCamera(this.engine, dt, { zoomBias });
    this.renderer.juice.update(dt);
    if (this.stampImpactAt>0&&this.timelineT>=this.stampImpactAt){
      this.stampImpactAt=-1;
      this.playSfx('surge_stamp');
      this.renderer.juice.addShake(1.0);
    }

    if (this.engine.finished) this.beginKo();
  }

  private processEvents(events: EngineEvent[]): void {
    this.renderer.juice.handleEvents(events, this.timelineT);
    const priority=(ev:EngineEvent)=>['evolution','surge_warning','surge_start','lock_start','victory','surge_orb_collect','supply_cut'].includes(ev.type)?0:ev.type==='hit'||ev.type==='shoot'?1:2;
    for (const ev of [...events].sort((a,b)=>priority(a)-priority(b))) {
      this.trackFact(ev);
      this.sfxForEvent(ev);
      this.bannerForEvent(ev);
    }
  }

  private trackFact(ev: EngineEvent): void {
    if (ev.type === 'hit' && !this.firstHitSeen) {
      const kind = ev.kind ?? 'melee';
      if (kind !== 'venom' && kind !== 'lava' && kind !== 'aura') {
        this.firstHitSeen = true;
        this.firstHitAt = this.timelineT;
      }
    } else if (ev.type === 'crate_spawn' && this.crateAt === null) {
      this.crateAt = this.timelineT;
    } else if (ev.type === 'sudden_death' && this.suddenAt === null) {
      this.suddenAt = this.timelineT;
    }
  }

  private sfxForEvent(ev: EngineEvent): void {
    const pan = this.panFor(ev.x);
    const t = this.timelineT;
    switch (ev.type) {
      case 'border_bounce':
        // Enemy border strike: 2-layer CC0 punch (low thump + sharp strike).
        {

          this.playSfx('border_hit',{pan,pitch:1+this.fxRng.range(-.06,.06),gain:this.fxRng.range(.82,.96)});
        }
        break;
      case 'wall_bounce':
        // Outer arena wall: CC0 wood clack with pitch randomized 0.94x-1.06x.
        {

          this.playSfx('wall_bounce',{pan,pitch:1+this.fxRng.range(-.06,.06),gain:this.fxRng.range(.82,.96)});
        }
        break;
      case 'evolution':
        this.playSfx('evolution_stinger',{gain:.9,pitch:1+Number(ev.value??1)*.08});break;
      case 'surge_warning':
        this.playSfx('surge_warning_stinger',{gain:.85});break;
      case 'surge_start':
        this.playSfx('surge_stinger',{gain:.95});break;
      case 'surge_orb_collect':
        this.playSfx('victory_chord',{gain:.42,pitch:1.28});break;
      case 'surge_orb_pop':
        this.playSfx('border_pop',{gain:.5});break;
      case 'surge_shockwave':
        this.playSfx('hammer_slam',{gain:.35,pitch:1.18});break;
      case 'knockback':
        this.playSfx('flesh_hit_pop',{pan,gain:.52});break;
      case 'supply_cut':
        {this.playSfx('hammer_slam',{gain:.32,pitch:.72});}break;
      case 'supply_reconnect':
        this.playSfx('scale_up_chime',{gain:.55});break;
      case 'lock_start':
        this.playSfx('lock_start_chime',{});break;
      case 'cell_lock':
        this.playSfx('lock_click',{});break;
      case 'hit': {
        const kind = ev.kind ?? 'melee';
        const arch = ev.side!==undefined ? this.engine.liveArchetype(ev.side) : 'sword';
        const pv = 1 + (this.fxRng.next() - 0.5) * 0.12;
        if (kind === 'beam') {

          this.playSfx('laser_zap', { pan, gain: 0.4, pitch: 1.2 * pv });
          break;
        }

        // Ascending combo pitch ladder: consecutive hits from the same side climb in pitch.
        if (ev.side === this.comboSide && t - this.lastComboAt < 1.1) this.comboCount = Math.min(15, this.comboCount + 1);
        else this.comboCount = 1;
        this.comboSide = ev.side ?? -1;
        this.lastComboAt = t;
        const comboPitch = (1 + (this.comboCount - 1) * 0.035) * pv;
        const heavy = !!ev.heavy;
        if (kind === 'slam') {
          this.playSfx('hammer_slam', { pan, gain: 0.78, pitch: (heavy ? 0.94 : 1) * pv });

          break;
        }
        if (kind === 'scythe' || arch === 'vampire') {
          this.playSfx('sword_slash', { pan, gain: 0.5, pitch: 0.82 * pv });
          this.playSfx('bat_screech', { pan, gain: 0.34, pitch: 0.9 * pv });
          break;
        }
        if (kind === 'venom' || arch === 'poison') {
          this.playSfx('poison_tick', { pan, gain: 0.36, pitch: pv });
          break;
        }
        if (kind === 'shock' || arch === 'magnet') {
          this.playSfx('magnet_pull', { pan, gain: 0.48, pitch: pv });

          break;
        }
        if (arch === 'sword') {
          this.playSfx('sword_slash', { pan, gain: 0.58, pitch: (heavy ? 0.9 : 1) * pv });

          break;
        }
        if (arch === 'dagger') {
          this.playSfx('dagger_flurry', { pan, gain: 0.46, pitch: pv });

          break;
        }
        if (arch === 'shield') {
          this.playSfx('shield_clang', { pan, gain: 0.62, pitch: (heavy ? 0.86 : 1) * pv });
          break;
        }
        if (arch === 'clone') {
          this.playSfx('clone_split', { pan, gain: 0.3, pitch: 0.9 * pv });
          break;
        }
        if (arch === 'boomerang') {
          this.playSfx('glaive_throw', { pan, gain: 0.44, pitch: pv });

          break;
        }
        if (arch === 'laser') {
          this.playSfx('laser_zap', { pan, gain: 0.44, pitch: 1.15 * pv });
          break;
        }
        if (arch === 'bow') {
          this.playSfx('arrow_shot', { pan, gain: 0.34, pitch: pv });

          break;
        }
        this.playSfx('morph_roll', { pan, gain: 0.34, pitch: comboPitch });

        break;
      }
      case 'wall_slam':
        this.playSfx('hammer_slam', { pan, gain: 0.78 });
        this.playSfx('flesh_hit_pop', { pan, gain: 0.56 });
        break;
      case 'parry':
        this.playSfx('parry_clang', { pan, gain: 0.74 });
        this.playSfx('weapon_clash', { pan, gain: 0.4, pitch: 1.12 });
        break;
      case 'reflect':
        this.playSfx('parry_clang', { pan, gain: 0.62 });
        break;
      case 'power_double': {
        const tier = Math.min(8, Math.log2(Math.max(1, ev.damage ?? 2)));
        const pitch = 0.96 + tier * 0.055;
        this.playSfx('scale_up_chime', { gain: 0.72, pitch });
        this.playSfx('buff_power', { gain: 0.58, pitch });
        break;
      }
      case 'power_tile_spawn':
        this.playSfx('mystery_crate_spawn', { pan, gain: 0.52 });
        break;
      case 'power_tile_collect':
        this.playSfx('buff_power', { pan, gain: 0.74 });
        if (ev.kind !== 'overclock') this.playSfx('hammer_slam', { pan, gain: 0.6, pitch: 1.08 });
        break;
      case 'shockwave':
        if (t - this.lastShockSfxAt > 0.12) {
          this.lastShockSfxAt = t;
          const g = ev.kind === 'counter' ? 0.64 : 0.48;
          this.playSfx('hammer_slam', { pan, gain: g, pitch: 1 });
        }
        break;
      case 'heal':
        if (ev.kind === 'lifesteal' && t - this.lastOrbSfxAt > 0.14) {
          this.lastOrbSfxAt = t;
          this.playSfx('vampire_orb', { pan, gain: 0.34, pitch: 0.9 + this.fxRng.next() * 0.25 });
        }
        break;
      case 'clash':
        this.playSfx('clash_hit', { pan, gain: 0.62 });
        break;
      case 'ricochet':
        this.playSfx('weapon_clash', { pan, gain: 0.44 });
        break;
      case 'shoot':
        if (ev.kind === 'dagger') this.playSfx('dagger_flurry',{pan,gain:.46});
        else if (ev.kind === 'arrow'||ev.kind==='bow') this.playSfx('arrow_shot', { pan, gain: 0.32, pitch: 1 + (this.fxRng.next() - 0.5) * 0.14 });
        else if (ev.kind === 'boomerang') this.playSfx('glaive_throw', { pan, gain: 0.4, pitch: 1 + (this.fxRng.next() - 0.5) * 0.12 });
        else if (ev.kind === 'laser') this.playSfx('laser_zap', { pan, gain: 0.42, pitch: 1.1 });
        else if (ev.kind === 'bat') this.playSfx('bat_screech', { pan, gain: 0.26, pitch: 0.9 + this.fxRng.next() * 0.25 });
        break;
      case 'clone_spawn':
        {

          this.playSfx('clone_split', { pan, gain: 0.42, pitch: 1 + (this.fxRng.next() - 0.5) * 0.14 });
        }
        break;
      case 'ko': {
        // Earlier eliminations in a multi-fighter match do not enter the final slice.
        if(this.engine.finished || ev.side===undefined)break;
        const body=this.engine.getPrimary(ev.side);
        if(!body)break;
        this.renderer.markElimination(body.x,body.y,this.engine.time,body.accent);
        this.renderer.juice.shatter(body,SHARDS,{rim:true});
        this.renderer.juice.addShake(Math.sqrt(1.5));
        this.playSfx('ko_shatter',{pan,gain:.86});
        break;
      }
      case 'mini_ko':
        {

          this.playSfx('flesh_hit_pop', { pan, gain: 0.3, pitch: 1.1 });
        }
        break;
      case 'crate_spawn':
        this.playSfx('mystery_crate_spawn', { gain: 0.74 });
        break;
      case 'crate_collect':
        this.playSfx('buff_power', { pan, gain: 0.72 });
        break;
      case 'sudden_death':
        this.playSfx('sudden_death_alarm', { gain: 0.72 });
        break;
      case 'damage_scale':
        this.playSfx('buff_power', { gain: 0.44 });
        break;
      case 'lava_spread':
        if (t - this.lastLavaSfxAt > 0.5) {
          this.lastLavaSfxAt = t;
          this.playSfx('lava_sizzle', { gain: 0.42 });
        }
        break;
      case 'weapon_swap':
        if (t - this.lastSwapSfxAt > 0.3) {
          this.lastSwapSfxAt = t;
          this.playSfx('morph_roll', { pan, gain: 0.5, pitch: 1 + (this.fxRng.next() - 0.5) * 0.1 });
          this.playSfx('switch_whoosh', { pan, gain: 0.36 });
        }
        break;
      case 'scale':
        if (t - this.lastScaleSfxAt > 0.24) {
          this.lastScaleSfxAt = t;
          this.playSfx('scale_up_chime', { pan, gain: 0.22 });
        }
        break;
      case 'repel':
        if (t - this.lastRepelSfxAt > 0.3) {
          this.lastRepelSfxAt = t;
          this.playSfx('whoosh', { pan, gain: 0.28 });
        }
        break;
      default:
        break;
    }
  }

  private bannerForEvent(ev: EngineEvent): void {
    if(ev.type==='surge_start'){
      // No flat banner strip: the 30s stamp / later hanging tag is the surge callout.
      {
        const at=this.timelineT+0.15;
        this.stampImpactAt=at;
      }
    }
    if(ev.type==='sudden_death')this.setMicro(.55);
  }

  /* -------------------------------- KO ------------------------------ */

  private beginKo(): void {
    this.phase = 'ko';
    this.koT = 0;this.renderer.koAge=0;
    this.koTimelineT = this.timelineT;
    this.microZoomT = 0;

    const winnerSide = this.engine.winnerSide ?? 0;
    const loserSide = this.engine.loserBody?.side ?? (winnerSide===0?1:0);
    const winnerId = this.engine.defs[winnerSide].id;
    const loserId = this.engine.defs[loserSide].id;

    this.engine.drainEvents();
    const { data: after, summary: res } = applyMatchResult(this.leaderboardBefore,winnerId,loserId,new Date().toISOString(),this.engine.defs.flatMap((d,i)=>i!==winnerSide&&i!==loserSide?[d.id]:[]),false);
    this.lbAfter = after;
    this.resSummary = res;
    const rowsBefore = rankedEntries(this.leaderboardBefore);
    const rowsAfter: RankedEntry[] = rankedEntries(after);
    const winnerDef = {...(getFighter(winnerId)??this.engine.defs[winnerSide]),color:this.engine.sideColors[winnerSide]};
    const loserDef = {...(getFighter(loserId)??this.engine.defs[loserSide]),color:this.engine.sideColors[loserSide]};
    this.outroData = {
      summary: res,
      rowsBefore,
      rowsAfter,
      leaderboardBefore: this.leaderboardBefore,
      leaderboardAfter: after,
      winnerDef,
      loserDef,
      hasWinnerStrip: !rowsAfter.slice(0, 5).some((r) => r.id === winnerId),
    };

    this.koFinale = isKnockoutFinish(this.engine);
    this.strikes=0;
    this.playSfx('whoosh',{gain:.75});
    this.renderer.camera.posLambda = 8;
    this.renderer.camera.zoomLambda = 10;
  }

  private stepKo(dt: number): void {
    this.koT += dt;
    this.renderer.koAge=this.koT;
    const foes=targets(this.engine);
    this.renderer.juice.update(dt);
    while(this.strikes<foes.length && this.koT>=contact(this.strikes)){
      const i=this.strikes++, point=impact(this.engine,i);
      this.renderer.juice.shatter({...foes[i],...point},SHARDS,{rim:true});
      this.renderer.juice.addShake(Math.sqrt(1.5));
      this.playSfx('blade_slice',{pan:this.panFor(point.x)});
      this.playSfx('ko_shatter',{pan:this.panFor(point.x),gain:.86});
    }
    const reveal=scoreAt(this.engine);
    const age=this.koT-reveal-.25;
    if(age>=0&&age<.8&&Math.floor(age*15)>Math.floor((age-dt)*15))
      this.playSfx('tile_pop',{pitch:.94+age*.16,gain:.42});
    if(age>=.8&&age-dt<.8){
      this.playSfx('card_drop_thud',{gain:.9});
      this.playSfx('victory_chord',{});
    }
    this.renderer.camera.update(dt, this.renderer.juice.shake, this.opts.seed + this.frame);
    if (this.koT >= DIRECTOR.KO_SLOWMO_SECONDS) this.beginOutro();
  }

  /* ------------------------------ outro ----------------------------- */

  private beginOutro(): void {
    this.phase = 'outro';
    this.outroT = 0;
    this.outroStartedAt = this.timelineT;
    this.cards.reset();
    this.cards.floorY = OUTRO_GEOM.cardsFloorY;
    this.outroCues.clear();
  }

  private cue(key: string, at: number, fn: () => void): void {
    if (this.outroT >= at && !this.outroCues.has(key)) {
      this.outroCues.add(key);
      fn();
    }
  }

  private stepOutro(dt: number): void {
    this.outroT += dt;
    const t = this.outroT;
    this.renderer.juice.update(dt * 0.5);
    this.cards.update(dt);

    const cam = this.renderer.camera;
    const winner = this.engine.winnerBody ?? this.engine.getPrimary(this.engine.winnerSide ?? 0);
    if (winner) {
      cam.posLambda = 2.4;
      cam.zoomLambda = 3;
      cam.setTarget(winner.x, winner.y, 1.05);
    }
    cam.update(dt, this.renderer.juice.shake, this.opts.seed + this.frame);

    this.cue('lb_in', 0, () => {
      this.playSfx('whoosh', { gain: 0.5 });
    });
    for(let i=0;i<Math.min(5,this.outroData?.rowsAfter.length??0);i++){
      this.cue('row_'+i,.49+i*.075,()=>this.playSfx('card_drop_thud',{gain:.46,pitch:.95+i*.03}));
    }
    this.cue('strip_in', 1.28, () => {
      this.playSfx('scale_up_chime', { gain: 0.28 });
    });
    this.cue('next_in', 1.39, () => {
      this.playSfx('card_drop_thud', { gain: 0.36, pan: 0.25, pitch: 1.08 });
    });
    this.cue('stamp',1.06,()=>this.playSfx('surge_stamp',{gain:.66}));
    this.cue('rank', 1.0, () => {
      const r = this.resSummary;
      if (!r) return;
      if (r.rankUp) {
        this.playSfx('rank_up_fanfare', { gain: 0.74 });
        this.playSfx('crowd_roar', { gain: 0.3 });
      } else {
        this.playSfx('scale_up_chime', { gain: 0.36 });
      }
    });
    this.cue('bait', DIRECTOR.COMMENT_BAIT_SECONDS+.23, () => {
      this.playSfx('card_drop_thud', { gain: 0.86 });
      this.playSfx('whoosh', { gain: 0.36 });
    });
    this.cue('bait_words1', DIRECTOR.COMMENT_BAIT_SECONDS + 0.22, () => {
      this.playSfx('scale_up_chime', { gain: 0.26 });
    });

    if (t >= DIRECTOR.OUTRO_SECONDS) this.finish();
  }

  private finish(): void {
    this.phase = 'finished';
    this.finalDuration = this.timelineT;
    const info = this.finalizeResult();
    this.opts.onComplete?.(info);
  }

  private finalizeResult(): DirectorResult {
    if (this.resultInfo) return this.resultInfo;
    const d = this.outroData;
    if (!d || !this.lbAfter || !this.resSummary) throw new Error('Director result requested before knockout');
    const summary = this.engine.summary();
    const facts: ScriptFacts = {
      fightStart: this.fightStartAt,
      firstHitT: this.firstHitAt ?? (summary.firstHitTime !== null ? this.fightStartAt + summary.firstHitTime : null),
      crateT: this.crateAt ?? (summary.crateSpawnTime !== null ? this.fightStartAt + summary.crateSpawnTime : null),
      suddenT: this.suddenAt ?? (summary.suddenDeathTime !== null ? this.fightStartAt + summary.suddenDeathTime : null),
      koT: this.koTimelineT,
      koEngineTime: summary.duration,
      outroStart: this.outroStartedAt,
      totalDuration: this.finalDuration,
    };
    const matchId = makeMatchId(this.opts.defA,this.opts.defB,this.opts.seed,[...this.engine.defs.slice(2).map(d=>d.id),...(this.opts.chaos==='standard'?[]:[this.opts.chaos])].join('_'));
    const script = buildMatchScript({
      defA: this.opts.defA,
      defB: this.opts.defB,
      chaos: this.opts.chaos,
      seed: this.opts.seed,
      summary,
      facts,
      leaderboardBefore: this.leaderboardBefore,
      leaderboardAfter: this.lbAfter,
      result: this.resSummary,
      matchId,
    });
    this.resultInfo = {
      matchId,
      winnerId: d.summary.winnerId,
      loserId: d.summary.loserId,
      chaos: this.opts.chaos,
      seed: this.opts.seed,
      arenaTheme: this.arenaTheme,
      summary,
      facts,
      leaderboardBefore: this.leaderboardBefore,
      leaderboardAfter: this.lbAfter,
      result: d.summary,
      ranksBefore: { ...this.ranksBefore },
      script,
      totalDuration: facts.totalDuration,
      frames: this.frame,
    };
    return this.resultInfo;
  }

  /** Convenience: build the script even if called right after the KO (for live UI). */
  buildPendingScript(): MatchScript | null {
    if (!this.outroData) return null;
    if (this.resultInfo) return this.resultInfo.script;
    return null;
  }
}

export { titleName as titleCasePower };
