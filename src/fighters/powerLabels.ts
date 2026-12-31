import type { Archetype } from './types';

/** Short, readable viewer labels independent of the underlying power math. */
export const POWER_LABELS:Record<Archetype,string>={
  sword:'Slices wide trenches',
  hammer:'Smashes bigger craters',
  vampire:'Sends bats over borders',
  laser:'Fires piercing laser beams',
  clone:'Splits into mini-clones',
  shield:'Locks armored shields',
  poison:'Spreads contagious poison',
  bow:'Fires growing arrow volleys',
  boomerang:'Throws returning glaives',
  dagger:'Strikes in rapid flurries',
  magnet:'Rips cells, hijacks summons',
  wildcard:'Rolls random capture power',
};
