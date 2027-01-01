// Phase 2 audit: fighters hunt enemy territory instead of wall-camping.
// Run: npx tsx scripts/verify_territory_hunt.mjs
import { MatchEngine } from '../src/physics/engine.ts';
import { getFighter } from '../src/fighters/registry.ts';
import { ARENA } from '../src/config/layout.ts';
import { cellAt } from '../src/physics/boardGeometry.ts';

const pairs = [
  ['sword', 'bow', 11],
  ['hammer', 'dagger', 23],
  ['vampire', 'hammer', 5],
  ['laser', 'magnet', 7],
  ['clone', 'bow', 42],
  ['sword', 'bow', 42],
];
let failed = false;
for (const [a, b, seed] of pairs) {
  const e = new MatchEngine(getFighter(a), getFighter(b), 'standard', seed, { collectEvents: false, maxFrames: 10800 });
  let frames = 0, leaks = 0, minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  while (!e.finished && frames < 10800) {
    e.step(); frames++;
    for (const p of e.bodies) {
      if (!p.alive) continue;
      minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x);
      minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y);
      if (p.x < ARENA.x - 1 || p.x > ARENA.x + ARENA.w + 1 || p.y < ARENA.y - 1 || p.y > ARENA.y + ARENA.h + 1) leaks++;
      if (!e.territory.passable(cellAt(p.x, p.y), p.side)) leaks++;
    }
  }
  const s = e.summary();
  const wall = (s.wallHits?.[0] ?? 0) + (s.wallHits?.[1] ?? 0);
  const border = (s.borderHits?.[0] ?? 0) + (s.borderHits?.[1] ?? 0);
  const ratio = border / Math.max(1, wall + border);
  console.log(`${a} vs ${b} seed ${seed}: ${e.finished ? 'finished' : 'timeout'} t=${s.duration.toFixed(1)}s wall=${wall} border=${border} borderShare=${(ratio * 100).toFixed(1)}% leaks=${leaks} bounds=[${minX.toFixed(0)}..${maxX.toFixed(0)}, ${minY.toFixed(0)}..${maxY.toFixed(0)}]`);
  if (leaks > 0) { failed = true; console.error('LEAK detected'); }
  if (border <= wall) { failed = true; console.error('border hits did not exceed wall hits'); }
}
if (failed) { console.error('FAIL'); process.exit(1); }
console.log('PASS: fighters actively hunt enemy territory, zero leaks');
