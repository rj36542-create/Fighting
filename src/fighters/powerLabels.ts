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

// Short live score strip and full challenger card explanation.
export const GROWTH:Record<Archetype,[string,string]>={
  sword:['+3 DEPTH / 2 HITS','Every 2 hits cut 3 cells deeper.'],
  dagger:['HITS ADD SHARDS','More hits fire more shards. Each bounces 3 times.'],
  bow:['HITS ADD ARROWS','More hits fire larger, faster volleys.'],
  hammer:['4TH HIT PULSE','Every 4th hit adds a second shockwave.'],
  shield:['+2 REACH / 2 HITS','Every 2 hits extend the armor line by 2 cells.'],
  laser:['WIDER / 2 HITS','Every 2 hits widen beams. Ricochets grow in steps.'],
  boomerang:['+1 DISC / 2 HITS','Every 2 hits add a spinning blade.'],
  poison:['HITS GROW POOLS','Every 6 hits expand the poison pools.'],
  vampire:['+1 BAT / 3 HITS','Every 3 hits grow the bat swarm. Bites feed it.'],
  magnet:['PULL / 2 HITS','Every 2 hits extend the pull that steals enemy shots.'],
  clone:['SPLIT / 2 HITS','Every 2 hits add a clone to the growing swarm.'],
  wildcard:['MAX +5 / 5 HITS','Every 5 hits raise the maximum roll by 5.'],
};
