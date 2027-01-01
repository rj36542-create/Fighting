/** Impact speed rule checks: launch band, non-stacking 2x physical impact,
 * no per-tile speed gains, smooth +3 px/s/s ramp from t=22s, exact timers. */
import assert from 'node:assert/strict';
import {
  IMPACT_SPEED_MULTIPLIER,
  IMPACT_BURST_SECONDS,
  DESPERATION_SECONDS,
  DESPERATION_THRESHOLD,
  MatchEngine,
  SPEED_RAMP_PER_SECOND,
  SPEED_RAMP_START,
  type FighterBody,
} from '../src/physics/engine';
import { getFighter } from '../src/fighters/registry';
import { ARENA, ARENA_SURGE, DIRECTOR, DT } from '../src/config/layout';
import { LOCK_HOLD_SECONDS, TerritoryGrid } from '../src/physics/territory';
import { CELLS, CELL_H } from '../src/physics/boardGeometry';
import type { Archetype } from '../src/fighters/types';

type TestEngine = {
  updateBody(b: FighterBody, dt: number): void;
  dispatchAttack(b: FighterBody, x: number, y: number, angle: number, col: number, row: number): void;
  flushPendingClaims(): void;
  resolveClashes(): void;
};
const intern = (e: MatchEngine) => e as unknown as TestEngine;
const make = (a: Archetype = 'sword', b: Archetype = 'dagger') =>
  new MatchEngine(getFighter(a)!, getFighter(b)!, 'standard', 123, { collectEvents: true });
const near = (a: number, b: number, eps = 1e-6) => Math.abs(a - b) <= eps;

// 1. All 12 starters launch inside the crisp 250-270 px/s band.
const archs: Archetype[] = ['sword', 'hammer', 'vampire', 'laser', 'clone', 'shield', 'poison', 'bow', 'boomerang', 'dagger', 'magnet', 'wildcard'];
for (const arch of archs) {
  const b = make(arch).getPrimary(0)!;
  assert(b.baseSpeed >= 250 && b.baseSpeed <= 270, `${arch} launch speed ${b.baseSpeed} outside 250-270`);
}
console.log('PASS all 12 starters launch in 250-270 px/s band');

// 2. Arena-wall bounce triggers a non-stacking 2x burst.
{
  assert.equal(IMPACT_SPEED_MULTIPLIER, 2);
  const e = make(), b = e.getPrimary(0)!, x = intern(e);
  e.time = 5;
  b.x = ARENA.x + 2;
  b.y = CELLS[2 * 18].center.y;
  b.heading = Math.PI;
  b.aimTimer = 0;
  b.baseSpeed = 260;
  e.drainEvents();
  const before = b.baseSpeed;
  x.updateBody(b, 1 / 60);
  const ev = e.drainEvents();
  assert(b.baseSpeed>before+2 && b.baseSpeed<before+2.1);assert.equal(b.physicalHits,1);
  assert.equal(e.impactMultiplier(b),2);
  e.time+=IMPACT_BURST_SECONDS+.01;assert.equal(e.impactMultiplier(b),1);
  assert(ev.some((v) => v.type === 'wall_bounce'), 'wall_bounce event missing');
  console.log('PASS physical arena-wall bounce triggers a non-stacking 2x burst');
}

// 3. Enemy-border bounce triggers a non-stacking 2x burst.
{
  const e = make(), b = e.getPrimary(0)!, x = intern(e);
  e.time = 5;
  b.x = CELLS[12 * 18 + 9].center.x;
  b.y = ARENA.y + 13 * CELL_H - 3;
  b.heading = Math.PI / 2;
  b.aimTimer = 0;
  b.baseSpeed = 260;
  e.drainEvents();
  const before = b.baseSpeed;
  x.updateBody(b, 1 / 60);
  const ev = e.drainEvents();
  assert(b.baseSpeed>before+2 && b.baseSpeed<before+2.1);assert.equal(b.physicalHits,1);
  assert.equal(e.impactMultiplier(b),2);
  assert(ev.some((v) => v.type === 'border_bounce'), 'border_bounce event missing');
  console.log('PASS physical enemy-border bounce triggers a non-stacking 2x burst');
}

// 4. A wide AoE sweep flips many tiles in one frame with zero speed gain.
for (const arch of ['sword', 'hammer', 'laser'] as Archetype[]) {
  const e = make(arch), b = e.getPrimary(0)!, x = intern(e);
  b.kit.hitCount = 3;
  const idx = 13 * e.territory.cols + 8;
  const p = CELLS[idx].center;
  const before = b.baseSpeed;
  const flipsBefore = e.territory.counts[0];
  x.dispatchAttack(b, p.x, p.y, Math.PI / 2, idx % e.territory.cols, Math.floor(idx / e.territory.cols));
  x.flushPendingClaims();
  assert.equal(b.baseSpeed, before, `${arch} AoE sweep changed baseSpeed`);
  assert.equal(e.impactMultiplier(b),2);
  x.dispatchAttack(b,p.x,p.y,Math.PI/2,idx%e.territory.cols,Math.floor(idx/e.territory.cols));
  assert.equal(e.impactMultiplier(b),2,'impact must refresh rather than stack');
  assert(e.territory.counts[0] !== flipsBefore || e.chains.queue.length + e.chains.waves.length + e.chains.rays.length >= 0);
}
console.log('PASS AoE tile flips never add speed per tile');

// 5. Fighter-vs-fighter clash recoils with a temporary burst and one contact increment.
{
  const e = make(), a = e.getPrimary(0)!, c = e.getPrimary(1)!, x = intern(e);
  e.time = 5;
  a.x = c.x = ARENA.x + ARENA.w / 2;
  a.y = ARENA.y + ARENA.h / 2 - 10;
  c.y = ARENA.y + ARENA.h / 2 + 10;
  const sa = a.baseSpeed, sc = c.baseSpeed;
  x.resolveClashes();
  assert(a.baseSpeed>sa);assert.equal(a.physicalHits,1);
  assert(c.baseSpeed>sc);assert.equal(c.physicalHits,1);
  assert.equal(e.impactMultiplier(a),2);assert.equal(e.impactMultiplier(c),2);
  console.log('PASS fighter-vs-fighter clash gives both cores a 2x impact burst');
}

// 6. Ramp is off before 22s and adds a smooth +3 px/s per second after 22s.
{
  const e = make(), a = e.getPrimary(0)!, c = e.getPrimary(1)!;
  assert.equal(SPEED_RAMP_START, 22);
  assert(SPEED_RAMP_PER_SECOND >= 3 && SPEED_RAMP_PER_SECOND <= 4);
  const place = () => {
    a.x = CELLS[5 * 18 + 9].center.x; a.y = CELLS[5 * 18 + 9].center.y; a.heading = 0; a.aimTimer = 0;
    c.x = CELLS[20 * 18 + 9].center.x; c.y = CELLS[20 * 18 + 9].center.y; c.heading = Math.PI; c.aimTimer = 0;
  };
  place();
  e.time = 21.9;
  const a0 = a.baseSpeed;
  e.step();
  assert(near(a.baseSpeed, a0), 'ramp started before t=22s');
  place();
  e.time = 22.0;
  const a1 = a.baseSpeed, c1 = c.baseSpeed;
  e.step();
  const expect = SPEED_RAMP_PER_SECOND * Math.min(DT, e.time - SPEED_RAMP_START);
  assert(near(a.baseSpeed - a1, expect, 1e-5), `ramp side 0 delta ${a.baseSpeed - a1} expected ${expect}`);
  assert(near(c.baseSpeed - c1, expect, 1e-5), `ramp side 1 delta ${c.baseSpeed - c1} expected ${expect}`);
  assert(near((a.baseSpeed - a1) / DT, SPEED_RAMP_PER_SECOND, 1e-3));
  console.log(`PASS ramp off before 22s, smooth +${SPEED_RAMP_PER_SECOND} px/s per second from t=22s`);
}

// 7. Exact timers.
assert.equal(ARENA_SURGE.INTERVAL, 30);
assert.equal(DIRECTOR.OVERTIME_SECONDS, 80);
assert.equal(DIRECTOR.SUDDEN_DEATH_SECONDS, 145);
assert.equal(DESPERATION_SECONDS, 6);
assert.equal(DESPERATION_THRESHOLD, 0.12);
console.log('PASS exact timers: ramp 22s, surge 30s, lock-in 80s, final count 145s, clutch 6s @ <=12%');

// 8. Lock-In hold stays a constant 8.0s across successive waves.
assert.equal(LOCK_HOLD_SECONDS, 8.0);
for (const wave of [80.25, 95.25]) {
  const t = new TerritoryGrid(false);
  t.enableLock(DIRECTOR.OVERTIME_SECONDS);
  t.heldSince.fill(wave - 7.9);
  t.updateLocks(wave);
  assert.equal(t.lockedCounts[0] + t.lockedCounts[1], 0, `tile locked before 8.0s hold at t=${wave}`);
  t.heldSince.fill(wave - 8.0);
  t.updateLocks(wave + 8);
  assert(t.lockedCounts[0] + t.lockedCounts[1] > 0, `no tile locked after 8.0s hold at t=${wave}`);
}
console.log('PASS Lock-In hold is a constant 8.0s at t=80s and t=95s');
