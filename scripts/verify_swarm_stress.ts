/**
 * File 07 headless stress proof.
 * Pairs: Clone vs Bow (150+ visible), Vampire vs Hammer, Laser vs Magnet,
 * Sword vs Bow, Hammer vs Dagger, and a 4-Fighter arena match.
 * Asserts visible pooled entities >=150 for Clone vs Bow, pool ceiling 512,
 * no NaN, zero border leaks, avg step < 10ms, p95 < 16ms, finish <= 148.5s.
 * Run: npx tsx scripts/verify_swarm_stress.ts
 */
import { getFighter } from '../src/fighters/registry';
import { MAX_LIVE_PROJECTILES, MatchEngine } from '../src/physics/engine';
import type { ChaosRuleId } from '../src/fighters/types';
import type { FighterDef } from '../src/fighters/types';
import { ARENA } from '../src/config/layout';

const chaos: ChaosRuleId = 'standard';
const MAX_SECONDS = 150;
let failures = 0;
const fail = (msg: string) => { failures++; console.log('FAIL ' + msg); };

interface Case { name: string; defs: [FighterDef, FighterDef, FighterDef?, FighterDef?]; minVisible: number; seed: number; }

const F = (id: string) => getFighter(id) as FighterDef;
const cases: Case[] = [
  { name: 'Clone vs Bow', defs: [F('clone'), F('bow')], minVisible: 150, seed: 11 },
  { name: 'Vampire vs Hammer', defs: [F('vampire'), F('hammer')], minVisible: 50, seed: 29 },
  { name: 'Laser vs Magnet', defs: [F('laser'), F('magnet')], minVisible: 20, seed: 11 },
  { name: 'Sword vs Bow', defs: [F('sword'), F('bow')], minVisible: 20, seed: 29 },
  { name: 'Hammer vs Dagger', defs: [F('hammer'), F('dagger')], minVisible: 20, seed: 47 },
  { name: '4-Fighter', defs: [F('clone'), F('bow'), F('laser'), F('vampire')], minVisible: 20, seed: 11 },
];

for (const c of cases) {
  const [a, b, third, fourth] = c.defs;
  if (!a || !b) { fail('missing fighter def ' + c.name); continue; }
  const e = new MatchEngine(a, b, chaos, c.seed, { collectEvents: false, third, fourth });
  const maxFrames = MAX_SECONDS * 60;
  const frameMs: number[] = [];
  let maxVisible = 0, maxFx = 0, maxBodies = 0, maxSummons = 0, maxRays = 0, maxClones = 0;
  let nan = false, leak = false, borderLeaks = 0;
  while (!e.finished && e.frame < maxFrames) {
    const s = performance.now();
    e.step();
    frameMs.push(performance.now() - s);

    let pool = 0;
    for (const sm of e.summons) if (sm.life > 0) pool++;
    for (const bd of e.bodies) if (bd.alive && bd.isMini) pool++;
    pool += e.chains.rays.length;
    const visible = pool + e.chains.waves.length + e.bodies.length;
    if (visible > maxVisible) maxVisible = visible;
    if (e.chains.rays.length > maxRays) maxRays = e.chains.rays.length;
    let clones = 0;
    for (const bd of e.bodies) if (bd.alive && bd.isMini) clones++;
    if (clones > maxClones) maxClones = clones;
    if (pool > MAX_LIVE_PROJECTILES) leak = true;
    if (visible > MAX_LIVE_PROJECTILES + e.bodies.length + 64) leak = true;
    if (e.fx.length > maxFx) maxFx = e.fx.length;
    if (e.bodies.length > maxBodies) maxBodies = e.bodies.length;
    if (e.summons.length > maxSummons) maxSummons = e.summons.length;
    if (e.fx.length > 4000 || e.summons.length > 600 || e.bodies.length > 600 || e.chains.rays.length > 1024) leak = true;

    for (const body of e.bodies) {
      if (!body.alive) continue;
      if (![body.x, body.y, body.vx, body.vy, body.hp, body.heading].every(Number.isFinite)) { nan = true; break; }
      const inside = body.x >= ARENA.x - 1 && body.x <= ARENA.x + ARENA.w + 1 && body.y >= ARENA.y - 1 && body.y <= ARENA.y + ARENA.h + 1;
      if (!inside || e.territory.ownerAtPoint(body.x, body.y) !== body.side) borderLeaks++;
    }
    if (nan) break;
  }
  const sorted = frameMs.slice().sort((x, y) => x - y);
  const avg = frameMs.reduce((x, y) => x + y, 0) / Math.max(1, frameMs.length);
  const p95 = sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))] ?? 0;
  const finishT = e.finished ? (e.summary().koTime ?? e.time) : e.time;
  const okFinish = e.finished && finishT >= 20 && finishT <= 148.5;
  const okPerf = avg < 10 && p95 < 16;
  const okVisible = maxVisible >= c.minVisible;
  const ok = okFinish && okPerf && !nan && !leak && borderLeaks === 0 && okVisible;
  if (!ok) {
    if (!okFinish) fail(`${c.name}: finish ${e.finished ? finishT.toFixed(2) + 's' : 'UNFINISHED'}`);
    if (!okPerf) fail(`${c.name}: avg ${avg.toFixed(3)}ms p95 ${p95.toFixed(3)}ms`);
    if (!okVisible) fail(`${c.name}: maxVisible ${maxVisible} < ${c.minVisible}`);
    if (nan) fail(`${c.name}: NaN physics`);
    if (borderLeaks) fail(`${c.name}: ${borderLeaks} border leak frame(s)`);
    if (leak) fail(`${c.name}: pool leak visible=${maxVisible} rays=${maxRays} summons=${maxSummons} bodies=${maxBodies}`);
  }
  console.log(`${ok ? 'PASS' : 'FAIL'} ${c.name} seed ${c.seed}: finish ${finishT.toFixed(2)}s, avg ${avg.toFixed(3)}ms, p95 ${p95.toFixed(3)}ms, maxVisible ${maxVisible}, maxRays ${maxRays}, maxClones ${maxClones}, maxSummons ${maxSummons}, maxBodies ${maxBodies}, maxFx ${maxFx}, borderLeaks ${borderLeaks}, frames ${e.frame}`);
}
console.log(failures === 0 ? 'ALL SWARM CHECKS PASS' : `${failures} SWARM CHECK(S) FAILED`);
process.exit(failures === 0 ? 0 : 1);
