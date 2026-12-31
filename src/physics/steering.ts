import type { Archetype } from '../fighters/types';
import type { Rng } from './rng';

/**
 * Territory-lock steering state. Fighters live inside their own colour tiles and
 * bounce elastically off enemy tiles, so steering only picks which frontline
 * point to charge next. No forced enemy hugging, no anti-stalemate hacks.
 */
export type SteeringKind = 'frontline' | 'flank' | 'kite' | 'swarm';

export interface SteeringState {
  kind: SteeringKind;
  timer: number;
  phase: 'move' | 'telegraph' | 'commit';
  dirX: number;
  dirY: number;
  zigzagSign: 1 | -1;
  targetX: number;
  targetY: number;
  wildIndex: number;
  scanAt: number;
}

const TAU = Math.PI * 2;

export function steeringKindForArchetype(arch: Archetype): SteeringKind {
  switch (arch) {
    case 'bow':
    case 'laser':
      return 'kite';
    case 'clone':
      return 'swarm';
    case 'boomerang':
    case 'dagger':
      return 'flank';
    default:
      return 'frontline';
  }
}

export function createSteeringState(arch: Archetype, rng: Rng): SteeringState {
  const ang = rng.range(0, TAU);
  return {
    kind: steeringKindForArchetype(arch),
    timer: rng.range(0.1, 0.4),
    phase: 'move',
    dirX: Math.cos(ang),
    dirY: Math.sin(ang),
    zigzagSign: rng.sign() > 0 ? 1 : -1,
    targetX: 540,
    targetY: 895,
    wildIndex: 0,
    scanAt: -1,
  };
}
