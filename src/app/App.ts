import { POWER_LABELS } from '../fighters/powerLabels';
import { SfxEngine } from '../audio/sfxEngine';
import { DT } from '../config/layout';
import { ensureFontsLoaded } from '../config/typography';
import { Director, type DirectorResult } from '../director/timeline';
import { CHAOS_RULES, defaultArenaForChaos, getChaosRule, isChaosRuleId } from '../fighters/chaosRules';
import {
  getFighter,
  getStarterFallback,
  listAllFighters,
  loadCustomFightersFromData,
  registerCustomFighters,
} from '../fighters/registry';
import type { ChaosRuleId, CustomFighterJson, FighterDef } from '../fighters/types';
import { adService, BASE_CUSTOM_SLOTS, MAX_CUSTOM_SLOTS, type RewardedPlacement } from '../monetization/adService';
import {
  clearStoredLeaderboard,
  defaultLeaderboard,
  fetchLeaderboardData,
  LB_STORAGE_KEY,
  nextMatchup,
  normalizeLeaderboard,
  rankedEntries,
  saveLeaderboardToStorage,
  type LeaderboardData,
} from '../state/leaderboard';
import { matchPalette } from "../fighters/colors";
import { drawFighterBadge } from '../render25d/spriteStack';
import { clear, h, ICONS, svgIcon } from '../ui/dom';

/** V2: real game-icons.net (CC BY 3.0) weapon SVGs used on cards, previews and the roster. */
const ICON_SLUGS = new Set(['sword', 'dagger', 'hammer', 'bow', 'clone', 'shield', 'boomerang', 'laser', 'magnet', 'poison', 'vampire', 'wildcard']);
function weaponIconUrl(archetype: string): string {
  return `assets/weapons/${ICON_SLUGS.has(archetype) ? archetype : 'wildcard'}.png`;
}

const SAVED_CUSTOM_KEY = 'arena_chaos_custom_fighters_v1';
const CUSTOM_ARCHETYPES: Array<{ value: string; label: string }> = [
  { value: 'melee', label: 'Melee Bruiser' },
  { value: 'ranged', label: 'Ranged Archer' },
  { value: 'scythe', label: 'Life-Steal Scythe' },
  { value: 'aura', label: 'Magnet Aura' },
  { value: 'shield', label: 'Parry Shield' },
  { value: 'poison', label: 'Venom Striker' },
];
const SCALING_OPTIONS: Array<{ value: string; label: string }> = [
  { value: 'damage', label: '+DMG per hit' },
  { value: 'speed', label: '+SPEED per hit' },
  { value: 'size', label: '+SIZE per hit' },
];

function randomSeed(): number {
  return (Math.floor(Math.random() * 0x7fffffff) + 1) >>> 0;
}

function slugify(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 18) || 'fighter';
}

interface SandboxState {
  a: string;
  b: string;
  c: string;
  d: string;
  sides: 2|3|4;
  chaos: ChaosRuleId;
  seed: string;
}

interface SavedCustom {
  entry: CustomFighterJson;
}

export class App {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private stageWrap: HTMLDivElement;
  private uiRoot: HTMLDivElement;
  private modalRoot: HTMLDivElement;
  private toastRoot: HTMLDivElement;
  private controls: HTMLDivElement;
  private btnPause: HTMLButtonElement | null = null;
  private exportCancelled = false;

  private sfx = new SfxEngine(20261230);
  private leaderboard: LeaderboardData = normalizeLeaderboard(null);
  private fileCustom: CustomFighterJson[] = [];
  private savedCustom: SavedCustom[] = [];

  private director: Director | null = null;
  private mode: 'menu' | 'match' = 'menu';
  private directorMode = false;
  private paused = false;
  private raf = 0;
  private lastTs = 0;
  private acc = 0;
  private muted = false;
  private resultTimer: number | null = null;

  private sandbox: SandboxState = { a: 'sword', b: 'hammer', c:'clone', d:'vampire', sides:2, chaos: 'standard', seed: '' };
  private pickSlot: 'a' | 'b' | 'c' | 'd' = 'a';
  private safeGuides = false;
  private qaFastForward = 0;
  private qaPause = false;
  private portraitCache = new Map<string, string>();

  constructor(root: HTMLElement) {
    this.canvas = h('canvas', { id: 'stage', width: 1080, height: 1920, 'aria-label': 'Arena Chaos battle stage' });
    const c = this.canvas.getContext('2d', { alpha: false });
    if (!c) throw new Error('Canvas 2D is not supported in this browser');
    this.ctx = c;
    this.stageWrap = h('div', { id: 'stage-wrap', class: 'hidden' }, this.canvas);
    this.uiRoot = h('div', { id: 'ui-root' });
    this.controls = h('div', { id: 'match-controls', class: 'match-controls hidden' });
    this.modalRoot = h('div', { id: 'modal-root' });
    this.toastRoot = h('div', { id: 'toast-root' });
    root.append(this.stageWrap, this.controls, this.uiRoot, this.modalRoot, this.toastRoot);
  }

  /** Android hardware back button. Returns true when the app handled it. */
  onNativeBack(): boolean {
    if (this.modalRoot.childElementCount > 0) {
      if (this.directorMode) {
        window.location.href = window.location.pathname;
        return true;
      }
      return true;
    }
    if (this.mode === 'match' && !this.directorMode) {
      this.quitMatch();
      return true;
    }
    if (this.mode === 'menu' && this.uiRoot.querySelector('.screen-head button')) {
      this.showHome();
      return true;
    }
    return false;
  }

  /* ------------------------------ boot ------------------------------- */

  async init(params: URLSearchParams): Promise<void> {
    await ensureFontsLoaded();
    const isDirector = params.get('mode') === 'director';
    this.directorMode = isDirector;

    // 1. Custom fighters: committed fan entries + locally saved creations.
    const file = await loadCustomFightersFromData();
    this.fileCustom = Array.isArray(file.fighters) ? file.fighters : [];
    this.loadSavedCustom();
    this.applyCustomRegistry();

    // 2. Leaderboard snapshot.
    if (isDirector) {
      this.leaderboard = await fetchLeaderboardData();
    } else {
      let stored: LeaderboardData | null = null;
      try {
        const raw = localStorage.getItem(LB_STORAGE_KEY);
        if (raw) stored = normalizeLeaderboard(JSON.parse(raw) as Partial<LeaderboardData>);
      } catch {
        stored = null;
      }
      this.leaderboard = stored ?? (await fetchLeaderboardData());
    }
    this.leaderboard = normalizeLeaderboard(this.leaderboard);

    if (isDirector) {
      // QA / screenshot hook: fast-forward the deterministic timeline and optionally pause on that frame.
      const ff = Number.parseFloat(params.get('ff') ?? '0');
      this.qaFastForward = Number.isFinite(ff) && ff > 0 ? ff : 0;
      this.qaPause = params.get('pause') === '1';
      const a = params.get('a') ?? 'sword';
      const b = params.get('b') ?? 'hammer';
      const chaosRaw = params.get('chaos') ?? 'standard';
      const chaos: ChaosRuleId = isChaosRuleId(chaosRaw) ? chaosRaw : 'standard';
      const seed = Number.parseInt(params.get('seed') ?? '42', 10);
      const arenaRaw = params.get('arena');
      const arena = arenaRaw === 'wood' || arenaRaw === 'stone' || arenaRaw === 'lava' || arenaRaw === 'ice' ? arenaRaw : undefined;
      this.startMatch({
        a: getFighter(a) ? a : 'sword',
        b: getFighter(b) ? b : 'hammer',
        c:params.get('c')??undefined,d:params.get('d')??undefined,
        chaos,
        seed: Number.isFinite(seed) && seed > 0 ? seed : 42,
        arena,
        showSafe: params.get('safe') === '1',
      });
      return;
    }
    this.showHome();
  }

  /* --------------------------- custom fighters ----------------------- */

  private loadSavedCustom(): void {
    try {
      if (typeof localStorage === 'undefined') return;
      const raw = localStorage.getItem(SAVED_CUSTOM_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as unknown;
      if (Array.isArray(parsed)) {
        this.savedCustom = parsed.filter((e): e is CustomFighterJson => !!e && typeof e === 'object' && typeof (e as CustomFighterJson).name === 'string').map((entry) => ({ entry }));
      }
    } catch {
      this.savedCustom = [];
    }
  }

  private persistSavedCustom(): void {
    try {
      if (typeof localStorage !== 'undefined') localStorage.setItem(SAVED_CUSTOM_KEY, JSON.stringify(this.savedCustom.map((s) => s.entry)));
    } catch {
      // ignore storage errors
    }
  }

  private applyCustomRegistry(): void {
    const entries: CustomFighterJson[] = [...this.fileCustom, ...this.savedCustom.map((s) => s.entry)];
    registerCustomFighters(entries);
  }

  private customSlotsMax(): number {
    return Math.min(MAX_CUSTOM_SLOTS, BASE_CUSTOM_SLOTS + adService.bonusSlots());
  }

  /* ------------------------------ audio ------------------------------ */

  private unlockAudio(): void {
    try {
      this.sfx.unlock();
    } catch {
      // WebAudio unavailable: the game stays silent but fully playable.
    }
  }

  private toggleSound(): void {
    this.muted = !this.muted;
    this.sfx.setMuted(this.muted);
    this.toast(this.muted ? 'Sound off' : 'Sound on');
  }

  private toast(msg: string): void {
    clear(this.toastRoot);
    const el = h('div', { class: 'toast' }, msg);
    this.toastRoot.append(el);
    window.setTimeout(() => {
      if (el.parentElement === this.toastRoot) this.toastRoot.removeChild(el);
    }, 2300);
  }

  /* ----------------------------- chrome ------------------------------ */

  private showMenuChrome(): void {
    this.stageWrap.classList.add('hidden');
    this.controls.classList.add('hidden');
    this.uiRoot.classList.remove('hidden');
  }

  private hideMenus(): void {
    this.uiRoot.classList.add('hidden');
    this.stageWrap.classList.remove('hidden');
  }

  private renderScreen(build: (screen: HTMLDivElement) => void, resetScroll = true): void {
    this.showMenuChrome();
    const prevScroll = resetScroll ? 0 : this.uiRoot.scrollTop;
    clear(this.uiRoot);
    const screen = h('div', { class: 'screen' });
    build(screen);
    this.uiRoot.append(screen);
    this.uiRoot.scrollTop = prevScroll;
  }

  private header(title: string, onBack?: () => void): HTMLElement {
    return h(
      'div',
      { class: 'screen-head' },
      onBack ? h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Back', onClick: () => { this.unlockAudio(); onBack(); } }, svgIcon(ICONS.back)) : null,
      h('div', { class: 'screen-title' }, title),
      h('div', { class: 'screen-spacer' }),
    );
  }

  private soundButton(): HTMLButtonElement {
    const b = h('button', { class: 'chip-btn', type: 'button', onClick: () => this.toggleSound() }, svgIcon(this.muted ? ICONS.soundOff : ICONS.soundOn), h('span', null, this.muted ? 'MUTED' : 'SOUND'));
    return b;
  }

  private rankMap(): Map<string, number> {
    return new Map(rankedEntries(this.leaderboard).map((e) => [e.id, e.rank]));
  }

  private playedCount(): number {
    let n = 0;
    for (const rec of Object.values(this.leaderboard.records)) n += rec.wins + rec.losses;
    return n;
  }

  private rankedChaos() {
    return CHAOS_RULES[this.playedCount() % CHAOS_RULES.length];
  }

  /* ------------------------------ HOME ------------------------------- */

  private showHome(): void {
    this.renderScreen((screen) => {
      screen.append(
        h(
          'div',
          { class: 'hero' },
          h('div', { class: 'hero-kicker' }, '2.5D TABLETOP AUTO-BATTLER'),
          h('h1', { class: 'hero-title' }, 'ARENA', h('br'), 'CHAOS'),
          h('p', { class: 'hero-sub' }, '12 fighters. 6 chaos rules. 60 Hz deterministic physics. Pick a side and watch the tabletop explode.'),
        ),
      );

      // Next ranked fight card.
      const next = nextMatchup(this.leaderboard) ?? (['sword', 'hammer'] as [string, string]);
      const chaos = this.rankedChaos();
      const defA = getFighter(next[0]) ?? getStarterFallback();
      const defB = getFighter(next[1]) ?? getStarterFallback();
      const ranks = this.rankMap();
      const nextCard = h(
        'div',
        { class: 'next-card' },
        h(
          'div',
          { class: 'next-head' },
          h('span', { class: 'eyebrow' }, 'NEXT RANKED FIGHT'),
          h('span', { class: 'pill gold' }, `SEASON 1`),
        ),
        h(
          'div',
          { class: 'versus-row' },
          this.fighterBadge(defA, ranks.get(defA.id)),
          h('span', { class: 'vs-mark' }, 'VS'),
          this.fighterBadge(defB, ranks.get(defB.id)),
        ),
        h('div', { class: 'next-chaos' }, h('span', { class: 'dot', style: { background: '#ffcf3f' } }), `${chaos.name}`),
        h('p', { class: 'tiny muted' }, chaos.description),
        h(
          'button',
          { class: 'btn btn-primary btn-big', type: 'button', onClick: () => this.playRanked() },
          svgIcon(ICONS.play, '0 0 24 24', 28),
          h('span', null, 'PLAY RANKED'),
        ),
      );

      const menuGrid = h(
        'div',
        { class: 'menu-grid' },
        this.menuTile('SANDBOX', 'Pick 2–4 fighters and a chaos rule', svgIcon(ICONS.crate), () => this.showSandbox(true)),
        this.menuTile('LEADERBOARD', 'Wins, streaks and the season queue', svgIcon(ICONS.trophy), () => this.showLeaderboard()),
        this.menuTile('CUSTOM FIGHTER', 'Build a fan fighter from a comment', svgIcon(ICONS.plus), () => this.showBuilder()),
      );

      // V2 roster strip: all 12 fighters with real 2.5D portraits + weapon emblems.
      const roster = h('div', { class: 'roster-strip' });
      roster.append(h('div', { class: 'section-label' }, 'THE ROSTER · TAP TO INSPECT IN SANDBOX'));
      const rosterRow = h('div', { class: 'roster-row' });
      for (const def of listAllFighters()) {
        if (def.kind === 'custom') continue;
        const r = ranks.get(def.id);
        rosterRow.append(
          h(
            'button',
            {
              class: 'roster-chip',
              type: 'button',
              style: { borderColor: def.color },
              onClick: () => {
                this.unlockAudio();
                this.sandbox.b = def.id;
                this.pickSlot = 'a';
                this.showSandbox(true);
              },
            },
            this.portraitEl(def, 62),
            h('span', { class: 'roster-name' }, def.name),
            h('span', { class: 'roster-rank' }, r ? `#${r}` : '—'),
          ),
        );
      }
      roster.append(rosterRow);

      screen.append(
        nextCard,
        menuGrid,
        roster,
        h(
          'div',
          { class: 'home-foot' },
          this.soundButton(),
          h('span', { class: 'tiny muted' }, 'Shorts Director Mode: add ?mode=director&a=sword&b=clone&chaos=standard&seed=42'),
        ),
      );
    });
  }

  /** Render a crisp 2.5D fighter portrait (layered puck + weapon emblem) to a cached data URL. */
  private portraitDataUrl(def: Pick<FighterDef, 'id' | 'color' | 'accent' | 'archetype'>, size = 96): string {
    const key = `${def.id}:${def.color}:${size}`;
    const hit = this.portraitCache.get(key);
    if (hit) return hit;
    try {
      const cv = document.createElement('canvas');
      cv.width = size;
      cv.height = size;
      const ctx = cv.getContext('2d');
      if (!ctx) return '';
      drawFighterBadge(ctx, size / 2, size / 2 + size * 0.05, size * 0.34, def.color, def.accent, {
        emblem: def.archetype,
        glow: def.color,
      });
      const url = cv.toDataURL('image/png');
      this.portraitCache.set(key, url);
      return url;
    } catch {
      return '';
    }
  }

  private portraitEl(def: Pick<FighterDef, 'id' | 'color' | 'accent' | 'archetype'>, size = 96): HTMLElement {
    const url = this.portraitDataUrl(def, size);
    return h(
      'span',
      { class: 'portrait-wrap', style: { width: `${size}px`, height: `${size}px` } },
      url
        ? h('img', { class: 'portrait-img', src: url, alt: `${def.id} portrait`, draggable: 'false' })
        : h('img', { class: 'portrait-icon', src: weaponIconUrl(def.archetype), alt: def.id, draggable: 'false' }),
    );
  }

  /** Real weapon emblem sprite (game-icons.net SVG) inside a colored arcade ring. */
  private emblemEl(def: Pick<FighterDef, 'color' | 'accent' | 'archetype'> | undefined, size = 28, fallbackArchetype = 'wildcard'): HTMLElement {
    const arch = def?.archetype ?? fallbackArchetype;
    const color = def?.color ?? '#facc15';
    return h(
      'span',
      {
        class: 'emblem',
        style: { width: `${size}px`, height: `${size}px`, filter: `drop-shadow(0 1px 3px ${color}66)` },
      },
      h('img', { src: weaponIconUrl(arch), alt: `${arch} weapon`, width: size, height: size, draggable: 'false' }),
    );
  }

  private fighterBadge(def: FighterDef, rank: number | undefined): HTMLElement {
    return h(
      'div',
      { class: 'fighter-badge' },
      h('div', { class: 'fb-portrait' }, this.portraitEl(def, 86)),
      h('span', { class: 'fb-rank' }, rank ? `#${rank}` : 'NEW'),
      h('span', { class: 'fb-name' }, def.name),
      h('span', { class: 'fb-title' }, def.title.toUpperCase()),
      h('span', { class: 'fb-hook' }, POWER_LABELS[def.archetype]),
    );
  }

  private menuTile(title: string, sub: string, icon: Node, onClick: () => void): HTMLElement {
    return h(
      'button',
      { class: 'menu-tile', type: 'button', onClick: () => { this.unlockAudio(); onClick(); } },
      h('span', { class: 'tile-icon' }, icon),
      h('span', { class: 'tile-text' }, h('span', { class: 'tile-title' }, title), h('span', { class: 'tile-sub' }, sub)),
    );
  }

  private playRanked(): void {
    this.unlockAudio();
    const next = nextMatchup(this.leaderboard) ?? (['sword', 'hammer'] as [string, string]);
    const chaos = this.rankedChaos();
    this.startMatch({ a: next[0], b: next[1], chaos: chaos.id, seed: randomSeed() });
  }

  private scaleLabelOf(def: FighterDef): string {
    return def.scaling.label;
  }

  /* ---------------------------- SANDBOX ------------------------------ */

  private showSandbox(resetScroll = true): void {
    const all = listAllFighters();
    if (!getFighter(this.sandbox.a)) this.sandbox.a = 'sword';
    if (!getFighter(this.sandbox.b)) this.sandbox.b = 'hammer';
    if (!adService.isChaosUnlocked(this.sandbox.chaos)) this.sandbox.chaos = 'standard';
    const ranks = this.rankMap();
    const slots=(['a','b','c','d'] as const).slice(0,this.sandbox.sides);
    const defs=slots.map(slot=>getFighter(this.sandbox[slot])??getStarterFallback());
    const palette=matchPalette(defs);
    const colored=defs.map((d,i)=>({...d,color:palette.colors[i]}));


    this.renderScreen((screen) => {
      screen.append(this.header('SANDBOX', () => this.showHome()));

      // ---- LIVE MATCHUP PREVIEW CARD (top of Sandbox) ----
      const sideCol = (def: FighterDef, slot: 'a' | 'b' | 'c' | 'd'): HTMLElement => {
        const rank = ranks.get(def.id);
        const active = this.pickSlot === slot;
        const scaleLabel = def.scaling.type === 'none' ? def.scaling.label : `${def.scaling.label} +${def.scaling.perHit}`;
        const badge = (k: string, v: string, cls: string): HTMLElement =>
          h('span', { class: `mu-badge ${cls}` }, h('b', null, k), h('span', null, v));
        return h(
          'div',
          { class: `mu-side ${slot} ${active ? 'active-slot' : ''}`, style:{borderColor:def.color,background:`linear-gradient(180deg,${def.color}33,#090c14)`} },
          h(
            'div',
            { class: 'mu-hero' },
            h('div', { class: 'mu-portrait-wrap' }, this.portraitEl(def, 98)),
            h(
              'div',
              { class: 'mu-id' },
              h('span', { class: 'mu-rank' }, rank ? `#${rank}` : 'UNRANKED'),
              h('span', { class: 'mu-name' }, def.name),
              h('span', { class: 'mu-title' }, def.title),
            ),
          ),
          h(
            'div',
            { class: 'mu-badges' },
            badge('ROLE', def.directionStyle ?? def.behavior.toUpperCase(), 'hp'),
            badge('MATH', scaleLabel, 'scl'),
          ),
          h(
            'div',
            { class: 'mu-power' },
            h('span', { class: 'mu-power-k' }, 'WIN CONDITION'),
            h('span', { class: 'mu-power-v' }, 'POCKET CONQUEST'),
            h('span', { class: 'mu-hook' }, def.hook),
          ),
          h('p', { class: 'mu-line' }, h('b', null, 'POWER · '), def.powerLine),
          h('p', { class: 'mu-line od' }, h('b', null, 'SCALING · '), def.escalationLine ?? def.doublingLine),
        );
      };
      const preview = h(
        'section',
        { class: 'matchup-card' },
        h(
          'div',
          { class: 'mu-head' },
          h('span', { class: 'eyebrow' }, 'LIVE MATCHUP PREVIEW'),
          h('span', { class: 'mu-vs' }, ...colored.map(d=>this.emblemEl(d,26))),
        ),
        h('div', { class: 'mu-grid' }, ...slots.map((slot,i)=>sideCol(colored[i],slot))),
      );
      screen.append(preview);

      // ---- Slot tabs: choose which corner the 2-column grid edits ----
      const tab = (slot: 'a' | 'b' | 'c' | 'd', label: string): HTMLElement => {
        const def = colored[slots.indexOf(slot)];
        return h(
          'button',
          {
            class: `slot-tab ${this.pickSlot === slot ? 'on' : ''}`,
            style: this.pickSlot===slot?{borderColor:def.color,background:def.color+'22'}:{},
            type: 'button',
            onClick: () => {
              this.unlockAudio();
              this.pickSlot = slot;
              this.showSandbox(false);
            },
          },
          this.portraitEl(def, 46),
          h('span', { class: 'slot-tab-text' }, h('b', null, label), h('span', null, def.name)),
        );
      };
      screen.append(h('div',{class:'btn-row'},...([2,3,4] as const).map(n=>h('button',{type:'button',class:`btn ${this.sandbox.sides===n?'btn-primary':'btn-ghost'}`,onClick:()=>{this.sandbox.sides=n;this.pickSlot='a';this.showSandbox(false);}},`${n} FIGHTERS`))));
      screen.append(h('div',{class:'slot-tabs'},...slots.map(slot=>tab(slot,`CORNER ${slot.toUpperCase()}`))));

      // ---- 2-column scrollable Fighter Card Grid ----
      const grid = h('div', { class: 'pick-grid v2' });
      for (const def of all) {
        const key = this.pickSlot;
        const selected = this.sandbox[key] === def.id;
        const otherSelected = slots.some(slot=>slot!==key&&this.sandbox[slot]===def.id);
        const rank = ranks.get(def.id);
        grid.append(
          h(
            'button',
            {
              class: `pick-card ${selected ? 'selected' : ''} ${otherSelected ? 'other-slot' : ''}`,
              type: 'button',
              style: selected?{borderColor:def.color,background:`linear-gradient(180deg,${def.color}44,#101622)`}: {},
              onClick: () => {
                this.unlockAudio();
                this.sandbox[key] = def.id;
                this.showSandbox(false);
              },
            },
            h(
              'div',
              { class: 'pc-top' },
              this.portraitEl(def, 56),
              h(
                'div',
                { class: 'pc-id' },
                h('span', { class: 'pc-name' }, def.name),
                h('span', { class: 'pc-title' }, def.title),
                h('span', { class: 'pc-rank' }, def.kind === 'custom' && !this.leaderboard.records[def.id]?.wins && !this.leaderboard.records[def.id]?.losses ? 'NEW' : rank ? `#${rank}` : 'UNRANKED'),
              ),
            ),
            h(
              'div',
              { class: 'pc-stats' },
              h('span', { class: 'pc-stat hp' }, def.directionStyle ?? def.behavior.toUpperCase()),
              h('span', { class: 'pc-stat dmg' }, this.scaleLabelOf(def)),
            ),
            h('div', { class: 'pc-hook' }, this.emblemEl(def, 24), h('span', null, def.powerLine)),
          ),
        );
      }
      screen.append(h('section', { class: 'pick-block' }, h('div', { class: 'section-label' }, `FIGHTER CARD GRID · EDITING CORNER ${this.pickSlot.toUpperCase()}`), grid));

      // Chaos chips.
      const chaosGrid = h('div', { class: 'chaos-grid' });
      for (const rule of CHAOS_RULES) {
        const unlocked = adService.isChaosUnlocked(rule.id);
        const selected = this.sandbox.chaos === rule.id;
        chaosGrid.append(
          h(
            'button',
            {
              class: `chaos-chip ${selected ? 'selected' : ''} ${unlocked ? '' : 'locked'}`,
              type: 'button',
              onClick: () => {
                this.unlockAudio();
                if (unlocked) {
                  this.sandbox.chaos = rule.id;
                  this.showSandbox(false);
                } else {
                  void this.unlockChaosFlow(rule.id, rule.name);
                }
              },
            },
            h('span', { class: 'chaos-name' }, rule.name),
            h('span', { class: 'chaos-desc' }, rule.description),
            unlocked ? null : h('span', { class: 'chaos-lock' }, svgIcon(ICONS.lock, '0 0 24 24', 16), 'WATCH AD TO UNLOCK'),
          ),
        );
      }
      screen.append(h('section', { class: 'pick-block' }, h('div', { class: 'section-label' }, 'CHAOS RULE'), chaosGrid));

      // Seed + start.
      const seedInput = h('input', {
        class: 'text-input',
        type: 'number',
        inputmode: 'numeric',
        placeholder: 'RANDOM',
        value: this.sandbox.seed,
        min: '1',
        onInput: (e: Event) => {
          this.sandbox.seed = (e.target as HTMLInputElement).value;
        },
      });
      const startBtn = h(
        'button',
        {
          class: 'btn btn-primary btn-big',
          type: 'button',
          onClick: () => {
            this.unlockAudio();
            const parsed = Number.parseInt(this.sandbox.seed, 10);
            const seed = Number.isFinite(parsed) && parsed > 0 ? parsed : randomSeed();
            this.startMatch({ a: this.sandbox.a, b: this.sandbox.b, c:this.sandbox.sides>=3?this.sandbox.c:undefined,d:this.sandbox.sides===4?this.sandbox.d:undefined,chaos: this.sandbox.chaos, seed });
          },
        },
        svgIcon(ICONS.play, '0 0 24 24', 26),
        h('span', null, 'START FIGHT'),
      );
      const randomBtn = h(
        'button',
        {
          class: 'btn btn-ghost',
          type: 'button',
          onClick: () => {
            this.unlockAudio();
            const allDefs = listAllFighters();
            const pick = (): FighterDef => allDefs[Math.floor(Math.random() * allDefs.length)];
            this.sandbox.a = pick().id;
            this.sandbox.b = pick().id;
            this.sandbox.c=pick().id;this.sandbox.d=pick().id;
            const unlocked = CHAOS_RULES.filter((c) => adService.isChaosUnlocked(c.id));
            this.sandbox.chaos = unlocked[Math.floor(Math.random() * unlocked.length)].id;
            this.sandbox.seed = '';
            this.showSandbox(false);
          },
        },
        'RANDOMIZE',
      );
      screen.append(
        h(
          'div',
          { class: 'start-row' },
          h('label', { class: 'seed-label' }, h('span', { class: 'section-label' }, 'SEED (OPTIONAL)'), seedInput),
        ),
        h('div', { class: 'btn-row' }, randomBtn, startBtn),
        h('button',{class:'btn btn-ghost',type:'button',onClick:()=>this.resetLadder(true)},'RESET STANDINGS'),
      );
    }, resetScroll);
  }

  private async unlockChaosFlow(ruleId: string, ruleName: string): Promise<void> {
    const ok = await this.runRewardedAd('unlock_chaos', ruleId);
    if (ok) {
      this.sandbox.chaos = ruleId as ChaosRuleId;
      this.showSandbox(false);
      this.toast(`Unlocked: ${ruleName}`);
    }
  }

  /* -------------------------- LEADERBOARD ---------------------------- */

  private showLeaderboard(): void {
    const entries = rankedEntries(this.leaderboard);
    this.renderScreen((screen) => {
      screen.append(this.header('LEADERBOARD', () => this.showHome()));
      screen.append(
        h(
          'div',
          { class: 'lb-meta' },
          h('span', { class: 'pill gold' }, `SEASON 1`),
          h('span', { class: 'tiny muted' }, 'Total wins · streak tiebreaker'),
        ),
      );

      // Banner ad slot (stub placeholder; swap for AdMob BannerAd when keys exist).
      if (adService.hasBanner('leaderboard')) {
        screen.append(
          h(
            'div',
            { class: 'ad-banner', 'data-ad-unit': adService.bannerUnitId('leaderboard') },
            h('span', { class: 'ad-tag' }, 'AD'),
            h('span', null, 'Banner slot · leaderboard (AdMob stub)'),
          ),
        );
      }

      const list = h('div', { class: 'lb-list' });
      for (const e of entries) {
        const def = getFighter(e.id);
        list.append(
          h(
            'div',
            { class: `lb-row ${e.rank <= 3 ? `top top-${e.rank}` : ''}` },
            h('span', { class: 'lb-rank' }, String(e.rank)),
            this.emblemEl(getFighter(e.id) ?? { color: e.color ?? '#facc15', accent: e.accent ?? '#fff4b8', archetype: 'wildcard' } as FighterDef, 34),
            h(
              'span',
              { class: 'lb-main' },
              h('span', { class: 'lb-name' }, e.name),
              h('span', { class: 'lb-sub' }, `${def?.title ?? e.title}${e.streak >= 2 ? ` · ${e.streak} WIN STREAK` : ''}`),
            ),
            h('span', { class: 'lb-record' }, `${e.wins}W–${e.losses}L`),
          ),
        );
      }
      if(!entries.length)list.append(h('p',{class:'tiny muted'},'No ranked history yet. Play a match to start the season.'));
      screen.append(list);

      // Remaining queue.
      const remaining = this.leaderboard.remaining.filter((id) => !!getFighter(id));
      const strip = h('div', { class: 'remaining-strip' });
      strip.append(h('div', { class: 'section-label' }, `STILL IN THE ARENA · ${remaining.length} REMAINING`));
      const tokens = h('div', { class: 'token-row' });
      for (const id of remaining) {
        const def = getFighter(id)!;
        tokens.append(h('span',{title:def.name,style:{color:def.color,display:'inline-flex',flexDirection:'column',alignItems:'center'}},this.emblemEl(def,34),h('span',{class:'tiny'},def.name.slice(0,3).toUpperCase())));
      }
      strip.append(tokens);
      screen.append(strip);

      const next = nextMatchup(this.leaderboard);
      const nextLabel = next ? `${getFighter(next[0])?.name ?? next[0]} vs ${getFighter(next[1])?.name ?? next[1]}` : 'Next match';
      screen.append(
        h(
          'div',
          { class: 'btn-row' },
          h('button', { class: 'btn btn-ghost', type: 'button', onClick: () => this.resetLadder() }, 'RESET LOCAL LADDER'),
          h('button', { class: 'btn btn-primary', type: 'button', onClick: () => this.playRanked() }, svgIcon(ICONS.play, '0 0 24 24', 22), h('span', null, `PLAY NEXT: ${nextLabel}`)),
        ),
      );
    });
  }

  private resetLadder(sandbox=false):void {
    if(!window.confirm('Reset standings? All local wins, losses and ranks will be cleared.'))return;
    clearStoredLeaderboard();this.leaderboard=defaultLeaderboard();
    saveLeaderboardToStorage(this.leaderboard);
    this.toast('Standings reset. Ready for a new season.');
    if(sandbox)this.showSandbox(false);else this.showLeaderboard();
  }

  /* -------------------------- CUSTOM FIGHTER ------------------------- */

  private showBuilder(resetScroll = true): void {
    const maxSlots = this.customSlotsMax();
    const savedCount = this.savedCustom.length;

    this.renderScreen((screen) => {
      screen.append(this.header('CUSTOM FIGHTER', () => this.showHome()));
      screen.append(
        h(
          'p',
          { class: 'muted small' },
          'Turn a viewer comment into a playable fighter. Saved slots: ',
          h('strong', null, `${savedCount} / ${maxSlots}`),
          '. Fighters live in your browser and appear in Sandbox + the leaderboard after their first match.',
        ),
      );

      // Saved list.
      if (this.savedCustom.length > 0) {
        const savedList = h('div', { class: 'saved-list' });
        for (let i = 0; i < this.savedCustom.length; i++) {
          const entry = this.savedCustom[i].entry;
          savedList.append(
            h(
              'div',
              { class: 'saved-row' },
              this.emblemEl({ color: entry.color ?? '#facc15', accent: entry.accent ?? '#fff4b8', archetype: 'wildcard' } as FighterDef, 26, entry.archetype ?? 'wildcard'),
              h('span', { class: 'saved-main' }, h('span', { class: 'saved-name' }, entry.name ?? 'FAN FIGHTER'), h('span', { class: 'tiny muted' }, `${entry.archetype ?? 'melee'} · ${entry.hook ?? ''}`)),
              h('button', { class: 'icon-btn danger', type: 'button', 'aria-label': `Delete ${entry.name}`, onClick: () => this.deleteCustom(i) }, svgIcon(ICONS.trash, '0 0 24 24', 20)),
            ),
          );
        }
        screen.append(savedList);
      }

      if (savedCount >= maxSlots) {
        screen.append(
          h(
            'button',
            { class: 'btn btn-gold', type: 'button', onClick: () => void this.unlockSlotFlow() },
            svgIcon(ICONS.plus, '0 0 24 24', 22),
            h('span', null, 'WATCH AD · UNLOCK +1 FIGHTER SLOT'),
          ),
        );
      }

      // Builder form.
      const nameInput = h('input', { class: 'text-input', type: 'text', placeholder: 'e.g. ICE WOLF', maxlength: '14', value: '' });
      const hookInput = h('input', { class: 'text-input', type: 'text', placeholder: '+3 SLAMS PER HIT', maxlength: '22', value: '' });
      const lineInput = h('input', { class: 'text-input', type: 'text', placeholder: 'gains +3 speed on every hit', maxlength: '70', value: '' });
      const commentInput = h('input', { class: 'text-input', type: 'text', placeholder: 'ICE WOLF +3 FLURRY', maxlength: '30', value: '' });
      const archSelect = h('select', { class: 'text-input' }, ...CUSTOM_ARCHETYPES.map((o) => h('option', { value: o.value }, o.label)));
      const scaleSelect = h('select', { class: 'text-input' }, ...SCALING_OPTIONS.map((o) => h('option', { value: o.value }, o.label)));
      const perHitInput = h('input', { class: 'text-input', type: 'number', value: '2', min: '1', max: '6', step: '1' });
      const colorInput = h('input', { class: 'color-input', type: 'color', value: '#38bdf8', 'aria-label': 'Body colour' });
      const accentInput = h('input', { class: 'color-input', type: 'color', value: '#e0f7ff', 'aria-label': 'Accent colour' });

      const field = (label: string, input: Node, hint?: string): HTMLElement =>
        h('label', { class: 'field' }, h('span', { class: 'field-label' }, label), input, hint ? h('span', { class: 'tiny muted' }, hint) : null);

      const saveBtn = h(
        'button',
        { class: 'btn btn-primary btn-big', type: 'button' },
        svgIcon(ICONS.plus, '0 0 24 24', 24),
        h('span', null, 'SAVE FIGHTER'),
      );
      saveBtn.addEventListener('click', () => {
        this.unlockAudio();
        if (this.savedCustom.length >= this.customSlotsMax()) {
          this.toast('All fighter slots are full — unlock another slot first');
          return;
        }
        const name = nameInput.value.trim().toUpperCase();
        if (name.length < 2) {
          this.toast('Give your fighter a name first');
          nameInput.focus();
          return;
        }
        const archetype = archSelect.value;
        const scaling = scaleSelect.value;
        const parsedPerHit = Number.parseFloat(perHitInput.value);
        const perHit = scaling === 'speed' ? Math.min(0.35, Math.max(0.05, Math.round((Number.isFinite(parsedPerHit) ? parsedPerHit : 15)) / 100)) : Math.max(1, Math.min(6, Math.round(Number.isFinite(parsedPerHit) ? parsedPerHit : 2)));
        const id = `fan_${slugify(name)}_${(Date.now() % 0xfffff).toString(36)}`;
        const hook = (hookInput.value.trim() || `+${scaling === 'speed' ? Math.round(perHit * 100) + '% BOUNCE' : scaling === 'size' ? Math.round(perHit * 100) + '% REACH' : perHit + ' POWER'} PER HIT`).toUpperCase();
        const entry: CustomFighterJson = {
          id,
          name,
          title: 'Fan Fighter',
          archetype: archetype as CustomFighterJson['archetype'],
          scaling: scaling as CustomFighterJson['scaling'],
          scalingPerHit: perHit,
          color: colorInput.value,
          accent: accentInput.value,
          hook,
          powerLine: lineInput.value.trim() || undefined,
          fanComment: (commentInput.value.trim() || `${name} ${hook}`).toUpperCase(),
        };
        this.savedCustom.push({ entry });
        this.persistSavedCustom();
        this.applyCustomRegistry();
        this.leaderboard = normalizeLeaderboard(this.leaderboard);
        saveLeaderboardToStorage(this.leaderboard);
        this.toast(`${name} saved! Pick them in Sandbox.`);
        this.showBuilder(true);
      });

      screen.append(
        h(
          'div',
          { class: 'form-card' },
          field('FIGHTER NAME', nameInput, 'Shown on intro cards, the HUD and the leaderboard.'),
          field('FIGHT STYLE', archSelect, 'Each style uses tuned starter physics.'),
          h('div', { class: 'field-pair' }, field('SCALING STAT', scaleSelect), field('PER HIT', perHitInput, 'Whole % for speed/size (15 = +15%), points for damage.')),
          field('3-WORD POWER HOOK', hookInput, 'Shown big on the intro challenger card.'),
          field('ONE-LINE POWER (VOICEOVER)', lineInput, 'Feeds the auto-generated Shorts script.'),
          field('COMMENT BAIT', commentInput, 'Falling fan comment card text in the outro.'),
          h('div', { class: 'field-pair' }, field('BODY COLOUR', colorInput), field('ACCENT COLOUR', accentInput)),
          saveBtn,
          h('p', { class: 'tiny muted center' }, 'Custom physics sliders and an AI balance pass ship next — this builder maps to the six tuned behaviour families so every fan fighter stays fair.'),
        ),
      );
    }, resetScroll);
  }

  private deleteCustom(index: number): void {
    const removed = this.savedCustom[index];
    this.savedCustom.splice(index, 1);
    this.persistSavedCustom();
    this.applyCustomRegistry();
    this.leaderboard = normalizeLeaderboard(this.leaderboard);
    saveLeaderboardToStorage(this.leaderboard);
    this.toast(`Deleted ${removed?.entry.name ?? 'fighter'}`);
    this.showBuilder(true);
  }

  private async unlockSlotFlow(): Promise<void> {
    const ok = await this.runRewardedAd('custom_slot');
    if (ok) {
      this.showBuilder(false);
      this.toast('+1 Custom Fighter slot unlocked!');
    }
  }

  /* ------------------------------- ADS ------------------------------- */

  private runRewardedAd(placement: RewardedPlacement, chaosRule?: string): Promise<boolean> {
    this.unlockAudio();
    const msg = placement === 'unlock_chaos' ? `Unlocking Chaos Rule: ${getChaosRule(chaosRule ?? 'standard').name}` : 'Unlocking +1 Custom Fighter slot';
    const fill = h('div', { class: 'ad-progress-fill' });
    const modal = h(
      'div',
      { class: 'modal-screen' },
      h(
        'div',
        { class: 'panel ad-panel' },
        h('div', { class: 'eyebrow' }, 'REWARDED VIDEO · STUB'),
        h('h2', { class: 'panel-title' }, 'SIMULATED AD'),
        h('p', { class: 'muted small' }, msg),
        h('div', { class: 'ad-progress' }, fill),
        h('p', { class: 'tiny muted' }, `AdMob unit id: ${adService.rewardedUnitId(placement)}`),
      ),
    );
    clear(this.modalRoot);
    this.modalRoot.append(modal);
    requestAnimationFrame(() => {
      fill.style.width = '100%';
    });
    return adService.showRewarded(placement, { chaosRule }).then((res) => {
      clear(this.modalRoot);
      return !!(res.completed && res.reward);
    });
  }

  /* ------------------------------ MATCH ------------------------------ */

  private startMatch(cfg: { a: string; b: string; c?:string; d?:string; chaos: ChaosRuleId; seed: number; arena?: 'wood' | 'stone' | 'lava' | 'ice'; showSafe?: boolean }): void {
    this.unlockAudio();
    if (this.resultTimer !== null) {
      window.clearTimeout(this.resultTimer);
      this.resultTimer = null;
    }
    clear(this.modalRoot);
    const defA = getFighter(cfg.a) ?? getStarterFallback();
    const defB = getFighter(cfg.b) ?? getStarterFallback();
    this.mode = 'match';
    this.paused = false;
    this.acc = 0;
    this.lastTs = 0;
    this.hideMenus();
    this.director = new Director({
      defA,
      defB,
      defC:cfg.c?getFighter(cfg.c):undefined,
      defD:cfg.d?getFighter(cfg.d):undefined,
      chaos: cfg.chaos,
      arena: cfg.arena ?? defaultArenaForChaos(cfg.chaos),
      seed: cfg.seed,
      leaderboard: this.leaderboard,
      sfx: this.sfx,
      onComplete: (res) => this.onMatchComplete(res),
    });
    this.safeGuides = !!cfg.showSafe;
    this.director.debugShowSafe = this.safeGuides;
    if (this.qaFastForward > 0) {
      const qaOn = new URLSearchParams(window.location.search).get('qa') === '1';
      const frames = Math.floor(this.qaFastForward / DT);
      let koAt: number | null = null;
      for (let i = 0; i < frames && this.director.phase !== 'finished'; i++) {
        this.director.stepFrame(DT);
        if (qaOn && this.director.phase === 'outro' && koAt == null) koAt = this.director.timelineT;
      }
      if (qaOn) {
        (window as unknown as { __QA__?: unknown }).__QA__ = {
          timelineT: this.director.timelineT,
          phase: this.director.phase,
          powerMult: this.director.engine.powerMult,
          territory: [
            Number(this.director.engine.territory.pct(0).toFixed(1)),
            Number(this.director.engine.territory.pct(1).toFixed(1)),
          ],
          koAt,
          winnerSide: this.director.engine.winnerSide,
        };
      }
      this.qaFastForward = 0;
    }
    if (this.qaPause) {
      this.qaPause = false;
      this.paused = true;
    }
    if (!this.directorMode) this.showControls();
    else this.controls.classList.add('hidden');
    // First frame immediately so the stage never flashes blank.
    this.ctx.setTransform(1, 0, 0, 1, 0, 0);
    this.director.render(this.ctx);
    cancelAnimationFrame(this.raf);
    this.raf = requestAnimationFrame(this.tick);
  }

  private tick = (ts: number): void => {
    if (this.mode !== 'match' || !this.director) return;
    if (!this.lastTs) this.lastTs = ts;
    let dt = (ts - this.lastTs) / 1000;
    this.lastTs = ts;
    if (dt > 0.12) dt = 0.12;
    if (!this.paused) {
      this.acc += dt;
      let steps = 0;
      while (this.acc >= DT && steps < 4) {
        this.acc -= DT;
        steps++;
        if (this.director.phase !== 'finished') this.director.stepFrame(DT);
        if (this.director.phase === 'finished') {
          this.acc = 0;
          break;
        }
      }
      if (this.acc > DT * 5) this.acc = 0;
    }
    this.ctx.setTransform(1, 0, 0, 1, 0, 0);
    this.director.render(this.ctx);
    this.updateControls();
    this.raf = requestAnimationFrame(this.tick);
  };

  private showControls(): void {
    clear(this.controls);
    this.controls.className = 'match-controls top-right-pause';
    this.btnPause = h(
      'button',
      {
        class: 'pause-fab',
        type: 'button',
        title: 'Pause & Options',
        'aria-label': 'Pause match',
        onClick: () => this.togglePause(),
      },
      svgIcon(ICONS.pause, '0 0 24 24', 18),
    );
    this.controls.append(this.btnPause);
    this.controls.classList.remove('hidden');
  }

  private updateControls(): void {
    const d = this.director;
    if (!d || this.directorMode) return;
    const hide = d.phase === 'finished';
    if (hide && !this.controls.classList.contains('hidden')) {
      this.controls.classList.add('hidden');
    } else if (!hide && this.controls.classList.contains('hidden')) {
      this.controls.classList.remove('hidden');
    }
  }

  private togglePause(): void {
    if (this.director?.phase === 'finished') return;
    this.paused = !this.paused;
    if (this.paused) {
      this.showPauseModal();
    } else {
      clear(this.modalRoot);
      this.lastTs = 0;
    }
  }

  private showPauseModal(): void {
    const soundLabel = (): string => (this.muted ? 'SOUND: MUTED' : 'SOUND: ON');
    const soundBtn = h(
      'button',
      {
        class: 'btn btn-ghost',
        type: 'button',
        onClick: () => {
          this.toggleSound();
          soundBtn.textContent = soundLabel();
        },
      },
      soundLabel(),
    );

    const modal = h(
      'div',
      { class: 'modal-screen' },
      h(
        'div',
        { class: 'panel pause-panel' },
        h('div', { class: 'eyebrow' }, 'MATCH PAUSED'),
        h('h2', { class: 'panel-title gold' }, 'OPTIONS'),
        h(
          'button',
          {
            class: 'btn btn-primary btn-big',
            type: 'button',
            onClick: () => {
              this.paused = false;
              this.lastTs = 0;
              clear(this.modalRoot);
            },
          },
          svgIcon(ICONS.play, '0 0 24 24', 22),
          h('span', null, 'RESUME'),
        ),
        soundBtn,
        h(
          'button',
          {
            class: 'btn btn-danger',
            type: 'button',
            onClick: () => this.quitMatch(),
          },
          'QUIT MATCH',
        ),
      ),
    );
    clear(this.modalRoot);
    this.modalRoot.append(modal);
  }

  private quitMatch(): void {
    this.exportCancelled = true;
    cancelAnimationFrame(this.raf);
    if (this.resultTimer !== null) {
      window.clearTimeout(this.resultTimer);
      this.resultTimer = null;
    }
    this.mode = 'menu';
    this.director = null;
    this.paused = false;
    clear(this.modalRoot);
    this.controls.classList.add('hidden');
    this.showHome();
  }

  private onMatchComplete(res: DirectorResult): void {
    this.leaderboard = normalizeLeaderboard(res.leaderboardAfter);
    saveLeaderboardToStorage(this.leaderboard);
    this.controls.classList.add('hidden');
    if (this.directorMode) {
      this.showDirectorEndModal(res);
      return;
    }
    this.resultTimer = window.setTimeout(() => {
      this.resultTimer = null;
      if (this.mode === 'match') this.showResultModal(res);
    }, 150);
  }

  private captureToPng(): string {
    try {
      return this.canvas.toDataURL('image/png');
    } catch {
      return '';
    }
  }

  private downloadUrl(url: string, filename: string): void {
    const a = h('a', { href: url, download: filename });
    document.body.append(a);
    a.click();
    a.remove();
  }

  private async exportMatchVideoWebm(res: DirectorResult, btn: HTMLButtonElement): Promise<void> {
    if (typeof MediaRecorder === 'undefined') {
      this.toast('In-browser video export unavailable here — copy the CLI command below');
      return;
    }
    const defA = getFighter(res.script.meta.fighterA as string) ?? getStarterFallback();
    const defB = getFighter(res.script.meta.fighterB as string) ?? getStarterFallback();
    const origText = btn.textContent ?? 'SAVE VIDEO (.WEBM)';
    this.exportCancelled = false;
    btn.disabled = true;

    try {
      const W = 720;
      const H = 1280;
      const hiCanvas = document.createElement('canvas');
      hiCanvas.width = 1080;
      hiCanvas.height = 1920;
      const hiCtx = hiCanvas.getContext('2d', { alpha: false });
      const recCanvas = document.createElement('canvas');
      recCanvas.width = W;
      recCanvas.height = H;
      const recCtx = recCanvas.getContext('2d', { alpha: false });
      if (!hiCtx || !recCtx) throw new Error('Canvas unavailable');

      const mime = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'].find((m) => MediaRecorder.isTypeSupported(m)) ?? 'video/webm';
      const stream = recCanvas.captureStream(30);
      const chunks: BlobPart[] = [];
      const recorder = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 4_200_000 });
      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunks.push(ev.data);
      };

      const donePromise = new Promise<Blob>((resolve) => {
        recorder.onstop = () => resolve(new Blob(chunks, { type: mime }));
      });

      const replay = new Director({
        defA,
        defB,
        chaos: res.chaos,
        arena: res.arenaTheme,
        seed: res.seed,
        leaderboard: res.leaderboardBefore,
      });

      const estFrames = Math.max(1, res.frames);
      recorder.start(200);

      let f = 0;
      while (replay.phase !== 'finished' && !this.exportCancelled) {
        replay.stepFrame(DT);
        f++;
        // Capture every 2nd 60fps simulation frame (clean 30fps video render).
        const doneNow = replay.phase === ('finished' as string);
        if (f % 2 === 0 || doneNow) {
          hiCtx.setTransform(1, 0, 0, 1, 0, 0);
          replay.render(hiCtx);
          recCtx.drawImage(hiCanvas, 0, 0, W, H);
          const pct = Math.min(99, Math.round((f / estFrames) * 100));
          btn.textContent = `SAVING VIDEO ${pct}%...`;
          await new Promise<void>((r) => requestAnimationFrame(() => r()));
        }
      }

      if (recorder.state !== 'inactive') recorder.stop();
      const blob = await donePromise;
      if (this.exportCancelled) return;
      const url = URL.createObjectURL(blob);
      this.downloadUrl(url, `${res.matchId}.webm`);
      setTimeout(() => URL.revokeObjectURL(url), 4000);
      this.toast('Match video saved (.webm)');
    } catch {
      this.toast('Video export failed in this browser — use Snapshot or CLI below');
    } finally {
      btn.disabled = false;
      btn.textContent = origText;
    }
  }

  private showResultModal(res: DirectorResult): void {
    const r = res.result;
    const rankLine = r.rankUp ? `RANK UP  #${r.winnerRankBefore} → #${r.winnerRankAfter}` : `Rank #${r.winnerRankAfter} · +1 WIN`;
    const snapUrl = this.captureToPng();
    const img = h('img', { class: 'result-frame', alt: 'Final victory frame', src: snapUrl });

    const videoBtn = h('button', { class: 'btn btn-gold', type: 'button' }, 'SAVE VIDEO (.WEBM)');
    videoBtn.addEventListener('click', () => {
      void this.exportMatchVideoWebm(res, videoBtn);
    });

    const pngBtn = h('button', { class: 'btn btn-ghost', type: 'button' }, 'SAVE SNAPSHOT (.PNG)');
    pngBtn.addEventListener('click', () => {
      if (!snapUrl) {
        this.toast('Snapshot unavailable');
        return;
      }
      this.downloadUrl(snapUrl, `${res.matchId}_win.png`);
      this.toast('Snapshot saved (.png)');
    });

    const cliCmd = `npm run export:short -- --a=${res.script.meta.fighterA} --b=${res.script.meta.fighterB} --chaos=${res.chaos} --seed=${res.seed}`;
    const cliBtn = h('button', { class: 'btn btn-ghost', type: 'button' }, 'COPY EXPORT CLI');
    cliBtn.addEventListener('click', () => {
      void navigator.clipboard?.writeText(cliCmd).then(
        () => this.toast('1080p MP4 export command copied'),
        () => this.toast('Clipboard unavailable'),
      );
    });

    const scriptBox = h('pre', { class: 'script-box' }, res.script.ttsText);
    const copyBtn = h('button', { class: 'btn btn-ghost', type: 'button' }, 'COPY SCRIPT');
    copyBtn.addEventListener('click', () => {
      void navigator.clipboard?.writeText(res.script.plain).then(
        () => this.toast('Voiceover script copied'),
        () => this.toast('Clipboard unavailable'),
      );
    });
    const dlBtn = h('button', { class: 'btn btn-ghost', type: 'button' }, 'DOWNLOAD .TXT');
    dlBtn.addEventListener('click', () => {
      const blob = new Blob([res.script.plain], { type: 'text/plain;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      this.downloadUrl(url, `${res.matchId}_script.txt`);
      setTimeout(() => URL.revokeObjectURL(url), 2000);
    });

    const modal = h(
      'div',
      { class: 'modal-screen' },
      h(
        'div',
        { class: 'panel result-panel' },
        h('div', { class: 'eyebrow' }, `${res.script.title} · ${getChaosRule(res.chaos).shortName}`),
        h('h2', { class: 'panel-title gold' }, `${r.winnerName} WINS!`),
        h(
          'div',
          { class: 'result-chips' },
          h('span', { class: 'pill gold' }, rankLine),
          h('span', { class: 'pill' }, res.summary.finishReason==='lock'?'HALF BOARD LOCKED':res.summary.finishReason==='count'?'FINAL COUNT':`${Math.round(res.summary.finalTerritoryPct[res.summary.winnerSide??0]??0)}% TERRITORY · CORE WIN`),
          h('span', { class: 'pill' }, `MAX ${res.summary.maxMultiplier}x`),
          h('span', { class: 'pill' }, `${res.summary.duration.toFixed(1)}s`),
        ),
        img,
        h('div', { class: 'section-label' }, 'SAVE & EXPORT'),
        h('div', { class: 'export-actions' }, videoBtn, pngBtn, cliBtn),
        h('div', { class: 'section-label' }, 'VOICEOVER SCRIPT'),
        scriptBox,
        h('div', { class: 'export-script-row' }, copyBtn, dlBtn),
        h(
          'div',
          { class: 'result-nav-stack' },
          h('button', { class: 'btn btn-primary btn-big result-next-btn', type: 'button', onClick: () => this.playRanked() }, 'PLAY NEXT RANKED'),
          h(
            'div',
            { class: 'result-nav-pair' },
            h('button', { class: 'btn btn-ghost', type: 'button', onClick: () => this.startMatch({ a: res.script.meta.fighterA as string, b: res.script.meta.fighterB as string, chaos: res.chaos, seed: randomSeed() }) }, 'REMATCH'),
            h('button', { class: 'btn btn-ghost', type: 'button', onClick: () => this.quitMatch() }, 'HOME'),
          ),
        ),
      ),
    );
    clear(this.modalRoot);
    this.modalRoot.append(modal);
  }

  private showDirectorEndModal(res: DirectorResult): void {
    const modal = h(
      'div',
      { class: 'modal-screen' },
      h(
        'div',
        { class: 'panel result-panel' },
        h('div', { class: 'eyebrow' }, `DIRECTOR MODE · ${res.arenaTheme.toUpperCase()} ARENA`),
        h('h2', { class: 'panel-title gold' }, `${res.result.winnerName} WINS!`),
        h('p', { class: 'muted small' }, `Rank #${res.result.winnerRankBefore} → #${res.result.winnerRankAfter} · ${res.totalDuration.toFixed(2)}s · ${res.frames} frames`),
        h('div', { class: 'result-nav-pair' },
          h('button', { class: 'btn btn-ghost', type: 'button', onClick: () => { window.location.href = window.location.pathname; } }, 'EXIT DIRECTOR'),
          h('button', { class: 'btn btn-primary', type: 'button', onClick: () => {
            this.leaderboard = normalizeLeaderboard({ ...res.leaderboardBefore });
            clear(this.modalRoot);
            this.startMatch({ a: res.script.meta.fighterA as string, b: res.script.meta.fighterB as string, chaos: res.chaos, seed: res.seed, arena: res.arenaTheme, showSafe: this.safeGuides });
          } }, 'REPLAY'),
        ),
      ),
    );
    clear(this.modalRoot);
    this.modalRoot.append(modal);
  }
}
