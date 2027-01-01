/**
 * Gate 2 — headless 60 FPS stress proof.
 *
 * Pairs: Hammer vs Boomerang, Vampire vs Clone, Sword vs Dagger, Laser vs Wildcard.
 * Asserts, per seed: live pooled projectiles <= MAX_LIVE_PROJECTILES (and <= PER_FIGHTER_PROJECTILES),
 * avg step < 10ms, p95 < 16ms, finish inside 20s..114.5s (Final Count ends at 114.4s), zero leaks / NaN.
 * Run: npx tsx scripts/verify_60fps_stress.ts
 */
import { getFighter } from '../src/fighters/registry';
import { MAX_LIVE_PROJECTILES, MatchEngine, PER_FIGHTER_PROJECTILES } from '../src/physics/engine';
import type { ChaosRuleId } from '../src/fighters/types';
import { ARENA } from '../src/config/layout';

const PAIRS: [string, string][] = [
  ['hammer', 'boomerang'],
  ['vampire', 'clone'],
  ['sword', 'dagger'],
  ['laser', 'wildcard'],
];
const SEEDS = [11, 29, 47];
const chaos: ChaosRuleId = 'standard';
const MAX_SECONDS = 120;
let failures = 0;
const fail = (msg: string) => { failures++; console.log('FAIL ' + msg); };

const finite = (...v: number[]) => v.every(Number.isFinite);

for (const [a, b] of PAIRS) {
  const da = getFighter(a), db = getFighter(b);
  if (!da || !db) { fail('missing fighter def ' + a + '/' + b); continue; }
  for (const seed of SEEDS) {
    const e = new MatchEngine(da, db, chaos, seed, { collectEvents: false });
    const maxFrames = MAX_SECONDS * 60;
    const frameMs: number[] = [];
    let maxLive = 0, maxPerFighter = 0, maxFx = 0, maxBodies = 0, maxSummons = 0;
    let nan = false, leak = false, borderLeaks = 0;
    const t0 = performance.now();
    while (!e.finished && e.frame < maxFrames) {
      const s = performance.now();
      e.step();
      frameMs.push(performance.now() - s);

      const live0 = e.liveProjectiles(0), live1 = e.liveProjectiles(1);
      const live = live0 + live1;
      if (live > maxLive) maxLive = live;
      if (Math.max(live0, live1) > maxPerFighter) maxPerFighter = Math.max(live0, live1);
      if (live > MAX_LIVE_PROJECTILES || live0 > PER_FIGHTER_PROJECTILES || live1 > PER_FIGHTER_PROJECTILES) leak = true;
      if (e.fx.length > maxFx) maxFx = e.fx.length;
      if (e.bodies.length > maxBodies) maxBodies = e.bodies.length;
      if (e.summons.length > maxSummons) maxSummons = e.summons.length;
      if (e.fx.length > 4000 || e.summons.length > 600 || e.bodies.length > 200 || e.projectiles.length > 600) leak = true;

      for (const body of e.bodies) {
        if (!finite(body.x, body.y, body.vx, body.vy, body.hp, body.heading)) { nan = true; break; }
        if (body.alive) {
          const inside = body.x >= ARENA.x && body.x <= ARENA.x + ARENA.w && body.y >= ARENA.y && body.y <= ARENA.y + ARENA.h;
          if (!inside || e.territory.ownerAtPoint(body.x, body.y) !== body.side) borderLeaks++;
        }
      }
      if (nan) break;
    }
    const wall = performance.now() - t0;
    const sum = e.summary();
    const finishT = e.finished ? sum.koTime ?? e.time : e.time;
    const sorted = frameMs.slice().sort((x, y) => x - y);
    const avg = frameMs.reduce((x, y) => x + y, 0) / Math.max(1, frameMs.length);
    const p95 = sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))] ?? 0;
    const okFinish = e.finished && finishT >= 20 && finishT <= 114.5;
    const okPerf = avg < 10 && p95 < 16;
    const ok = okFinish && okPerf && !nan && !leak && borderLeaks === 0;
    if (!ok) {
      if (!okFinish) fail(`${a} vs ${b} seed ${seed}: finish ${e.finished ? finishT.toFixed(2) + 's' : 'UNFINISHED'}`);
      if (!okPerf) fail(`${a} vs ${b} seed ${seed}: avg ${avg.toFixed(3)}ms p95 ${p95.toFixed(3)}ms`);
      if (nan) fail(`${a} vs ${b} seed ${seed}: NaN physics`);
      if (borderLeaks) fail(`${a} vs ${b} seed ${seed}: ${borderLeaks} border leak frame(s)`);
      if (leak) fail(`${a} vs ${b} seed ${seed}: pool leak live=${maxLive} fx=${maxFx} summons=${maxSummons} bodies=${maxBodies}`);
    }
    console.log(`${ok ? 'PASS' : ' '} ${a} vs ${b} seed ${seed}: finish ${finishT.toFixed(2)}s, avg ${avg.toFixed(3)}ms, p95 ${p95.toFixed(3)}ms, maxLive ${maxLive}, maxPerFighter ${maxPerFighter}, maxFx ${maxFx}, maxSummons ${maxSummons}, maxBodies ${maxBodies}, borderLeaks ${borderLeaks}, frames ${e.frame}, wall ${wall.toFixed(0)}ms`);
  }
}

console.log(failures === 0 ? 'ALL STRESS CHECKS PASS' : `${failures} STRESS CHECK(S) FAILED`);
process.exit(failures === 0 ? 0 : 1);
