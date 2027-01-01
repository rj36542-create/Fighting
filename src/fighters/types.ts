import { P } from '../theme/palette';
/** Shared fighter, weapon, chaos and buff types. */

export const ARCHETYPE_IDS = [
  'sword',
  'dagger',
  'hammer',
  'bow',
  'clone',
  'shield',
  'boomerang',
  'laser',
  'magnet',
  'poison',
  'vampire',
  'wildcard',
] as const;

export type Archetype = (typeof ARCHETYPE_IDS)[number];

/** Engine behaviour family. `wildcard` fan fighters resolve to one of these. */
export type BehaviorKind =
  | 'melee'
  | 'scythe'
  | 'bow'
  | 'clone'
  | 'shield'
  | 'boomerang'
  | 'laser'
  | 'magnet'
  | 'poison'
  | 'wildcard';

export type ChaosRuleId =
  | 'standard'
  | 'speed_doubles'
  | 'shrinking_lava'
  | 'boss_vs_minis'
  | 'weapon_swap'
  | 'ricochet_madness';

export type ArenaTheme = 'wood' | 'stone' | 'lava' | 'ice';

export type PowerBuffId = 'giant' | 'triple' | 'vampire' | 'berserk' | 'shield_recharge';

export type ScalingType = 'damage' | 'speed' | 'size' | 'none';

export interface WeaponSpec {
  /** Distance from body centre to the middle of the weapon. */
  orbit: number;
  /** Half-length of the weapon head beyond `orbit`. */
  reach: number;
  /** Collision radius of the weapon head. */
  hitRadius: number;
  /** Base angular speed (rad/s). */
  spin: number;
  /** Base damage per hit. */
  damage: number;
  /** Minimum time between hits on the same target (s). */
  hitInterval: number;
  /** Impulse applied to the target on hit (px/s). */
  knockback: number;
  /** Seconds between shots for ranged weapons (0 when not used). */
  fireInterval: number;
  /** Projectile speed for ranged weapons (0 when not used). */
  projectileSpeed: number;
}

export interface ScalingSpec {
  type: ScalingType;
  perHit: number;
  /** HUD label, e.g. DMG, SPD, SIZE, ARROWS. */
  label: string;
}

/** Per-archetype numeric tuning. Missing values fall back to engine defaults. */
export interface FighterTuning {
  swordAdd?: number;
  speedGrow?: number;
  spinGrowCap?: number;
  slamMult?: number;
  slamWindow?: number;
  arrowDamage?: number;
  arrowsEvery?: number;
  arrowCap?: number;
  arrowBounces?: number;
  cloneEvery?: number;
  cloneCap?: number;
  cloneHp?: number;
  cloneDamage?: number;
  cloneInterval?: number;
  parryHeal?: number;
  parryShock?: number;
  parryCooldown?: number;
  shieldArc?: number;
  boomGrow?: number;
  boomCap?: number;
  boomActiveCap?: number;
  boomHomingDelay?: number;
  boomReturnSpeed?: number;
  laserDamage?: number;
  chargeBase?: number;
  chargeDrop?: number;
  chargeMin?: number;
  beamLife?: number;
  beamWidth?: number;
  beamRange?: number;
  magnetPull?: number;
  magnetRepel?: number;
  pullSeconds?: number;
  repelSeconds?: number;
  auraRadius?: number;
  auraDps?: number;
  poisonDps?: number;
  poisonCap?: number;
  lifesteal?: number;
  /** Extra multiplier applied to blade length per hit (sword 0.08, dagger 0.05). */
  bladeGrow?: number;
  /** Step added to the hammer slam multiplier every 4 hits (1.8 -> 2.4 -> 3.2). */
  slamStep?: number;
  /** Stored parry charge needed before Shield releases a counter shockwave. */
  parryChargeMax?: number;
  /** Damage multiplier for the Shield counter shockwave. */
  counterMult?: number;
  /** Wildcard: seconds between random weapon forms. */
  wildEvery?: number;
  /** Wildcard: permanent damage bonus per swap. */
  wildBonus?: number;
}

export interface FighterDef {
  id: string;
  name: string;
  title: string;
  archetype: Archetype;
  behavior: BehaviorKind;
  kind: 'starter' | 'custom';
  /** Primary body colour. */
  color: string;
  /** Highlight / rim colour. */
  accent: string;
  /** Short 3-word power hook shown on intro cards. */
  hook: string;
  /** One-line power explanation used by the voiceover script. */
  powerLine: string;
  /** V2: one-line escalation rule shown in the Sandbox preview card. */
  escalationLine?: string;
  /** V2: one-line low-HP Overdrive explanation shown in the Sandbox preview card. */
  overdriveLine?: string;
  /** V3: signature directional movement style label & 5-second doubling rule. */
  directionStyle?: string;
  doublingLine?: string;
  /** Comment-bait text used by falling comment cards. */
  fanComment: string;
  hp: number;
  radius: number;
  baseSpeed: number;
  weapon: WeaponSpec;
  scaling: ScalingSpec;
  tuning: FighterTuning;
}

/** Raw JSON shape for data/custom_fighters.json. */
export interface CustomFighterJson {
  id: string;
  name: string;
  title?: string;
  archetype?: 'melee' | 'ranged' | 'scythe' | 'aura' | 'shield' | 'poison' | Archetype;
  scaling?: ScalingType;
  scalingPerHit?: number;
  weaponName?: string;
  color?: string;
  accent?: string;
  hook?: string;
  powerLine?: string;
  escalationLine?: string;
  overdriveLine?: string;
  fanComment?: string;
}

export interface CustomFightersFile {
  comment?: string;
  fighters: CustomFighterJson[];
}

export interface ChaosRuleDef {
  id: ChaosRuleId;
  name: string;
  shortName: string;
  description: string;
  arena: ArenaTheme;
}

export interface PowerBuffDef {
  id: PowerBuffId;
  name: string;
  description: string;
  color: string;
}

export const POWER_BUFFS: readonly PowerBuffDef[] = [
  { id: 'giant', name: 'GIANT WEAPON', description: '2x weapon size', color: P.GOLD },
  { id: 'triple', name: 'TRIPLE THREAT', description: '3x weapons and shots', color: P.DAGGER },
  { id: 'vampire', name: 'VAMPIRE LIFESTEAL', description: 'heal 40% of damage dealt', color: P.BURNT_ORANGE },
  { id: 'berserk', name: 'BERSERK SPEED', description: '+45% speed and +25% damage', color: P.BURNT_ORANGE },
  { id: 'shield_recharge', name: 'SHIELD RECHARGE', description: '35 HP shield that recharges', color: P.LIGHT_AQUA },
] as const;

export function getPowerBuff(id: PowerBuffId): PowerBuffDef {
  return POWER_BUFFS.find((b) => b.id === id) ?? POWER_BUFFS[0];
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}
