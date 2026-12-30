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
  orbit: 34,
  reach: 28,
  hitRadius: 16,
  spin: 4,
  damage: 4,
  hitInterval: 0.32,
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
    hook: '+2 DMG PER HIT',
    powerLine: 'adds +2 damage to every hit, climbing from 3 to 5 to 7 to 9',
    fanComment: 'SWORD +2 DMG',
    hp: 100,
    radius: 30,
    baseSpeed: 420,
    weapon: { orbit: 40, reach: 50, hitRadius: 18, spin: 4.7, damage: 3, hitInterval: 0.36, knockback: 240 },
    scaling: { type: 'damage', perHit: 2, label: 'DMG' },
    tuning: { swordAdd: 2 },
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
    hook: '+15% SPEED PER HIT',
    powerLine: 'gets 15% faster movement and spin on every hit until it becomes a blur',
    fanComment: 'DAGGER SPEED MAIN',
    hp: 100,
    radius: 27,
    baseSpeed: 495,
    weapon: { orbit: 34, reach: 27, hitRadius: 16, spin: 8.0, damage: 6.2, hitInterval: 0.2, knockback: 200 },
    scaling: { type: 'speed', perHit: 0.15, label: 'SPD' },
    tuning: { speedGrow: 0.15 },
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
    hook: '2.5x WALL SLAM',
    powerLine: 'deals 2.5x bonus damage when it slams an enemy into a wall',
    fanComment: 'HAMMER BONK',
    hp: 100,
    radius: 33,
    baseSpeed: 385,
    weapon: { orbit: 44, reach: 52, hitRadius: 29, spin: 2.6, damage: 4.4, hitInterval: 0.6, knockback: 720 },
    scaling: { type: 'none', perHit: 0, label: 'SLAM' },
    tuning: { slamMult: 2.5, slamWindow: 1.0 },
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
    hook: '+1 ARROW / 3 HITS',
    powerLine: 'adds one extra arrow to every volley for every three hits',
    fanComment: 'BOW ARROW SPAM',
    hp: 100,
    radius: 28,
    baseSpeed: 430,
    weapon: { orbit: 34, reach: 26, hitRadius: 14, spin: 3.2, damage: 4, hitInterval: 0.3, knockback: 150, fireInterval: 1.5, projectileSpeed: 780 },
    scaling: { type: 'none', perHit: 0, label: 'ARROWS' },
    tuning: { arrowDamage: 3.0, arrowsEvery: 3, arrowCap: 4, arrowBounces: 1 },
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
    hook: 'CLONE EVERY 4 HITS',
    powerLine: 'spawns a 25 HP mini-clone every four hits, up to six at once',
    fanComment: 'CLONE ARMY',
    hp: 100,
    radius: 30,
    baseSpeed: 405,
    weapon: { orbit: 38, reach: 34, hitRadius: 17, spin: 6.2, damage: 6.4, hitInterval: 0.24, knockback: 200 },
    scaling: { type: 'none', perHit: 0, label: 'CLONES' },
    tuning: { cloneEvery: 4, cloneCap: 6, cloneHp: 25, cloneDamage: 6.0, cloneInterval: 0.4 },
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
    hook: 'PARRY HEALS +4',
    powerLine: 'parries melee, reflects projectiles, heals 4 HP and shocks the attacker',
    fanComment: 'SHIELD PARRY',
    hp: 100,
    radius: 31,
    baseSpeed: 410,
    weapon: { orbit: 46, reach: 34, hitRadius: 20, spin: 3.4, damage: 8.2, hitInterval: 0.35, knockback: 360 },
    scaling: { type: 'none', perHit: 0, label: 'HEAL' },
    tuning: { parryHeal: 4, parryShock: 8.2, parryCooldown: 0.35, shieldArc: 1.1 },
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
    hook: '+12% SIZE PER CATCH',
    powerLine: 'throws looping blades that grow 12% bigger on every catch',
    fanComment: 'BOOMERANG',
    hp: 100,
    radius: 29,
    baseSpeed: 430,
    weapon: { orbit: 36, reach: 28, hitRadius: 17, spin: 4.0, damage: 5.2, hitInterval: 0.35, knockback: 220, fireInterval: 1.3, projectileSpeed: 660 },
    scaling: { type: 'size', perHit: 0.12, label: 'SIZE' },
    tuning: { boomGrow: 0.12, boomCap: 2.6, boomActiveCap: 2, boomHomingDelay: 0.42, boomReturnSpeed: 820 },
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
    hook: 'CHARGE CUTS PER HIT',
    powerLine: 'charges a piercing beam and cuts 0.15 seconds off the charge after every hit',
    fanComment: 'LASER BEAM',
    hp: 100,
    radius: 30,
    baseSpeed: 405,
    weapon: { orbit: 34, reach: 26, hitRadius: 14, spin: 1.8, damage: 4.6, hitInterval: 0.3, knockback: 140 },
    scaling: { type: 'none', perHit: 0, label: 'CHARGE' },
    tuning: { laserDamage: 4.6, chargeBase: 2.2, chargeDrop: 0.15, chargeMin: 1.15, beamLife: 0.3, beamWidth: 26, beamRange: 1400 },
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
    hook: 'PULL, REPEL, BURN',
    powerLine: 'drags the enemy in, then blasts them away while the aura burns',
    fanComment: 'MAGNET PULL',
    hp: 100,
    radius: 32,
    baseSpeed: 420,
    weapon: { orbit: 40, reach: 30, hitRadius: 22, spin: 2.2, damage: 3.4, hitInterval: 0.3, knockback: 200 },
    scaling: { type: 'none', perHit: 0, label: 'AURA' },
    tuning: { magnetPull: 760, magnetRepel: 540, pullSeconds: 2.1, repelSeconds: 0.9, auraRadius: 195, auraDps: 8.0 },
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
    hook: 'STACKING VENOM 1 HP/s',
    powerLine: 'stacks venom that ticks 1 HP per second per stack',
    fanComment: 'POISON STACKS',
    hp: 100,
    radius: 29,
    baseSpeed: 440,
    weapon: { orbit: 35, reach: 34, hitRadius: 16, spin: 6.2, damage: 2.0, hitInterval: 0.31, knockback: 170 },
    scaling: { type: 'none', perHit: 0, label: 'VENOM' },
    tuning: { poisonDps: 1.0, poisonCap: 8 },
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
    hook: 'HEALS 35% OF DAMAGE',
    powerLine: 'heals 35% of all damage it deals with its sweeping scythe',
    fanComment: 'VAMPIRE HEAL',
    hp: 100,
    radius: 31,
    baseSpeed: 410,
    weapon: { orbit: 46, reach: 56, hitRadius: 24, spin: 4.6, damage: 7.2, hitInterval: 0.34, knockback: 260 },
    scaling: { type: 'none', perHit: 0, label: 'HEAL' },
    tuning: { lifesteal: 0.35 },
  }),
];

const WILDCARD_FALLBACK: CustomFighterJson = {
  id: 'wildcard',
  name: 'WILDCARD',
  title: 'Fan Slot',
  archetype: 'melee',
  scaling: 'damage',
  scalingPerHit: 2,
  weaponName: 'Rune Blade',
  color: '#facc15',
  accent: '#fff4b8',
  hook: '+2 DMG PER HIT',
  powerLine: 'gains +2 damage on every single hit',
  fanComment: 'WILDCARD +2 DMG',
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
  let weapon: Partial<WeaponSpec> = { orbit: 38, reach: 46, hitRadius: 18, spin: 5.4, damage: 2.6, hitInterval: 0.4, knockback: 240 };
  let tuning: FighterDef['tuning'] = {};
  let hp = 100;
  let radius = 30;
  let baseSpeed = 420;
  let scalingLabel = 'DMG';
  let powerLine = json.powerLine;

  const scalingType: ScalingSpec['type'] = json.scaling ?? 'damage';
  const perHit = json.scalingPerHit ?? (scalingType === 'damage' ? 2 : scalingType === 'speed' ? 0.15 : 0.12);

  if (raw === 'melee') {
    archetype = 'wildcard';
    behavior = 'melee';
    scalingLabel = 'DMG';
  } else if (raw === 'ranged') {
    archetype = 'wildcard';
    behavior = 'bow';
    weapon = { orbit: 34, reach: 26, hitRadius: 14, spin: 3.2, damage: 4, hitInterval: 0.3, knockback: 150, fireInterval: 1.4, projectileSpeed: 780 };
    tuning = { arrowDamage: 4.2, arrowsEvery: 3, arrowCap: 4, arrowBounces: 1 };
    scalingLabel = 'ARROWS';
    powerLine ??= 'fires scaling arrows across the arena';
  } else if (raw === 'scythe') {
    archetype = 'wildcard';
    behavior = 'scythe';
    weapon = { orbit: 46, reach: 52, hitRadius: 24, spin: 3.8, damage: 5.0, hitInterval: 0.4, knockback: 260 };
    tuning = { lifesteal: 0.25 };
    scalingLabel = 'HEAL';
  } else if (raw === 'aura') {
    archetype = 'wildcard';
    behavior = 'magnet';
    weapon = { orbit: 40, reach: 30, hitRadius: 22, spin: 2.2, damage: 3.4, hitInterval: 0.3, knockback: 200 };
    tuning = { magnetPull: 500, magnetRepel: 420, pullSeconds: 2.0, repelSeconds: 0.9, auraRadius: 170, auraDps: 3.0 };
    scalingLabel = 'AURA';
    powerLine ??= 'drags the enemy close and burns them in its aura';
  } else if (raw === 'shield') {
    archetype = 'wildcard';
    behavior = 'shield';
    weapon = { orbit: 46, reach: 34, hitRadius: 20, spin: 2.6, damage: 4.2, hitInterval: 0.6, knockback: 360 };
    tuning = { parryHeal: 4, parryShock: 4.2, parryCooldown: 0.6, shieldArc: 0.95 };
    scalingLabel = 'HEAL';
    powerLine ??= 'parries melee, reflects shots and heals on every parry';
  } else if (raw === 'poison') {
    archetype = 'wildcard';
    behavior = 'poison';
    weapon = { orbit: 35, reach: 34, hitRadius: 16, spin: 6.2, damage: 3.3, hitInterval: 0.27, knockback: 170 };
    tuning = { poisonDps: 1.0, poisonCap: 8 };
    scalingLabel = 'VENOM';
    powerLine ??= 'stacks venom that ticks every second';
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

  const scaling: ScalingSpec = {
    type: scalingType,
    perHit,
    label: scalingType === 'damage' && raw !== 'melee' && raw !== 'wildcard' && behavior === 'bow' ? 'ARROWS' : scalingLabel,
  };
  // Ranged fan fighters keep arrow scaling; other fan fighters use the chosen scaling stat.
  if (behavior === 'bow') {
    scaling.type = 'none';
    scaling.label = 'ARROWS';
  } else {
    scaling.label = weaponFromScaling(scalingType, scaling).label;
  }

  return makeDef({
    id,
    name,
    title: json.title || (isWildcardSlot ? 'Fan Slot' : 'Fan Fighter'),
    archetype,
    behavior,
    kind: isWildcardSlot ? 'starter' : 'custom',
    color,
    accent,
    hook: (json.hook || '+2 DMG PER HIT').toUpperCase(),
    powerLine,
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
