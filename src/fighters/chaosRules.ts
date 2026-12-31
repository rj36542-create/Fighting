import type { ArenaTheme, ChaosRuleDef, ChaosRuleId } from './types';

/** The six hybrid Chaos Rules. One rule rotates per match. */
export const CHAOS_RULES: readonly ChaosRuleDef[] = [
  {
    id: 'standard',
    name: 'STANDARD RANKED DUEL',
    shortName: 'STANDARD',
    description: 'Pure 1v1 skill and scaling powers. No arena tricks.',
    arena: 'wood',
  },
  {
    id: 'speed_doubles',
    name: 'SPEED DOUBLES ON HIT',
    shortName: 'SPEED x2',
    description: 'Every clash boosts arena speed a little more.',
    arena: 'stone',
  },
  {
    id: 'shrinking_lava',
    name: 'SHRINKING LAVA ARENA',
    shortName: 'LAVA ARENA',
    description: 'Outer floor tiles turn into burning hazard zones every 8s.',
    arena: 'lava',
  },
  {
    id: 'boss_vs_minis',
    name: '1 BOSS VS 12 MINIS',
    shortName: 'BOSS 1v12',
    description: 'One giant armored champion versus twelve fast swarm fighters.',
    arena: 'stone',
  },
  {
    id: 'weapon_swap',
    name: 'WEAPON SWAP EVERY 10s',
    shortName: 'WEAPON SWAP',
    description: 'Fighters exchange weapons and powers every 10 seconds.',
    arena: 'wood',
  },
  {
    id: 'ricochet_madness',
    name: 'RICOCHET MADNESS',
    shortName: 'RICOCHET',
    description: 'Bumper pillars launch fighters across the arena at 2x speed.',
    arena: 'ice',
  },
] as const;

export const CHAOS_BY_ID: Record<ChaosRuleId, ChaosRuleDef> = Object.fromEntries(
  CHAOS_RULES.map((rule) => [rule.id, rule]),
) as Record<ChaosRuleId, ChaosRuleDef>;

export function isChaosRuleId(value: string): value is ChaosRuleId {
  return value in CHAOS_BY_ID;
}

export function getChaosRule(id: string): ChaosRuleDef {
  return isChaosRuleId(id) ? CHAOS_BY_ID[id] : CHAOS_BY_ID.standard;
}

export function getChaosName(id: string): string {
  return getChaosRule(id).name;
}

export function defaultArenaForChaos(id: ChaosRuleId): ArenaTheme {
  return getChaosRule(id).arena;
}

export function isArenaTheme(value: string): value is ArenaTheme {
  return value === 'wood' || value === 'stone' || value === 'lava' || value === 'ice';
}
