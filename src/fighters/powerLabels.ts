import type { Archetype } from './types';

/** Short, readable viewer labels independent of the underlying power math. Every tag is 3 words. */
export const POWER_LABELS:Record<Archetype,string>={
  sword:'Slices wide trenches',
  hammer:'Smashes bigger craters',
  vampire:'Bats cross borders',
  laser:'Wall-bounce laser rays',
  clone:'Splits into mini-clones',
  shield:'Armors border tiles',
  poison:'Spreads contagious poison',
  bow:'Growing arrow volleys',
  boomerang:'Flings orbiting glaives',
  dagger:'Bouncing split shards',
  magnet:'Hijacks enemy summons',
  wildcard:'Rolls random blasts',
};
