import type { Archetype } from './types';

/** Short, readable viewer labels independent of the underlying power math. */
export const POWER_LABELS:Record<Archetype,string>={
  sword:'Slices wide trenches',
  hammer:'Smashes bigger craters',
  vampire:'Sends bats over borders',
  laser:'Ricochets beams off walls',
  clone:'Splits into mini-clones',
  shield:'Zips armor along borders',
  poison:'Spreads contagious poison',
  bow:'Fires growing arrow volleys',
  boomerang:'Flings orbiting glaives',
  dagger:'Splits into bouncing shards',
  magnet:'Rips cells, hijacks summons',
  wildcard:'Rolls random capture power',
};
