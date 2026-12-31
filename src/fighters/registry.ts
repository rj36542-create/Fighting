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
    hook: 'CRIMSON CLEAVE',
    powerLine: 'every 2 border hits: +1 cleave depth (2 → 3 → 4 → 6 → 8 tiles)',
    escalationLine: 'Lunge + broadsword sweep carves a straight trench deep into enemy land',
    overdriveLine: 'Cleave depth grows every 2 border hits (2 → 3 → 4 → 6 → 8)',
    directionStyle: 'CRIMSON BLADE',
    doublingLine: 'Cleave depth grows every 2 border hits (2 → 3 → 4 → 6 → 8)',
    fanComment: 'SWORD DASH',
    hp: 285,
    radius: 40,
    baseSpeed: 430,
    weapon: { orbit: 46, reach: 78, hitRadius: 24, spin: 4.2, damage: 8.5, hitInterval: 0.56, knockback: 260 },
    scaling: { type: 'size', perHit: 0.06, label: 'CLEAVE' },
    tuning: { swordAdd: 2, bladeGrow: 0.06 },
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
    hook: 'NEON FLURRY',
    powerLine: 'every border hit: +1 flurry stab (2 → 3 → 5 → 8 strikes) and a small bounce speed ramp',
    escalationLine: 'Neon afterimages + 0.2s crisscrossing twin-blade burst',
    overdriveLine: 'Flurry grows every border hit (2 → 3 → 5 → 8)',
    directionStyle: 'NEON TWIN',
    doublingLine: 'Flurry grows every border hit (2 → 3 → 5 → 8)',
    fanComment: 'DAGGER BLITZ',
    hp: 265,
    radius: 38,
    baseSpeed: 500,
    weapon: { orbit: 42, reach: 52, hitRadius: 19, spin: 8.8, damage: 7.0, hitInterval: 0.2, knockback: 190 },
    scaling: { type: 'speed', perHit: 0.1, label: 'FLURRY' },
    tuning: { speedGrow: 0.1, bladeGrow: 0.04 },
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
    hook: 'TITAN CRUSHER',
    powerLine: 'every 3 border slams doubles slam force and widens the crater (1×1 → 3×3 → 5×5 → 7×7)',
    escalationLine: 'Wind-up slam + molten cracks + shockwave; twin ghost-hammers at tier 3+',
    overdriveLine: 'Slam crater grows every 3 border hits (1×1 → 7×7 + twin slams)',
    directionStyle: 'TITAN CRUSHER',
    doublingLine: 'Slam crater grows every 3 border hits (1×1 → 7×7 + twin slams)',
    fanComment: 'HAMMER CRATER',
    hp: 300,
    radius: 44,
    baseSpeed: 390,
    weapon: { orbit: 50, reach: 70, hitRadius: 34, spin: 2.3, damage: 9.5, hitInterval: 0.82, knockback: 700 },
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
    hook: 'VOLLEY ARCHER',
    powerLine: 'every 3 wall or border bounces: +1 arrow per fan volley (1 → 2 → 3 → 5 → 8 → 12)',
    escalationLine: 'Bowstring draw + snapping fan of streaking golden arrows',
    overdriveLine: '+1 arrow per volley every 3 bounces (1 → 2 → 3 → 5 → 8 → 12)',
    directionStyle: 'VOLLEY ARCHER',
    doublingLine: '+1 arrow per volley every 3 bounces (1 → 2 → 3 → 5 → 8 → 12)',
    fanComment: 'BOW VOLLEY',
    hp: 265,
    radius: 39,
    baseSpeed: 375,
    weapon: { orbit: 42, reach: 44, hitRadius: 16, spin: 2.8, damage: 6.5, hitInterval: 0.5, knockback: 160, fireInterval: 1.25, projectileSpeed: 840 },
    scaling: { type: 'none', perHit: 0, label: 'VOLLEY' },
    tuning: { arrowDamage: 6.6, arrowsEvery: 3, arrowCap: 9, arrowBounces: 1 },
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
    hook: 'MITOSIS ORB',
    powerLine: 'every 5 border hits splits every clone in two (1 → 2 → 4 → 8 → 16 → 24)',
    escalationLine: 'Jelly-stretch split with cyan pop ring; clones bounce and hit the border everywhere',
    overdriveLine: 'Clone count doubles every 5 border hits (cap 24)',
    directionStyle: 'MITOSIS ORB',
    doublingLine: 'Clone count doubles every 5 border hits (cap 24)',
    fanComment: 'CLONE SWARM',
    hp: 275,
    radius: 40,
    baseSpeed: 430,
    weapon: { orbit: 44, reach: 46, hitRadius: 20, spin: 7.2, damage: 10.0, hitInterval: 0.27, knockback: 190 },
    scaling: { type: 'none', perHit: 0, label: 'CLONES' },
    tuning: { cloneEvery: 3, cloneCap: 10, cloneHp: 96, cloneDamage: 12.0, cloneInterval: 0.22 },
  }),
  makeDef({
    id: 'shield',
    name: 'SHIELD',
    title: 'Aegis Phalanx',
    archetype: 'shield',
    behavior: 'shield',
    kind: 'starter',
    color: '#818cf8',
    accent: '#e0e5ff',
    hook: 'AEGIS PHALANX',
    powerLine: 'captured tiles gain 2-hit armor; every 4 border hits fires a wide Phalanx Bulldozer Wave',
    escalationLine: 'Gong flash + wide cyan hex energy wall shoving the frontline',
    overdriveLine: 'Every 4th hit: Phalanx wave across 9 lanes; every capture gains 2-hit armor',
    directionStyle: 'AEGIS PHALANX',
    doublingLine: 'Every 4th hit: Phalanx wave across 9 lanes; every capture gains 2-hit armor',
    fanComment: 'SHIELD PHALANX',
    hp: 295,
    radius: 42,
    baseSpeed: 410,
    weapon: { orbit: 48, reach: 44, hitRadius: 23, spin: 2.8, damage: 8.0, hitInterval: 0.6, knockback: 360 },
    scaling: { type: 'none', perHit: 0, label: 'ARMOR' },
    tuning: { parryHeal: 3, parryShock: 6.0, parryCooldown: 0.85, shieldArc: 1.15, parryChargeMax: 24, counterMult: 0.85 },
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
    hook: 'ORBIT CUTTER',
    powerLine: 'every 3 caught glaives: +1 active glaive (1 → 2 → 3 → 4 → 6)',
    escalationLine: 'Curved return loops with ribbon trails; slices on the way out and back',
    overdriveLine: '+1 glaive every 3 catches (1 → 2 → 3 → 4 → 6)',
    directionStyle: 'ORBIT CUTTER',
    doublingLine: '+1 glaive every 3 catches (1 → 2 → 3 → 4 → 6)',
    fanComment: 'GLAIVE ARC',
    hp: 275,
    radius: 40,
    baseSpeed: 440,
    weapon: { orbit: 44, reach: 48, hitRadius: 20, spin: 3.8, damage: 7.0, hitInterval: 0.52, knockback: 220, fireInterval: 1.3, projectileSpeed: 720 },
    scaling: { type: 'size', perHit: 0.08, label: 'GLAIVES' },
    tuning: { boomGrow: 0.07, boomCap: 2.2, boomActiveCap: 4, boomHomingDelay: 0.45, boomReturnSpeed: 880 },
  }),
  makeDef({
    id: 'laser',
    name: 'LASER',
    title: 'Prism Rail-Cannon',
    archetype: 'laser',
    behavior: 'laser',
    kind: 'starter',
    color: '#e879f9',
    accent: '#fbe0ff',
    hook: 'PRISM RAIL-CANNON',
    powerLine: 'piercing beam every 2 hits; every 3 hits adds +1 beam (wall ricochet at 4+ beams)',
    escalationLine: 'Charge ring + recoil + thick magenta-white beams with sparks',
    overdriveLine: '+1 parallel beam every 3 border hits (up to 5, ricochets at 4+)',
    directionStyle: 'PRISM RAIL-CANNON',
    doublingLine: '+1 parallel beam every 3 border hits (up to 5, ricochets at 4+)',
    fanComment: 'LASER SWEEP',
    hp: 265,
    radius: 39,
    baseSpeed: 340,
    weapon: { orbit: 42, reach: 48, hitRadius: 16, spin: 1.8, damage: 6.0, hitInterval: 0.58, knockback: 180 },
    scaling: { type: 'none', perHit: 0, label: 'BEAMS' },
    tuning: { laserDamage: 12, chargeBase: 1.15, chargeDrop: 0.25, chargeMin: 0.42, beamLife: 0.28, beamWidth: 34, beamRange: 1450 },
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
    hook: 'GRAVITY CORE',
    powerLine: 'border pulse rips enemy tiles inward (+2 per 3 hits) and hijacks enemy projectiles',
    escalationLine: 'Coil crackles with blue-red arcs; hijacked summons turn electric blue and attack their owner',
    overdriveLine: 'Every 3 hits: +2 tiles ripped and wider hijack field',
    directionStyle: 'GRAVITY CORE',
    doublingLine: 'Every 3 hits: +2 tiles ripped and wider hijack field',
    fanComment: 'MAGNET PULSE',
    hp: 285,
    radius: 42,
    baseSpeed: 420,
    weapon: { orbit: 44, reach: 42, hitRadius: 24, spin: 2.2, damage: 6.0, hitInterval: 0.62, knockback: 240 },
    scaling: { type: 'none', perHit: 0, label: 'HIJACK' },
    tuning: { magnetPull: 640, magnetRepel: 480, pullSeconds: 1.45, repelSeconds: 0.5, auraRadius: 175, auraDps: 2.6 },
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
    hook: 'VENOM FANG',
    powerLine: 'border hits infect enemy tiles; infected tiles spread to neighbors every 1.2s',
    escalationLine: 'Twin fangs snap emerald droplets; contagion creeps tile by tile',
    overdriveLine: 'Every 3 hits: faster contagion ticks and wider spread radius',
    directionStyle: 'VENOM FANG',
    doublingLine: 'Every 3 hits: faster contagion ticks and wider spread radius',
    fanComment: 'POISON BLEED',
    hp: 270,
    radius: 40,
    baseSpeed: 445,
    weapon: { orbit: 42, reach: 54, hitRadius: 19, spin: 4.6, damage: 6.4, hitInterval: 0.48, knockback: 185 },
    scaling: { type: 'none', perHit: 0, label: 'SPREAD' },
    tuning: { poisonDps: 0.74, poisonCap: 12 },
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
    hook: 'BLOOD SCYTHE',
    powerLine: 'every 3 border slashes spawns 1 blood bat; every 6 tiles bitten spawns +1 bat (cap 12)',
    escalationLine: 'Crimson scythe smear + flapping bats dive-biting enemy tiles',
    overdriveLine: 'Bats spawn from border slashes and from every 6 tiles they bite',
    directionStyle: 'BLOOD SCYTHE',
    doublingLine: 'Bats spawn from border slashes and from every 6 tiles they bite',
    fanComment: 'VAMPIRE SIPHON',
    hp: 280,
    radius: 41,
    baseSpeed: 435,
    weapon: { orbit: 46, reach: 76, hitRadius: 27, spin: 6.2, damage: 10.0, hitInterval: 0.28, knockback: 260 },
    scaling: { type: 'none', perHit: 0, label: 'BATS' },
    tuning: { lifesteal: 0.25 },
  }),
];

const WILDCARD_LINE = 'Shifts between Dash, Sniper, Bulldozer & Swarm every 5s while morphing weapons and doubling power';

const WILDCARD_FALLBACK: CustomFighterJson = {
  id: 'wildcard',
  name: 'WILDCARD',
  title: 'Chaos Shifter',
  archetype: 'wildcard',
  scaling: 'none',
  scalingPerHit: 0,
  weaponName: 'Chaos D20',
  color: '#facc15',
  accent: '#fff4b8',
  hook: 'CHAOS SHIFTER',
  powerLine: WILDCARD_LINE,
  escalationLine: 'Rolls a new fighter identity every 5s with its real power, math and animation',
  overdriveLine: 'Rolls a new identity every 5s (keeps live summons and viruses)',
  fanComment: 'WILDCARD CHAOS',
};

function weaponFromScaling(type: ScalingSpec['type'], base: ScalingSpec): ScalingSpec {
  const label = type === 'damage' ? 'DMG' : type === 'speed' ? 'BOUNCE' : type === 'size' ? 'SIZE' : base.label;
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
  let radius = 40;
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
    radius = 41;
    baseSpeed = 420;
    scalingLabel = 'FORM';
    powerLine ??= WILDCARD_LINE;
  } else if (raw === 'ranged') {
    archetype = 'wildcard';
    behavior = 'bow';
    weapon = { orbit: 42, reach: 44, hitRadius: 16, spin: 3.2, damage: 6.5, hitInterval: 0.3, knockback: 150, fireInterval: 1.0, projectileSpeed: 800 };
    tuning = { arrowDamage: 6.5, arrowsEvery: 3, arrowCap: 9, arrowBounces: 1 };
    scalingLabel = 'VOLLEY';
    powerLine ??= 'fires scaling arrow lanes across the arena';
  } else if (raw === 'scythe') {
    archetype = 'wildcard';
    behavior = 'scythe';
    weapon = { orbit: 46, reach: 76, hitRadius: 27, spin: 4.0, damage: 7.6, hitInterval: 0.38, knockback: 260 };
    tuning = { lifesteal: 0.25 };
    scalingLabel = 'SIPHON';
  } else if (raw === 'aura') {
    archetype = 'wildcard';
    behavior = 'magnet';
    weapon = { orbit: 44, reach: 42, hitRadius: 22, spin: 2.2, damage: 6.6, hitInterval: 0.34, knockback: 200 };
    tuning = { magnetPull: 560, magnetRepel: 440, pullSeconds: 1.8, repelSeconds: 0.8, auraRadius: 175, auraDps: 6.0 };
    scalingLabel = 'PULSE';
    powerLine ??= 'drags the enemy close and ripples tile rings';
  } else if (raw === 'shield') {
    archetype = 'wildcard';
    behavior = 'shield';
    weapon = { orbit: 48, reach: 44, hitRadius: 20, spin: 2.8, damage: 6.8, hitInterval: 0.46, knockback: 360 };
    tuning = { parryHeal: 4, parryShock: 6.5, parryCooldown: 0.5, shieldArc: 1.1, parryChargeMax: 24, counterMult: 0.85 };
    scalingLabel = 'WAVE';
    powerLine ??= 'bulldozes frontline tiles and reflects shots at 2x speed';
  } else if (raw === 'poison') {
    archetype = 'wildcard';
    behavior = 'poison';
    weapon = { orbit: 42, reach: 54, hitRadius: 19, spin: 6.2, damage: 6.6, hitInterval: 0.3, knockback: 170 };
    tuning = { poisonDps: 1.1, poisonCap: 12 };
    scalingLabel = 'SPREAD';
    powerLine ??= 'drops toxic bio-pools that bleed across enemy tiles';
  } else if (raw === 'melee') {
    archetype = 'wildcard';
    behavior = 'melee';
    weapon = { orbit: 46, reach: 72, hitRadius: 22, spin: 5.4, damage: 7.2, hitInterval: 0.38, knockback: 240 };
    scalingLabel = 'REACH';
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
        ? `doubles territory capture power every 5s`
        : scalingType === 'speed'
          ? `gains +${Math.round(perHit * 100)}% speed and doubles every 5s`
          : scalingType === 'size'
            ? `grows weapon reach by ${Math.round(perHit * 100)}% and doubles every 5s`
            : 'fights with a custom fan-made weapon';
  }

  const scaling: ScalingSpec = wildcardSlot
    ? { type: 'none', perHit: 0, label: 'FORM' }
    : { type: scalingType, perHit, label: scalingLabel };
  if (!wildcardSlot) {
    if (behavior === 'bow') {
      scaling.type = 'none';
      scaling.label = 'VOLLEY';
    } else {
      scaling.label = weaponFromScaling(scalingType, scaling).label;
    }
  }

  return makeDef({
    id,
    name,
    title: json.title || (isWildcardSlot ? 'Chaos Shifter' : 'Fan Fighter'),
    archetype: wildcardSlot ? 'wildcard' : archetype,
    behavior,
    kind: isWildcardSlot ? 'starter' : 'custom',
    color,
    accent,
    hook: (json.hook || (wildcardSlot ? 'CHAOS SHIFTER' : 'TERRITORY')).replace(/\s*·\s*2x.*$/i, '').toUpperCase(),
    powerLine,
    escalationLine: json.escalationLine ?? (wildcardSlot ? WILDCARD_LINE : `Scales every 5s: ${json.hook || `+${perHit} ${scaling.label}`}`),
    overdriveLine: json.overdriveLine ?? 'Custom territory scaling',
    directionStyle: wildcardSlot ? 'CHAOS SHIFTER' : 'DIRECTIONAL BRAWLER',
    doublingLine: json.overdriveLine ?? 'Custom territory scaling',
    fanComment: json.fanComment || `${name} V3`.toUpperCase(),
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
