import { SfxEngine, type SfxType } from '../audio/sfxEngine';
import { DT, DIRECTOR } from '../config/layout';
import { defaultArenaForChaos, getChaosRule } from '../fighters/chaosRules';
import { getFighter } from '../fighters/registry';
import { type ArenaTheme, type ChaosRuleDef, type ChaosRuleId, type FighterDef } from '../fighters/types';
import { MatchEngine, SURGE_LABELS, EVOLUTION_STAGES, type ArenaSurgeKind, type EngineEvent, type MatchSummary } from '../physics/engine';
import { clamp, Rng } from '../physics/rng';
import { PhysicsCards } from '../render25d/physicsCards';
import { WorldRenderer } from '../render25d/worldRenderer';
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
 * Shorts Director timeline (File 03):
 *   intro 4.0s → live deterministic physics (uncapped) → 1.2s KO slow-mo →
 *   6.5s outro (leaderboard + remaining strip + next fight + comment bait).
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

  private readonly rankA: number | null;
  private readonly rankB: number | null;
  private readonly ranksBefore: Record<string, number>;
  private bannerSeq = 0;
  private lastSupplyShowcase=-100;

  // Cue bookkeeping (deterministic, frame-based).
  private introCues = new Set<string>();
  private outroCues = new Set<string>();
  private microZoomT = 0;
  private lastHitSfxAt = -10;
  private lastScaleSfxAt = -10;
  private lastSwapSfxAt = -10;
  private lastLavaSfxAt = -10;
  private lastRepelSfxAt = -10;
  private lastCloneSfxAt = -10;
  private lastMiniSfxAt = -10;
  private lastSwapBannerAt = -10;
  private lastLavaBannerAt = -10;
  private comboCount = 0;
  private comboSide = -1;
  private lastComboAt = -10;

  private lastTileTickAt=-10;
  private lastBorderPopAt=-10;
  private lastOrbSfxAt = -10;
  private lastShockSfxAt = -10;

  // Actual moment tracking for the generated script.
  private firstHitAt: number | null = null;
  private firstHitSeen = false;
  private crateAt: number | null = null;
  private clutchAt: number | null = null;
  private suddenAt: number | null = null;
  private fightStartAt: number = DIRECTOR.INTRO_SECONDS;
  private koTimelineT = 0;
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
    this.rankA = this.rankBadge(opts.defA);
    this.rankB = this.rankBadge(opts.defB);

    // Open on the centered 1.03x intro push (clamped 1.00 → 1.08 micro-zoom camera).
    this.renderer.camera.snap(540, 895, 1.03);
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
    this.renderer.render(ctx, this.engine, this.timelineT);
    this.hud.draw(ctx, this.hudState());
  }

  hudState(): HudState {
    return {
      phase: this.phase,
      introT: this.introT,
      exitT: this.exitT,
      fightElapsed: this.fightElapsed,
      koT: this.koT,
      outroT: this.phase === 'finished' ? Math.max(this.outroT, DIRECTOR.OUTRO_SECONDS) : this.outroT,
      timelineT: this.timelineT,
      dt: DT,
      defA: this.opts.defA,
      defB: this.opts.defB,
      chaos: this.chaos,
      engine: this.engine,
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

  private sfxTriggerTimes:number[]=[];

  private playSfx(type: SfxType, opts: { pan?: number; gain?: number; pitch?: number } = {}): void {
    // Audio throttle: max 3 SFX triggers per 50 ms so huge slams/swarms never overload WebAudio.
    this.sfxTriggerTimes=this.sfxTriggerTimes.filter(t=>this.timelineT-t<.05-1e-8);
    if(this.sfxTriggerTimes.length>=3)return;
    this.sfxTriggerTimes.push(this.timelineT);
    this.sfx.play(type, { t: this.timelineT, pan: opts.pan ?? 0, gain: opts.gain, pitch: opts.pitch });
  }

  private panFor(x: number | undefined): number {
    return clamp(((x ?? 540) - 540) / 540, -1, 1) * 0.65;
  }

  private addBanner(kind: string, title: string, subtitle: string | undefined, color: string, duration: number): void {
    this.banners=this.banners.filter(b=>b.startT+b.duration>this.timelineT);
    const timed=['arena_start','surge_warning','surge_start','lock_start','final_countdown','weapon_swap'].includes(kind);
    const supply=kind==='supply_unstable'||kind==='supply_reconnect';
    if(supply){
      if(this.timelineT-this.lastSupplyShowcase<3||this.banners.length>0)return;
      this.lastSupplyShowcase=this.timelineT;
    }
    if(timed){
      // Clock-driven events announce on the exact frame, even when an
      // evolution or repeated supply-line warning is already on screen.
      const queued=this.banners.filter(b=>b.kind==='evolution'&&(b.startT>=this.timelineT||this.timelineT-b.startT<.6));
      this.banners=[{id:++this.bannerSeq,kind,title,subtitle,color,startT:this.timelineT,duration}];
      let at=this.timelineT+duration+.035;
      for(const b of queued){this.banners.push({...b,startT:at});at+=b.duration+.035;}
      return;
    }
    const startT=Math.max(this.timelineT,...this.banners.map(b=>b.startT+b.duration+.035));
    this.banners.push({ id: ++this.bannerSeq, kind, title, subtitle, color, startT, duration });
  }

  private setMicro(sec: number): void {
    this.microZoomT = Math.max(this.microZoomT, sec);
  }

  /* ------------------------------ intro ----------------------------- */

  private stepIntro(dt: number): void {
    this.introT += dt;
    const t = this.introT;
    if (!this.introCues.has('banner')) {
      this.introCues.add('banner');
      this.playSfx('card_drop_thud', { gain: 0.95 });
    }
    if (t >= 0.5 && !this.introCues.has('cardL')) {
      this.introCues.add('cardL');
      this.playSfx('card_drop_thud', { pan: -0.55, gain: 0.82 });
    }
    if (t >= 0.62 && !this.introCues.has('cardR')) {
      this.introCues.add('cardR');
      this.playSfx('card_drop_thud', { pan: 0.55, gain: 0.82 });
    }
    if (t >= .65 && !this.introCues.has('pick')) {
      this.introCues.add('pick');
      this.playSfx('whoosh', { gain: 0.5 });
      this.playSfx('scale_up_chime', { gain: 0.34 });
    }
    if (t >= 1.15 && !this.introCues.has('count2')) {
      this.introCues.add('count2');
      this.playSfx('card_drop_thud', { gain: 0.28, pitch: 1.18 });
    }
    if (t >= 1.65 && !this.introCues.has('count1')) {
      this.introCues.add('count1');
      this.playSfx('card_drop_thud', { gain: 0.32, pitch: 1.32 });
    }
    if (t >= 2.15 && !this.introCues.has('fight')) {
      this.introCues.add('fight');
      this.playSfx('scale_up_chime', { gain: 0.4 });
      this.playSfx('card_drop_thud', { gain: 0.36, pitch: 1.45 });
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
    this.addBanner('arena_start',this.arenaTheme.toUpperCase()+' ARENA',this.engine.sideCount+' FIGHTERS · '+this.chaos.name,'#f8d78b',1.05);
    this.playSfx('bell_start', { gain: 0.78 });
    this.playSfx('crowd_roar', { gain: 0.32 });
    this.renderer.camera.posLambda = 6.2;
    this.renderer.camera.zoomLambda = 7.5;
  }

  /* ------------------------------ fight ----------------------------- */

  private stepFight(dt: number): void {
    this.exitT = Math.min(99, this.exitT + dt);
    this.fightElapsed += dt;
    this.engine.step();
    const events = this.engine.drainEvents();
    if (events.length > 0) this.processEvents(events);
    if (this.microZoomT > 0) this.microZoomT = Math.max(0, this.microZoomT - dt);
    const zoomBias = 0.08 * clamp(this.microZoomT / 0.28, 0, 1);
    this.renderer.updateCamera(this.engine, dt, { zoomBias });
    this.renderer.juice.update(dt);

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
    } else if (ev.type === 'clutch' && this.clutchAt === null) {
      this.clutchAt = this.timelineT;
    } else if (ev.type === 'sudden_death' && this.suddenAt === null) {
      this.suddenAt = this.timelineT;
    }
  }

  private sfxForEvent(ev: EngineEvent): void {
    const pan = this.panFor(ev.x);
    const t = this.timelineT;
    switch (ev.type) {
      case 'border_bounce':
      case 'wall_bounce':
        if(t-this.lastBorderPopAt>=0.035){
          this.lastBorderPopAt=t;
          this.playSfx('border_pop',{pan,pitch:1+this.fxRng.range(-.08,.08)});
        }
        break;
      case 'cell_flip':
        // Coalesce bursts to one tactile tick per frame, <= 3 in any 50ms.
        if(t-this.lastTileTickAt>=0.025){
          this.lastTileTickAt=t;
          this.playSfx('tile_tick',{gain:.3,pitch:1+this.fxRng.range(-.08,.08)});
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
        if(t-this.lastBorderPopAt>=.05){this.lastBorderPopAt=t;this.playSfx('hammer_slam',{gain:.32,pitch:.72});}break;
      case 'supply_reconnect':
        this.playSfx('scale_up_chime',{gain:.55});break;
      case 'lock_start':
        this.playSfx('lock_start_chime',{});break;
      case 'cell_lock':
        this.playSfx('lock_click',{});break;
      case 'final_countdown':
        this.playSfx('countdown_tick',{pitch:1+(3-Number(ev.value??3))*.12});break;
      case 'final_count':
        this.playSfx('lock_start_chime',{});break;
      case 'victory':
        this.playSfx('victory_chord',{});break;
      case 'hit': {
        const kind = ev.kind ?? 'melee';
        const arch = ev.side!==undefined ? this.engine.liveArchetype(ev.side) : 'sword';
        const pv = 1 + (this.fxRng.next() - 0.5) * 0.12;
        if (kind === 'beam') {
          if (t - this.lastHitSfxAt < 0.06) break;
          this.lastHitSfxAt = t;
          this.playSfx('laser_zap', { pan, gain: 0.4, pitch: 1.2 * pv });
          break;
        }
        if (t - this.lastHitSfxAt < 0.055) break;
        this.lastHitSfxAt = t;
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
        this.playSfx('weapon_clash', { pan, gain: 0.5 });
        break;
      case 'ricochet':
        this.playSfx('weapon_clash', { pan, gain: 0.44 });
        break;
      case 'shoot':
        if (ev.kind === 'arrow') this.playSfx('arrow_shot', { pan, gain: 0.32, pitch: 1 + (this.fxRng.next() - 0.5) * 0.14 });
        else if (ev.kind === 'boomerang') this.playSfx('glaive_throw', { pan, gain: 0.4, pitch: 1 + (this.fxRng.next() - 0.5) * 0.12 });
        else if (ev.kind === 'laser') this.playSfx('laser_zap', { pan, gain: 0.42, pitch: 1.1 });
        else if (ev.kind === 'bat') this.playSfx('bat_screech', { pan, gain: 0.26, pitch: 0.9 + this.fxRng.next() * 0.25 });
        break;
      case 'clone_spawn':
        if (t - this.lastCloneSfxAt > 0.2) {
          this.lastCloneSfxAt = t;
          this.playSfx('clone_split', { pan, gain: 0.42, pitch: 1 + (this.fxRng.next() - 0.5) * 0.14 });
        }
        break;
      case 'mini_ko':
        if (t - this.lastMiniSfxAt > 0.07) {
          this.lastMiniSfxAt = t;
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
    switch (ev.type) {
      case 'evolution':{
        const side=ev.side??0, stage=Number(ev.value??1);
        this.addBanner('evolution',EVOLUTION_STAGES[stage]??'EVOLUTION',this.engine.defs[side].name+' · EVOLUTION',this.engine.sideColors[side],1.05);
        break;
      }
      case 'surge_warning':
        this.addBanner('surge_warning','SURGE INCOMING','NEXT · '+SURGE_LABELS[ev.value as ArenaSurgeKind],'#ffda75',1.05);break;
      case 'surge_start':
        this.addBanner('surge_start',SURGE_LABELS[ev.value as ArenaSurgeKind],'CHAOS SURGE · 5 SECONDS','#85e9ff',1.05);break;
      case 'surge_orb_collect':
        this.addBanner('overdrive','OVERDRIVE',this.engine.defs[ev.side??0].name+' · 5 SECONDS','#ffe5a3',1.05);break;
      case 'lock_start':
        this.addBanner('lock_start','LOCK-IN','10s HOLD · LOCK HALF TO WIN','#f9d989',1.05);break;
      case 'supply_unstable':
        if(!this.banners.some(b=>b.kind==='supply_unstable'&&b.startT+b.duration>this.timelineT))this.addBanner('supply_unstable','SUPPLY LINE CUT','RECONNECT WITHIN 3s','#ffc268',1.05);break;
      case 'supply_reconnect':
        if(!this.banners.some(b=>b.kind==='supply_reconnect'&&b.startT+b.duration>this.timelineT))this.addBanner('supply_reconnect','RECONNECTED','TERRITORY SAVED','#96ffcd',1.05);break;
      case 'final_countdown':
        if(ev.value==='3')this.addBanner('final_countdown','FINAL COUNT','CURRENT + AVERAGE CELLS','#e5edff',1.05);break;
      case 'sudden_death':
        this.addBanner('sudden_death', 'SUDDEN DEATH!', 'WALLS CLOSING · CAPTURE SURGE', '#ff5a4e', 1.85);
        this.setMicro(0.55);
        break;
      case 'weapon_swap':
        if (this.timelineT - this.lastSwapBannerAt > 1.25) {
          this.lastSwapBannerAt = this.timelineT;
          this.addBanner('weapon_swap', 'WEAPON SWAP!', 'WEAPONS & POWERS EXCHANGED', '#32d6ff', 1.35);
        }
        break;
      case 'lava_spread':
        if (this.timelineT - this.lastLavaBannerAt > 1.5) {
          this.lastLavaBannerAt = this.timelineT;
          this.addBanner('lava_spread', 'LAVA CLOSING IN!', 'PUSH TOWARD THE CENTER!', '#ff7a2f', 1.15);
          this.setMicro(0.3);
        }
        break;
      default:
        break;
    }
  }

  /* -------------------------------- KO ------------------------------ */

  private beginKo(): void {
    this.phase = 'ko';
    this.koT = 0;
    this.koTimelineT = this.timelineT;
    this.microZoomT = 0;

    const winnerSide = this.engine.winnerSide ?? 0;
    const loserSide = this.engine.loserBody?.side ?? (winnerSide===0?1:0);
    const winnerId = this.engine.defs[winnerSide].id;
    const loserId = this.engine.defs[loserSide].id;

    this.engine.drainEvents();
    const { data: after, summary: res } = applyMatchResult(this.leaderboardBefore,winnerId,loserId,new Date().toISOString(),this.engine.defs.flatMap((d,i)=>i!==winnerSide&&i!==loserSide?[d.id]:[]),(this.engine.summary().lowestTerritoryPct?.[winnerSide]??100)<25);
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

    const loser = this.engine.loserBody;
    const winner = this.engine.winnerBody ?? this.engine.getPrimary(winnerSide);
    if (loser) this.renderer.juice.shatter(loser, 22);
    this.renderer.juice.confetti(winner?.x ?? 540, winner?.y ?? 895, 72);
    this.renderer.juice.addFlash(0.42);
    this.renderer.juice.addShake(1.2);
    this.playSfx('ko_shatter', { pan: this.panFor(loser?.x), gain: 0.95 });
    this.playSfx('crowd_roar', { gain: 0.5 });
    this.renderer.camera.posLambda = 8;
    this.renderer.camera.zoomLambda = 10;
    this.renderer.camera.setTarget(540, 895, 1.08);
  }

  private stepKo(dt: number): void {
    this.koT += dt;
    // 2.2s slow-motion victory celebration (0.35x time dilation).
    this.renderer.juice.update(dt * 0.35);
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
    this.cue('rows_land', 0.52, () => {
      this.playSfx('card_drop_thud', { gain: 0.42, pitch: 0.95 });
    });
    this.cue('strip_in', 0.62, () => {
      this.playSfx('scale_up_chime', { gain: 0.28 });
    });
    this.cue('next_in', 0.86, () => {
      this.playSfx('card_drop_thud', { gain: 0.36, pan: 0.25, pitch: 1.08 });
    });
    this.cue('rank', 1.66, () => {
      const r = this.resSummary;
      if (!r) return;
      if (r.rankUp) {
        this.playSfx('rank_up_fanfare', { gain: 0.74 });
        this.playSfx('crowd_roar', { gain: 0.3 });
      } else {
        this.playSfx('scale_up_chime', { gain: 0.36 });
      }
    });
    this.cue('bait', DIRECTOR.COMMENT_BAIT_SECONDS, () => {
      this.playSfx('card_drop_thud', { gain: 0.86 });
      this.playSfx('whoosh', { gain: 0.36 });
    });
    this.cue('bait_words1', DIRECTOR.COMMENT_BAIT_SECONDS + 0.24, () => {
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
      clutchT: this.clutchAt ?? (summary.clutchTime !== null ? this.fightStartAt + summary.clutchTime : null),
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
