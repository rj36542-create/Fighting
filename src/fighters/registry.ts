import {
  POWER_BUFFS,
  type Archetype,
  type BehaviorKind,
  type CustomFighterJson,
  type CustomFightersFile,
  type FighterDef,
  type ScalingSpec,
  type WeaponSpec,
} from './types';

const NO_WEAPON: WeaponSpec = {
  orbit: 40,
  reach: 32,
  hitRadius: 16,
  spin: 4,
  damage: 7,
  hitInterval: 0.34,
  knockback: 200,
  fireInterval: 0,
  projectileSpeed: 0,
};

function makeDef(def: Omit<FighterDef, 'weapon' | 'tuning'> & { weapon: Partial<WeaponSpec>; tuning?: FighterDef['tuning'] }): FighterDef {
  return {
    ...def,
    weapon: { ...NO_WEAPON, ...def.weapon },
    tuning: { ...(def.tuning ?? {}) },
  };
}

const OVERDRIVE_LINE = 'Below 50% HP: +20% → +75% attack speed, +15% → +60% damage, hit-heal +4 → +10 HP';

/** The 11 hard-coded starters. Slot 12 is the data-driven WILDCARD fan slot. */
const BASE_STARTERS: FighterDef[] = [
  makeDef({
    id: 'sword',
    name: 'SWORD',
    title: 'Crimson Blade',
    archetype: 'sword',
    behavior: 'melee',
    kind: 'starter',
    color: '#ef4444',
    accent: '#ffc4bd',
    hook: '+2 DMG +8% BLADE / HIT',
    powerLine: 'Gains +2 damage and +8% blade length on every hit, growing into a giant greatsword',
    escalationLine: 'Every hit: +2 DMG and +8% blade length (grows into a greatsword)',
    overdriveLine: OVERDRIVE_LINE,
    fanComment: 'SWORD +2 DMG',
    hp: 285,
    radius: 36,
    baseSpeed: 420,
    weapon: { orbit: 44, reach: 56, hitRadius: 20, spin: 3.6, damage: 8.5, hitInterval: 0.62, knockback: 230 },
    scaling: { type: 'damage', perHit: 2, label: 'DMG' },
    tuning: { swordAdd: 2, bladeGrow: 0.08 },
  }),
  makeDef({
    id: 'dagger',
    name: 'DAGGER',
    title: 'Neon Twin',
    archetype: 'dagger',
    behavior: 'melee',
    kind: 'starter',
    color: '#a3e635',
    accent: '#f0ffc2',
    hook: 'HYPER-SPEED BLENDER',
    powerLine: 'Gets faster movement, spin and strike speed on every hit until it becomes a blender',
    escalationLine: 'Every hit: +10% speed, faster spins and strikes, longer blades and dash bursts',
    overdriveLine: OVERDRIVE_LINE,
    fanComment: 'DAGGER SPEED MAIN',
    hp: 265,
    radius: 34,
    baseSpeed: 490,
    weapon: { orbit: 36, reach: 28, hitRadius: 17, spin: 8.0, damage: 7.0, hitInterval: 0.2, knockback: 170 },
    scaling: { type: 'speed', perHit: 0.11, label: 'SPD' },
    tuning: { speedGrow: 0.11, bladeGrow: 0.05 },
  }),
  makeDef({
    id: 'hammer',
    name: 'HAMMER',
    title: 'Titan Crusher',
    archetype: 'hammer',
    behavior: 'melee',
    kind: 'starter',
    color: '#f59e0b',
    accent: '#ffe3ad',
    hook: 'WALL SLAM 1.8x → 3.2x',
    powerLine: 'Builds charge on every bounce; wall slams explode in a shockwave and grow from 1.8x to 3.2x',
    escalationLine: 'Every bounce charges the core; every 4 hits grows knockback and slam (1.8x → 2.4x → 3.2x)',
    overdriveLine: OVERDRIVE_LINE,
    fanComment: 'HAMMER BONK',
    hp: 300,
    radius: 38,
    baseSpeed: 380,
    weapon: { orbit: 48, reach: 56, hitRadius: 31, spin: 2.0, damage: 9.5, hitInterval: 0.88, knockback: 680 },
    scaling: { type: 'none', perHit: 0, label: 'SLAM' },
    tuning: { slamMult: 1.8, slamStep: 0.7, slamWindow: 1.2 },
  }),
  makeDef({
    id: 'bow',
    name: 'BOW',
    title: 'Volley Archer',
    archetype: 'bow',
    behavior: 'bow',
    kind: 'starter',
    color: '#22c55e',
    accent: '#c3f9d6',
    hook: 'VOLLEY 1 → 2 → 3 → 5',
    powerLine: 'Draws faster and grows its volley from 1 arrow to 2, 3 and 5 fan arrows',
    escalationLine: 'Hits upgrade the volley: 1 → 2 (3 hits) → 3 (7 hits) → 5 arrows (12 hits), faster draw',
    overdriveLine: OVERDRIVE_LINE,
    fanComment: 'BOW ARROW SPAM',
    hp: 265,
    radius: 34,
    baseSpeed: 350,
    weapon: { orbit: 34, reach: 26, hitRadius: 14, spin: 2.6, damage: 6.5, hitInterval: 0.5, knockback: 150, fireInterval: 1.45, projectileSpeed: 780 },
    scaling: { type: 'none', perHit: 0, label: 'ARROWS' },
    tuning: { arrowDamage: 6.6, arrowsEvery: 3, arrowCap: 5, arrowBounces: 1 },
  }),
  makeDef({
    id: 'clone',
    name: 'CLONE',
    title: 'Mitosis Orb',
    archetype: 'clone',
    behavior: 'clone',
    kind: 'starter',
    color: '#38bdf8',
    accent: '#c8ecff',
    hook: 'SPLITS FASTER AT LOW HP',
    powerLine: 'Spawns mini-clones every few hits and splits twice as fast as its HP drops',
    escalationLine: 'Every 4 hits spawns a mini-clone; below 50% HP every 3 hits; below 25% HP two clones every 2 hits',
    overdriveLine: OVERDRIVE_LINE,
    fanComment: 'CLONE ARMY',
    hp: 275,
    radius: 35,
    baseSpeed: 420,
    weapon: { orbit: 40, reach: 36, hitRadius: 18, spin: 7.2, damage: 10.0, hitInterval: 0.27, knockback: 180 },
    scaling: { type: 'none', perHit: 0, label: 'CLONES' },
    tuning: { cloneEvery: 3, cloneCap: 8, cloneHp: 96, cloneDamage: 12.0, cloneInterval: 0.22 },
  }),
  makeDef({
    id: 'shield',
    name: 'SHIELD',
    title: 'Aegis Reflector',
    archetype: 'shield',
    behavior: 'shield',
    kind: 'starter',
    color: '#818cf8',
    accent: '#e0e5ff',
    hook: 'PARRY STORES A COUNTER',
    powerLine: 'Parries melee, stores blocked damage into a rune charge and fires a huge counter shockwave; reflects shots at 2x speed',
    escalationLine: 'Every parry charges the runes; full charge releases a counter shockwave, shots reflect at 2x speed',
    overdriveLine: OVERDRIVE_LINE,
    fanComment: 'SHIELD PARRY',
    hp: 295,
    radius: 37,
    baseSpeed: 410,
    weapon: { orbit: 46, reach: 36, hitRadius: 21, spin: 2.8, damage: 8.0, hitInterval: 0.62, knockback: 320 },
    scaling: { type: 'none', perHit: 0, label: 'CHARGE' },
    tuning: { parryHeal: 3, parryShock: 6.0, parryCooldown: 1.0, shieldArc: 1.1, parryChargeMax: 26, counterMult: 0.75 },
  }),
  makeDef({
    id: 'boomerang',
    name: 'BOOMERANG',
    title: 'Orbit Cutter',
    archetype: 'boomerang',
    behavior: 'boomerang',
    kind: 'starter',
    color: '#fb923c',
    accent: '#ffe3c7',
    hook: '+1 GLAIVE EVERY 4 HITS',
    powerLine: 'Throws looping glaives: every 4 hits adds another spinning blade, up to 3 at once',
    escalationLine: 'Every 4 hits adds +1 thrown and orbiting glaive (1 → 2 → 3) and every catch grows the blade',
    overdriveLine: OVERDRIVE_LINE,
    fanComment: 'BOOMERANG',
    hp: 275,
    radius: 35,
    baseSpeed: 435,
    weapon: { orbit: 38, reach: 30, hitRadius: 18, spin: 3.6, damage: 7.0, hitInterval: 0.55, knockback: 200, fireInterval: 1.5, projectileSpeed: 680 },
    scaling: { type: 'size', perHit: 0.08, label: 'SIZE' },
    tuning: { boomGrow: 0.07, boomCap: 1.8, boomActiveCap: 3, boomHomingDelay: 0.42, boomReturnSpeed: 850 },
  }),
  makeDef({
    id: 'laser',
    name: 'LASER',
    title: 'Prism Beam',
    archetype: 'laser',
    behavior: 'laser',
    kind: 'starter',
    color: '#e879f9',
    accent: '#fbe0ff',
    hook: '1.4s → 0.45s RAPID BEAMS',
    powerLine: 'Starts with a 1.4s charge beam; every shot cuts the charge (down to 0.45s) and splits into double and triple beams',
    escalationLine: 'Every shot: charge 1.4s → 1.1s → 0.8s → 0.45s, wider beam, then double and triple spread beams',
    overdriveLine: OVERDRIVE_LINE,
    fanComment: 'LASER BEAM',
    hp: 265,
    radius: 34,
    baseSpeed: 300,
    weapon: { orbit: 34, reach: 26, hitRadius: 14, spin: 1.6, damage: 6.0, hitInterval: 0.6, knockback: 140 },
    scaling: { type: 'none', perHit: 0, label: 'CHARGE' },
    tuning: { laserDamage: 12, chargeBase: 1.4, chargeDrop: 0.3, chargeMin: 0.45, beamLife: 0.26, beamWidth: 26, beamRange: 1400 },
  }),
  makeDef({
    id: 'magnet',
    name: 'MAGNET',
    title: 'Gravity Core',
    archetype: 'magnet',
    behavior: 'magnet',
    kind: 'starter',
    color: '#2dd4bf',
    accent: '#c4fff5',
    hook: 'PULL, STEAL SPEED, REPEL',
    powerLine: 'Pulls enemies in, steals their speed into lightning, then blasts them away; pulses keep getting faster',
    escalationLine: 'Pulses speed up every hit; repel steals enemy speed and turns it into lightning damage',
    overdriveLine: OVERDRIVE_LINE,
    fanComment: 'MAGNET PULL',
    hp: 285,
    radius: 37,
    baseSpeed: 415,
    weapon: { orbit: 42, reach: 32, hitRadius: 23, spin: 2.0, damage: 6.0, hitInterval: 0.65, knockback: 220 },
    scaling: { type: 'none', perHit: 0, label: 'AURA' },
    tuning: { magnetPull: 600, magnetRepel: 440, pullSeconds: 1.6, repelSeconds: 0.5, auraRadius: 170, auraDps: 2.6 },
  }),
  makeDef({
    id: 'poison',
    name: 'POISON',
    title: 'Venom Fang',
    archetype: 'poison',
    behavior: 'poison',
    kind: 'starter',
    color: '#84cc16',
    accent: '#e8ffbe',
    hook: 'FASTER STACKS + SPREAD',
    powerLine: 'Stacks venom that ticks faster over time; every third hit bursts poison onto nearby enemies',
    escalationLine: 'Every hit adds venom stacks; ticks speed up as stacks grow and venom spreads on contact',
    overdriveLine: OVERDRIVE_LINE,
    fanComment: 'POISON STACKS',
    hp: 270,
    radius: 35,
    baseSpeed: 435,
    weapon: { orbit: 36, reach: 34, hitRadius: 17, spin: 4.4, damage: 6.4, hitInterval: 0.5, knockback: 170 },
    scaling: { type: 'none', perHit: 0, label: 'VENOM' },
    tuning: { poisonDps: 0.74, poisonCap: 10 },
  }),
  makeDef({
    id: 'vampire',
    name: 'VAMPIRE',
    title: 'Blood Scythe',
    archetype: 'vampire',
    behavior: 'scythe',
    kind: 'starter',
    color: '#b91c1c',
    accent: '#ffc9c9',
    hook: 'LIFESTEAL 25% → 65%',
    powerLine: 'Heals from every scythe hit; lifesteal climbs from 25% to 45% to 65% as hits land',
    escalationLine: 'Lifesteal grows with hits: 25% → 45% (4 hits) → 65% (8 hits), draining HP orbs on every strike',
    overdriveLine: OVERDRIVE_LINE,
    fanComment: 'VAMPIRE HEAL',
    hp: 280,
    radius: 36,
    baseSpeed: 420,
    weapon: { orbit: 46, reach: 58, hitRadius: 25, spin: 6.2, damage: 10.0, hitInterval: 0.26, knockback: 250 },
    scaling: { type: 'none', perHit: 0, label: 'HEAL' },
    tuning: { lifesteal: 0.25 },
  }),
];

const WILDCARD_LINE = 'Morphs into a boosted random weapon every 5 seconds; every swap adds +6% damage and +4% spin forever';

const WILDCARD_FALLBACK: CustomFighterJson = {
  id: 'wildcard',
  name: 'WILDCARD',
  title: 'Chaos Wildcard',
  archetype: 'wildcard',
  scaling: 'none',
  scalingPerHit: 0,
  weaponName: 'Wild Form',
  color: '#facc15',
  accent: '#fff4b8',
  hook: 'NEW WEAPON EVERY 5s',
  powerLine: WILDCARD_LINE,
  escalationLine: WILDCARD_LINE,
  overdriveLine: OVERDRIVE_LINE,
  fanComment: 'WILDCARD MORPH',
};

function weaponFromScaling(type: ScalingSpec['type'], base: ScalingSpec): ScalingSpec {
  const label = type === 'damage' ? 'DMG' : type === 'speed' ? 'SPD' : type === 'size' ? 'SIZE' : base.label;
  return { type, perHit: base.perHit, label };
}

/** Build a FighterDef from a Fan Fighter JSON entry. */
export function fighterFromJson(json: CustomFighterJson, isWildcardSlot = false): FighterDef {
  const raw = (json.archetype ?? 'melee') as string;
  const id = (json.id || 'fan_fighter').toLowerCase().replace(/[^a-z0-9_]/g, '_');
  const name = (json.name || 'FAN FIGHTER').toUpperCase();
  const color = json.color || '#facc15';
  const accent = json.accent || '#fff4b8';

  let archetype: Archetype = 'wildcard';
  let behavior: BehaviorKind = 'melee';
  let weapon: Partial<WeaponSpec> = { orbit: 40, reach: 46, hitRadius: 19, spin: 5.4, damage: 7.2, hitInterval: 0.38, knockback: 240 };
  let tuning: FighterDef['tuning'] = {};
  let hp = 275;
  let radius = 34;
  let baseSpeed = 420;
  let scalingLabel = 'DMG';
  let powerLine = json.powerLine;
  let wildcardSlot = false;

  const scalingType: ScalingSpec['type'] = json.scaling ?? 'damage';
  const perHit = json.scalingPerHit ?? (scalingType === 'damage' ? 2 : scalingType === 'speed' ? 0.1 : 0.08);

  if (isWildcardSlot && (raw === 'wildcard' || raw === 'melee' || !json.archetype)) {
    wildcardSlot = true;
    archetype = 'wildcard';
    behavior = 'wildcard';
    tuning = { wildEvery: 5, wildBonus: 0.03 };
    hp = 280;
    radius = 36;
    baseSpeed = 420;
    scalingLabel = 'FORM';
    powerLine ??= WILDCARD_LINE;
  } else if (raw === 'ranged') {
    archetype = 'wildcard';
    behavior = 'bow';
    weapon = { orbit: 34, reach: 26, hitRadius: 14, spin: 3.2, damage: 6.5, hitInterval: 0.3, knockback: 150, fireInterval: 1.0, projectileSpeed: 800 };
    tuning = { arrowDamage: 6.5, arrowsEvery: 3, arrowCap: 5, arrowBounces: 1 };
    scalingLabel = 'ARROWS';
    powerLine ??= 'fires scaling arrows across the arena';
  } else if (raw === 'scythe') {
    archetype = 'wildcard';
    behavior = 'scythe';
    weapon = { orbit: 46, reach: 54, hitRadius: 24, spin: 4.0, damage: 7.6, hitInterval: 0.38, knockback: 260 };
    tuning = { lifesteal: 0.25 };
    scalingLabel = 'HEAL';
  } else if (raw === 'aura') {
    archetype = 'wildcard';
    behavior = 'magnet';
    weapon = { orbit: 42, reach: 32, hitRadius: 22, spin: 2.2, damage: 6.6, hitInterval: 0.34, knockback: 200 };
    tuning = { magnetPull: 560, magnetRepel: 440, pullSeconds: 1.8, repelSeconds: 0.8, auraRadius: 175, auraDps: 6.0 };
    scalingLabel = 'AURA';
    powerLine ??= 'drags the enemy close and burns them in its aura';
  } else if (raw === 'shield') {
    archetype = 'wildcard';
    behavior = 'shield';
    weapon = { orbit: 46, reach: 34, hitRadius: 20, spin: 2.8, damage: 6.8, hitInterval: 0.46, knockback: 360 };
    tuning = { parryHeal: 4, parryShock: 6.5, parryCooldown: 0.5, shieldArc: 0.95, parryChargeMax: 26, counterMult: 0.85 };
    scalingLabel = 'CHARGE';
    powerLine ??= 'parries melee, reflects shots and heals on every parry';
  } else if (raw === 'poison') {
    archetype = 'wildcard';
    behavior = 'poison';
    weapon = { orbit: 36, reach: 34, hitRadius: 16, spin: 6.2, damage: 6.6, hitInterval: 0.3, knockback: 170 };
    tuning = { poisonDps: 1.1, poisonCap: 12 };
    scalingLabel = 'VENOM';
    powerLine ??= 'stacks venom that ticks every second';
  } else if (raw === 'melee') {
    archetype = 'wildcard';
    behavior = 'melee';
    scalingLabel = 'DMG';
  } else {
    // Existing starter archetype: clone stats, then apply the requested identity.
    const base = STARTER_BASE_BY_ID[raw];
    if (base) {
      archetype = raw as Archetype;
      behavior = base.behavior;
      weapon = { ...base.weapon };
      tuning = { ...base.tuning };
      hp = base.hp;
      radius = base.radius;
      baseSpeed = base.baseSpeed;
      scalingLabel = base.scaling.label;
      powerLine ??= base.powerLine;
    }
  }

  if (!powerLine) {
    powerLine =
      scalingType === 'damage'
        ? `gains +${perHit} damage on every hit`
        : scalingType === 'speed'
          ? `gains +${Math.round(perHit * 100)}% speed on every hit`
          : scalingType === 'size'
            ? `grows its weapon by ${Math.round(perHit * 100)}% on every hit`
            : 'fights with a custom fan-made weapon';
  }

  const scaling: ScalingSpec = wildcardSlot
    ? { type: 'none', perHit: 0, label: 'FORM' }
    : { type: scalingType, perHit, label: scalingLabel };
  if (!wildcardSlot) {
    if (behavior === 'bow') {
      scaling.type = 'none';
      scaling.label = 'ARROWS';
    } else {
      scaling.label = weaponFromScaling(scalingType, scaling).label;
    }
  }

  return makeDef({
    id,
    name,
    title: json.title || (isWildcardSlot ? 'Chaos Wildcard' : 'Fan Fighter'),
    archetype: wildcardSlot ? 'wildcard' : archetype,
    behavior,
    kind: isWildcardSlot ? 'starter' : 'custom',
    color,
    accent,
    hook: (json.hook || (wildcardSlot ? 'NEW WEAPON EVERY 5s' : '+2 DMG PER HIT')).toUpperCase(),
    powerLine,
    escalationLine: json.escalationLine ?? (wildcardSlot ? WILDCARD_LINE : `Scales every hit: ${json.hook || `+${perHit} ${scaling.label}`}`),
    overdriveLine: json.overdriveLine ?? OVERDRIVE_LINE,
    fanComment: json.fanComment || `${name} ${json.hook || '+3 DMG'}`.toUpperCase(),
    hp,
    radius,
    baseSpeed,
    weapon,
    scaling,
    tuning,
  });
}

const STARTER_BASE_BY_ID: Record<string, FighterDef> = Object.fromEntries(BASE_STARTERS.map((d) => [d.id, d]));

const WILDCARD_DEFAULT = fighterFromJson(WILDCARD_FALLBACK, true);

export const STARTER_IDS: string[] = [...BASE_STARTERS.map((d) => d.id), 'wildcard'];
export const BALANCE_IDS: string[] = [...STARTER_IDS];

const registry = new Map<string, FighterDef>();
const starterRegistry = new Map<string, FighterDef>();

function rebuildBase(): void {
  registry.clear();
  starterRegistry.clear();
  for (const d of BASE_STARTERS) {
    registry.set(d.id, d);
    starterRegistry.set(d.id, d);
  }
  registry.set('wildcard', WILDCARD_DEFAULT);
  starterRegistry.set('wildcard', WILDCARD_DEFAULT);
}
rebuildBase();

/** Apply entries from data/custom_fighters.json (first 'wildcard' entry fills slot 12). */
export function registerCustomFighters(entries: CustomFighterJson[]): void {
  rebuildBase();
  if (!entries || entries.length === 0) return;
  let wildcardSet = false;
  for (const entry of entries) {
    const isWildcard = !wildcardSet && (entry.id === 'wildcard' || !entry.id);
    if (isWildcard) {
      const def = fighterFromJson({ ...entry, id: 'wildcard' }, true);
      registry.set('wildcard', def);
      starterRegistry.set('wildcard', def);
      wildcardSet = true;
    } else {
      const def = fighterFromJson(entry, false);
      def.kind = 'custom';
      if (!registry.has(def.id)) registry.set(def.id, def);
    }
  }
}

export function getFighter(id: string): FighterDef | undefined {
  return registry.get(id);
}

/** The 12 ranked starter fighters (11 base + wildcard fan slot), in display order. */
export function listStarterFighters(): FighterDef[] {
  return STARTER_IDS.map((id) => registry.get(id) ?? starterRegistry.get(id)!);
}

/** Every registered fighter: starters first, then extra fan fighters. */
export function listAllFighters(): FighterDef[] {
  const starters = listStarterFighters();
  const extras: FighterDef[] = [];
  for (const def of registry.values()) {
    if (!STARTER_IDS.includes(def.id)) extras.push(def);
  }
  return [...starters, ...extras];
}

/** Fan fighters requested by viewers (custom entries from data/custom_fighters.json). */
export function listFanFighters(): FighterDef[] {
  return [...registry.values()].filter((d) => d.kind === 'custom');
}

export function getStarterFallback(): FighterDef {
  return registry.get('sword')!;
}

export const ALL_BUFF_IDS = POWER_BUFFS.map((b) => b.id);

/** Load data/custom_fighters.json in the browser and register the entries. */
export async function loadCustomFightersFromData(): Promise<CustomFightersFile> {
  try {
    const res = await fetch('data/custom_fighters.json', { cache: 'no-cache' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = (await res.json()) as CustomFightersFile;
    if (Array.isArray(data.fighters)) registerCustomFighters(data.fighters);
    return data;
  } catch {
    // Offline or file:// usage keeps the built-in wildcard.
    return { fighters: [WILDCARD_FALLBACK] };
  }
}
