/**
 * Headless 50x balance simulator (File 02 section 5).
 *
 *  - Runs 100 headless matches per pairing (66 pairings, 6600 fights) at
 *    accelerated speed in Node with no rendering.
 *  - Prints the win-rate table + average match duration and asserts that every
 *    fighter lands between 35% and 65% with zero stalemates.
 *  - Audits all 6 Chaos Rules, the 4 anti-catch laws and seed determinism.
 *  - Writes exports/balance_report.json and exports/balance_report.md.
 *
 * Usage: npm run balance -- [--matches=100] [--seed=12345] [--quick]
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CHAOS_RULES } from '../src/fighters/chaosRules';
import { registerCustomFighters, listStarterFighters } from '../src/fighters/registry';
import type { ChaosRuleId, CustomFightersFile, FighterDef } from '../src/fighters/types';
import { MAX_SPEED, MIN_SPEED, MatchEngine, simulateMatch } from '../src/physics/engine';
import { hashSeed } from '../src/physics/rng';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

interface Args {
  matches: number;
  seed: number;
  quick: boolean;
  chaosMatches: number;
  matrix: boolean;
}

function parseArgs(argv: string[]): Args {
  const args: Args = { matches: 100, seed: 12345, quick: false, chaosMatches: 12, matrix: false };
  for (const raw of argv) {
    if (raw === '--quick') args.quick = true;
    else if (raw === '--matrix') args.matrix = true;
    else if (raw.startsWith('--matches=')) args.matches = Math.max(2, Number(raw.split('=')[1]) || 100);
    else if (raw.startsWith('--seed=')) args.seed = (Number(raw.split('=')[1]) || 12345) >>> 0;
    else if (raw.startsWith('--chaos-matches=')) args.chaosMatches = Math.max(1, Number(raw.split('=')[1]) || 12);
  }
  if (args.quick && args.matches === 100) args.matches = 20;
  return args;
}

const CHAOS_IDS: ChaosRuleId[] = ['standard', 'speed_doubles', 'shrinking_lava', 'boss_vs_minis', 'weapon_swap', 'ricochet_madness'];

function loadFanFighters(): void {
  try {
    const raw = readFileSync(resolve(ROOT, 'data/custom_fighters.json'), 'utf8');
    const parsed = JSON.parse(raw) as CustomFightersFile;
    if (Array.isArray(parsed.fighters)) registerCustomFighters(parsed.fighters);
  } catch (err) {
    console.warn('Could not read data/custom_fighters.json; using built-in wildcard.', err);
  }
}

interface FighterAgg {
  wins: number;
  losses: number;
  matches: number;
  totalDuration: number;
  overtimes: number;
  suddenDeaths: number;
  timeouts: number;
  lowHpMatches: number;
  lowHpWins: number;
  bounces?: never;
}

function newAgg(): FighterAgg {
  return { wins: 0, losses: 0, matches: 0, totalDuration: 0, overtimes: 0, suddenDeaths: 0, timeouts: 0, lowHpMatches: 0, lowHpWins: 0 };
}

function fmt(n: number, digits = 1): string {
  return Number.isFinite(n) ? n.toFixed(digits) : '—';
}

/* ------------------------------------------------------------------ */
/* Standard ranked round robin                                         */
/* ------------------------------------------------------------------ */

function runRoundRobin(fighters: FighterDef[], args: Args) {
  const agg = new Map<string, FighterAgg>();
  const matrix = new Map<string, { wins: number; matches: number }>();
  for (const f of fighters) agg.set(f.id, newAgg());

  let totalMatches = 0;
  let unfinished = 0;
  let timeouts = 0;
  let totalOvertime = 0;
  let totalSudden = 0;
  let totalDuration = 0;
  let maxDuration = 0;
  let minDuration = Number.POSITIVE_INFINITY;
  let lastStandMatches = 0;
  let lastStandWins = 0;
  let clutchWinnerMatches = 0;
  let sub15ComebackMatches = 0;
  let recovered15 = 0;
  const started = performance.now();
  const simSecondsTarget = { value: 0 };

  for (let i = 0; i < fighters.length; i++) {
    for (let j = i + 1; j < fighters.length; j++) {
      for (let k = 0; k < args.matches; k++) {
        const swap = k % 2 === 1;
        const defA = swap ? fighters[j] : fighters[i];
        const defB = swap ? fighters[i] : fighters[j];
        const seed = hashSeed(args.seed, i + 1, j + 1, k + 1);
        const { summary } = simulateMatch(defA, defB, 'standard', seed);
        totalMatches++;
        simSecondsTarget.value += summary.duration;
        totalDuration += summary.duration;
        maxDuration = Math.max(maxDuration, summary.duration);
        minDuration = Math.min(minDuration, summary.duration);
        if (summary.overtimeTriggered) totalOvertime++;
        if (summary.suddenDeath) totalSudden++;
        // V2 natural comeback statistics (unrigged).
        if (summary.lastStandSide !== null) {
          lastStandMatches++;
          if (summary.winnerSide === summary.lastStandSide) lastStandWins++;
        }
        if (summary.clutchWinner) clutchWinnerMatches++;
        if (summary.sub15ComebackSides[0] || summary.sub15ComebackSides[1]) sub15ComebackMatches++;
        if (summary.lowHpRecovered[0] || summary.lowHpRecovered[1]) recovered15++;
        const aggA = agg.get(defA.id)!;
        const aggB = agg.get(defB.id)!;
        if (summary.lowHpSeen[0]) {
          aggA.lowHpMatches++;
          if (summary.winnerSide === 0) aggA.lowHpWins++;
        }
        if (summary.lowHpSeen[1]) {
          aggB.lowHpMatches++;
          if (summary.winnerSide === 1) aggB.lowHpWins++;
        }
        if (summary.timedOut || !summary.finished || summary.winnerSide === null) {
          unfinished++;
          if (summary.timedOut) timeouts++;
          continue;
        }
        const winner = summary.winnerSide === 0 ? defA : defB;
        const loser = summary.winnerSide === 0 ? defB : defA;
        const w = agg.get(winner.id)!;
        const l = agg.get(loser.id)!;
        w.wins++;
        w.matches++;
        w.totalDuration += summary.duration;
        if (summary.overtimeTriggered) w.overtimes++;
        if (summary.suddenDeath) w.suddenDeaths++;
        l.losses++;
        l.matches++;
        l.totalDuration += summary.duration;
        if (summary.overtimeTriggered) l.overtimes++;
        if (summary.suddenDeath) l.suddenDeaths++;
        w.timeouts += summary.timedOut ? 1 : 0;

        const key = `${defA.id}|${defB.id}`;
        const cell = matrix.get(key) ?? { wins: 0, matches: 0 };
        cell.wins++;
        cell.matches++;
        matrix.set(key, cell);
      }
    }
  }

  const elapsedSec = (performance.now() - started) / 1000;
  return {
    agg,
    matrix,
    totalMatches,
    unfinished,
    timeouts,
    totalOvertime,
    totalSudden,
    totalDuration,
    maxDuration,
    minDuration,
    lastStandMatches,
    lastStandWins,
    clutchWinnerMatches,
    sub15ComebackMatches,
    recovered15,
    elapsedSec,
    simSeconds: simSecondsTarget.value,
  };
}

/* ------------------------------------------------------------------ */
/* Invariant audit: 4 anti-catch laws + no overlap + bounds            */
/* ------------------------------------------------------------------ */

interface AuditResult {
  matches: number;
  frames: number;
  violations: string[];
  minSpeed: number;
  maxSpeed: number;
  maxPenetration: number;
  maxOutOfBounds: number;
}

function auditLaws(fighters: FighterDef[], seedBase: number, matchesPerRule: number): AuditResult {
  const result: AuditResult = {
    matches: 0,
    frames: 0,
    violations: [],
    minSpeed: Number.POSITIVE_INFINITY,
    maxSpeed: 0,
    maxPenetration: 0,
    maxOutOfBounds: 0,
  };
  const pushViolation = (msg: string) => {
    if (result.violations.length < 25) result.violations.push(msg);
  };

  for (const chaos of CHAOS_IDS) {
    for (let m = 0; m < matchesPerRule; m++) {
      const a = fighters[(m + chaos.length) % fighters.length];
      const b = fighters[(m * 3 + 5) % fighters.length === fighters.indexOf(a) ? (m * 3 + 6) % fighters.length : (m * 3 + 5) % fighters.length];
      const engine = new MatchEngine(a, b, chaos, hashSeed(seedBase, 77, CHAOS_IDS.indexOf(chaos), m), { collectEvents: false });
      result.matches++;
      let steps = 0;
      while (!engine.finished && steps < 18000) {
        engine.step();
        steps++;
        result.frames++;
        if (engine.hitstopFrames > 0 && !engine.finished) {
          // Still verify no overlap on frozen frames (positions unchanged).
        }
        const bounds = engine.bounds;
        let worstPen = 0;
        const alive = engine.bodies.filter((bd) => bd.alive);
        for (let i = 0; i < alive.length; i++) {
          const bd = alive[i];
          const sp = Math.hypot(bd.vx, bd.vy);
          if (sp < MIN_SPEED - 1e-6 || sp > MAX_SPEED + 1e-6) {
            pushViolation(`${chaos} seed ${engine.seed} f${engine.frame}: speed ${sp.toFixed(2)} outside [${MIN_SPEED}, ${MAX_SPEED}] uid ${bd.uid}`);
          }
          if (sp < result.minSpeed) result.minSpeed = sp;
          if (sp > result.maxSpeed) result.maxSpeed = sp;
          const out =
            Math.max(0, bounds.left - (bd.x - bd.radius), bd.x + bd.radius - bounds.right, bounds.top - (bd.y - bd.radius), bd.y + bd.radius - bounds.bottom);
          if (out > 0.6) {
            result.maxOutOfBounds = Math.max(result.maxOutOfBounds, out);
            pushViolation(`${chaos} seed ${engine.seed} f${engine.frame}: body out of bounds by ${out.toFixed(2)} px uid ${bd.uid}`);
          }
          for (let j = i + 1; j < alive.length; j++) {
            const c = alive[j];
            const d = Math.hypot(c.x - bd.x, c.y - bd.y);
            const pen = bd.radius + c.radius - d;
            if (pen > worstPen) worstPen = pen;
            if (pen > 3.0) {
              pushViolation(`${chaos} seed ${engine.seed} f${engine.frame}: overlap ${pen.toFixed(2)} px`);
            }
            if (d < 1e-6) pushViolation(`${chaos} seed ${engine.seed} f${engine.frame}: coincident bodies`);
          }
        }
        if (worstPen > result.maxPenetration) result.maxPenetration = worstPen;
        if (engine.timedOut) pushViolation(`${chaos} seed ${engine.seed}: timed out at ${engine.time.toFixed(1)}s`);
      }
      if (!engine.finished) pushViolation(`${chaos} seed ${engine.seed}: did not finish in ${steps} steps`);
    }
  }
  return result;
}

/* ------------------------------------------------------------------ */
/* Chaos rule audit                                                    */
/* ------------------------------------------------------------------ */

interface ChaosAudit {
  id: ChaosRuleId;
  name: string;
  matches: number;
  avgDuration: number;
  maxDuration: number;
  overtimeRate: number;
  suddenDeathRate: number;
  stalemates: number;
  winSplit: [number, number];
}

function auditChaos(fighters: FighterDef[], args: Args): ChaosAudit[] {
  const out: ChaosAudit[] = [];
  for (const rule of CHAOS_RULES) {
    let matches = 0;
    let total = 0;
    let maxDur = 0;
    let overtime = 0;
    let sudden = 0;
    let stalemates = 0;
    let wins0 = 0;
    let wins1 = 0;
    const pairCount = Math.min(fighters.length, 8);
    for (let p = 0; p < pairCount; p++) {
      const a = fighters[p];
      const b = fighters[(p + 5) % fighters.length === p ? p + 1 : (p + 5) % fighters.length];
      for (let k = 0; k < args.chaosMatches; k++) {
        const swap = k % 2 === 1;
        const defA = swap ? b : a;
        const defB = swap ? a : b;
        const seed = hashSeed(args.seed, 900, rule.id.length, p, k);
        const { summary } = simulateMatch(defA, defB, rule.id, seed);
        matches++;
        total += summary.duration;
        maxDur = Math.max(maxDur, summary.duration);
        if (summary.overtimeTriggered) overtime++;
        if (summary.suddenDeath) sudden++;
        if (!summary.finished || summary.timedOut || summary.winnerSide === null) stalemates++;
        else if (summary.winnerSide === 0) wins0++;
        else wins1++;
      }
    }
    out.push({
      id: rule.id,
      name: rule.name,
      matches,
      avgDuration: total / Math.max(1, matches),
      maxDuration: maxDur,
      overtimeRate: overtime / Math.max(1, matches),
      suddenDeathRate: sudden / Math.max(1, matches),
      stalemates,
      winSplit: [wins0, wins1],
    });
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* Determinism check                                                   */
/* ------------------------------------------------------------------ */

function checkDeterminism(fighters: FighterDef[], seedBase: number): { ok: boolean; details: string[] } {
  const details: string[] = [];
  let ok = true;
  const cases: Array<[string, ChaosRuleId]> = [
    [fighters[0].id, 'standard'],
    [fighters[4].id, 'shrinking_lava'],
    [fighters[2].id, 'boss_vs_minis'],
    [fighters[9].id, 'weapon_swap'],
    [fighters[3].id, 'ricochet_madness'],
    [fighters[1].id, 'speed_doubles'],
  ];
  for (let i = 0; i < cases.length; i++) {
    const [aid, chaos] = cases[i];
    const a = fighters.find((f) => f.id === aid)!;
    const b = fighters[(i * 2 + 7) % fighters.length];
    const seed = hashSeed(seedBase, 4242, i);
    const runA = simulateMatch(a, b, chaos, seed).summary;
    const runB = simulateMatch(a, b, chaos, seed).summary;
    const same = JSON.stringify(runA) === JSON.stringify(runB);
    if (!same) {
      ok = false;
      details.push(`Mismatch for ${a.id} vs ${b.id} (${chaos}) seed ${seed}`);
    } else {
      details.push(`${a.id} vs ${b.id} [${chaos}] seed ${seed}: winner=${runA.winnerId} t=${runA.duration.toFixed(2)}s deterministic`);
    }
  }
  return { ok, details };
}

/* ------------------------------------------------------------------ */
/* Report rendering                                                    */
/* ------------------------------------------------------------------ */

function pct(n: number): string {
  return `${(n * 100).toFixed(1)}%`;
}

function buildMarkdown(params: {
  args: Args;
  fighters: FighterDef[];
  rr: ReturnType<typeof runRoundRobin>;
  laws: AuditResult;
  chaos: ChaosAudit[];
  determinism: { ok: boolean; details: string[] };
  failures: string[];
}): string {
  const { args, fighters, rr, laws, chaos, determinism, failures } = params;
  const lines: string[] = [];
  lines.push('# ARENA CHAOS — Balance Report');
  lines.push('');
  lines.push(`- Seed: \`${args.seed}\``);
  lines.push(`- Matches per pairing: **${args.matches}** (round robin: ${rr.totalMatches} standard matches)`);
  lines.push(`- Simulated time: **${fmt(rr.simSeconds, 0)}s** in ${fmt(rr.elapsedSec, 2)}s wall clock (**${fmt(rr.simSeconds / Math.max(0.001, rr.elapsedSec), 0)}x realtime**)`);
  lines.push(`- Match duration: avg **${fmt(rr.totalDuration / Math.max(1, rr.totalMatches), 1)}s**, min ${fmt(rr.minDuration, 1)}s, max ${fmt(rr.maxDuration, 1)}s`);
  lines.push(`- Overtime (30s drop) rate: **${pct(rr.totalOvertime / Math.max(1, rr.totalMatches))}** · Sudden Death rate: **${pct(rr.totalSudden / Math.max(1, rr.totalMatches))}**`);
  lines.push(`- Stalemates / timeouts: **${rr.unfinished}** (${rr.timeouts} timeouts)`);
  lines.push('');
  lines.push('## V2 Pacing & Natural Comeback Audit (unrigged)');
  lines.push('');
  const denom = Math.max(1, rr.totalMatches);
  lines.push(`- Average fight duration: **${fmt(rr.totalDuration / denom, 1)}s** (target 35–60s) · range ${fmt(rr.minDuration, 1)}s – ${fmt(rr.maxDuration, 1)}s`);
  lines.push(`- 1-HP LAST STAND triggered: **${pct(rr.lastStandMatches / denom)}** of matches (${rr.lastStandMatches}/${rr.totalMatches})`);
  lines.push(`- **1-HP Clutch/Comeback rate** (LAST STAND at 1 HP → went on to win): **${pct(rr.lastStandWins / denom)}** of matches (target ~10–25%) · ${pct(rr.lastStandWins / Math.max(1, rr.lastStandMatches))} of Last Stands convert`);
  lines.push(`- Winner dipped ≤15% HP at any point and still won: **${pct(rr.clutchWinnerMatches / denom)}** of matches (supplementary)`);
  lines.push(`- Sub-15% HP comeback (dropped ≤15%, recovered to ≥40% HP or won): **${pct(rr.sub15ComebackMatches / denom)}** of matches · recovered to ≥40% HP: **${pct(rr.recovered15 / denom)}**`);
  lines.push('');
  lines.push('## Standard Ranked Duel — Win Rates (target 35%–65%)');
  lines.push('');
  lines.push('| # | Fighter | Wins | Losses | Win Rate | Avg Duration | 30s Drop Rate | Low-HP Wins | Status |');
  lines.push('|---|---------|------|--------|----------|--------------|---------------|-------------|--------|');
  const rows = fighters
    .map((f) => ({ f, a: rr.agg.get(f.id)! }))
    .sort((x, y) => y.a.wins / Math.max(1, y.a.matches) - x.a.wins / Math.max(1, x.a.matches));
  rows.forEach((row, idx) => {
    const wr = row.a.wins / Math.max(1, row.a.wins + row.a.losses);
    const status = wr >= 0.35 && wr <= 0.65 ? 'PASS' : 'FAIL';
    lines.push(
      `| ${idx + 1} | ${row.f.name} | ${row.a.wins} | ${row.a.losses} | **${pct(wr)}** | ${fmt(row.a.totalDuration / Math.max(1, row.a.matches), 1)}s | ${pct(row.a.overtimes / Math.max(1, row.a.matches))} | ${row.a.lowHpMatches > 0 ? `${row.a.lowHpWins}/${row.a.lowHpMatches}` : '—'} | ${status} |`,
    );
  });
  lines.push('');
  lines.push('## Chaos Rules Audit');
  lines.push('');
  lines.push('| Chaos Rule | Matches | Avg Duration | Max Duration | 30s Drop Rate | Sudden Death Rate | Stalemates |');
  lines.push('|------------|---------|--------------|--------------|---------------|-------------------|------------|');
  for (const c of chaos) {
    lines.push(
      `| ${c.name} | ${c.matches} | ${fmt(c.avgDuration, 1)}s | ${fmt(c.maxDuration, 1)}s | ${pct(c.overtimeRate)} | ${pct(c.suddenDeathRate)} | ${c.stalemates} |`,
    );
  }
  lines.push('');
  lines.push('## Anti-Catch Law Audit');
  lines.push('');
  lines.push(`- Matches audited frame-by-frame: **${laws.matches}** across all 6 chaos rules (${laws.frames} frames)`);
  lines.push(`- Speed range observed: **${fmt(laws.minSpeed, 2)} – ${fmt(laws.maxSpeed, 2)} px/s** (allowed ${MIN_SPEED}–${MAX_SPEED})`);
  lines.push(`- Max body overlap after pushApart: **${fmt(laws.maxPenetration, 2)} px**`);
  lines.push(`- Max distance outside shrinking walls after constraints: **${fmt(laws.maxOutOfBounds, 2)} px**`);
  lines.push(`- Violations: **${laws.violations.length === 0 ? 'none' : laws.violations.length}**`);
  for (const v of laws.violations) lines.push(`  - ${v}`);
  lines.push('');
  lines.push('## Determinism (same seed twice → identical summary)');
  lines.push('');
  lines.push(`- Result: **${determinism.ok ? 'PASS' : 'FAIL'}**`);
  for (const d of determinism.details) lines.push(`  - ${d}`);
  lines.push('');
  lines.push('## Verdict');
  lines.push('');
  if (failures.length === 0) {
    lines.push('**PASS** — every fighter is inside 35%–65%, average fight lands in 35–60s, zero stalemates, zero law violations, deterministic replays.');
  } else {
    lines.push('**FAIL**');
    for (const f of failures) lines.push(`- ${f}`);
  }
  lines.push('');
  return lines.join('\n');
}

/* ------------------------------------------------------------------ */
/* Main                                                                */
/* ------------------------------------------------------------------ */

function main(): void {
  const args = parseArgs(process.argv.slice(2));
  loadFanFighters();
  const fighters = listStarterFighters();
  console.log('ARENA CHAOS balance sim');
  console.log(`Fighters: ${fighters.map((f) => f.name).join(', ')}`);
  console.log(`Mode: round robin · ${args.matches} matches per pairing · seed ${args.seed}${args.quick ? ' · QUICK' : ''}\n`);

  const rr = runRoundRobin(fighters, args);
  const failures: string[] = [];

  console.log('STANDARD RANKED DUEL — WIN RATES (target 35%–65%)');
  console.log('fighter      wins  losses  win%    avgT    drop%   status');
  const rows = fighters
    .map((f) => ({ f, a: rr.agg.get(f.id)! }))
    .sort((x, y) => y.a.wins / Math.max(1, y.a.matches) - x.a.wins / Math.max(1, x.a.matches));
  for (const { f, a } of rows) {
    const total = a.wins + a.losses;
    const wr = total > 0 ? a.wins / total : 0;
    const ok = wr >= 0.35 && wr <= 0.65;
    if (!ok) failures.push(`${f.name} win rate ${pct(wr)} is outside 35%–65%`);
    console.log(
      `${f.name.padEnd(12)} ${String(a.wins).padStart(4)}  ${String(a.losses).padStart(6)}  ${pct(wr).padStart(6)}  ${fmt(a.totalDuration / Math.max(1, a.matches), 1).padStart(5)}s  ${pct(a.overtimes / Math.max(1, a.matches)).padStart(6)}  ${ok ? 'PASS' : 'FAIL'}`,
    );
  }
  console.log('');

  if (args.matrix) {
    console.log('HEAD-TO-HEAD (row wins vs column)');
    console.log(`            ${fighters.map((f) => f.name.slice(0, 4).padStart(5)).join(' ')}`);
    for (const rf of fighters) {
      const cells = fighters.map((cf) => {
        if (rf.id === cf.id) return '    -';
        const forward = rr.matrix.get(`${rf.id}|${cf.id}`);
        const total = forward?.matches ?? 0;
        return total > 0 ? `${String(forward!.wins).padStart(2)}/${String(total).padStart(2)}` : '    -';
      });
      console.log(`${rf.name.slice(0, 11).padEnd(12)}${cells.join(' ')}`);
    }
    console.log('');
  }

  console.log(
    `Totals: ${rr.totalMatches} matches · avg ${fmt(rr.totalDuration / Math.max(1, rr.totalMatches), 1)}s · max ${fmt(rr.maxDuration, 1)}s · overtime ${pct(rr.totalOvertime / Math.max(1, rr.totalMatches))} · sudden death ${pct(rr.totalSudden / Math.max(1, rr.totalMatches))} · unfinished ${rr.unfinished} · ${fmt(rr.simSeconds / Math.max(0.001, rr.elapsedSec), 0)}x realtime`,
  );
  if (rr.unfinished > 0) failures.push(`${rr.unfinished} unfinished/timeout matches (stalemates) in standard round robin`);
  const rrAvg = rr.totalDuration / Math.max(1, rr.totalMatches);
  if (rrAvg < 35 || rrAvg > 60) failures.push(`Average fight duration ${fmt(rrAvg, 1)}s is outside the 35–60s target`);
  const lsRate = rr.lastStandMatches / Math.max(1, rr.totalMatches);
  const clutchRate = rr.lastStandWins / Math.max(1, rr.totalMatches);
  console.log(
    `V2 COMEBACKS: lastStandTriggered=${pct(lsRate)} · 1-HP clutch/comeback wins=${pct(clutchRate)} (target 10–25%) · lastStandConvert=${pct(rr.lastStandWins / Math.max(1, rr.lastStandMatches))} · winnerWas<=15%=${pct(rr.clutchWinnerMatches / Math.max(1, rr.totalMatches))} · recovered>=40%=${pct(rr.recovered15 / Math.max(1, rr.totalMatches))}`,
  );

  const chaos = auditChaos(fighters, args);
  console.log('\nCHAOS RULES AUDIT');
  for (const c of chaos) {
    if (c.stalemates > 0) failures.push(`${c.name}: ${c.stalemates} stalemates`);
    console.log(
      `${c.name.padEnd(28)} n=${String(c.matches).padStart(3)}  avg=${fmt(c.avgDuration, 1).padStart(5)}s  max=${fmt(c.maxDuration, 1).padStart(5)}s  drop=${pct(c.overtimeRate).padStart(5)}  sudden=${pct(c.suddenDeathRate).padStart(5)}  stalemates=${c.stalemates}`,
    );
  }

  const laws = auditLaws(fighters, args.seed, Math.max(2, Math.min(6, args.matches)));
  console.log('\nANTI-CATCH LAW AUDIT');
  console.log(
    `matches=${laws.matches} frames=${laws.frames} speed=[${fmt(laws.minSpeed, 2)}, ${fmt(laws.maxSpeed, 2)}] maxOverlap=${fmt(laws.maxPenetration, 2)}px maxOutOfBounds=${fmt(laws.maxOutOfBounds, 2)}px violations=${laws.violations.length}`,
  );
  for (const v of laws.violations) console.log(`  ! ${v}`);
  if (laws.violations.length > 0) failures.push(`${laws.violations.length} anti-catch law violations`);

  const determinism = checkDeterminism(fighters, args.seed);
  console.log(`\nDETERMINISM: ${determinism.ok ? 'PASS' : 'FAIL'}`);
  for (const d of determinism.details) console.log(`  ${d}`);
  if (!determinism.ok) failures.push('Determinism check failed');

  // Reports
  const outDir = resolve(ROOT, 'exports');
  mkdirSync(outDir, { recursive: true });
  const md = buildMarkdown({ args, fighters, rr, laws, chaos, determinism, failures });
  writeFileSync(resolve(outDir, 'balance_report.md'), md);
  const jsonReport = {
    generatedAt: new Date().toISOString(),
    params: args,
    fighters: fighters.map((f) => {
      const a = rr.agg.get(f.id)!;
      const total = a.wins + a.losses;
      return {
        id: f.id,
        name: f.name,
        wins: a.wins,
        losses: a.losses,
        winRate: total > 0 ? a.wins / total : 0,
        avgDuration: a.totalDuration / Math.max(1, a.matches),
        overtimeRate: a.overtimes / Math.max(1, a.matches),
        suddenDeathRate: a.suddenDeaths / Math.max(1, a.matches),
        lowHpMatches: a.lowHpMatches,
        lowHpWins: a.lowHpWins,
      };
    }),
    roundRobin: {
      totalMatches: rr.totalMatches,
      unfinished: rr.unfinished,
      timeouts: rr.timeouts,
      avgDuration: rr.totalDuration / Math.max(1, rr.totalMatches),
      minDuration: rr.minDuration,
      maxDuration: rr.maxDuration,
      overtimeRate: rr.totalOvertime / Math.max(1, rr.totalMatches),
      suddenDeathRate: rr.totalSudden / Math.max(1, rr.totalMatches),
      lastStandRate: rr.lastStandMatches / Math.max(1, rr.totalMatches),
      lastStandWinRate: rr.lastStandWins / Math.max(1, rr.totalMatches),
      clutchWinnerRate: rr.clutchWinnerMatches / Math.max(1, rr.totalMatches),
      sub15ComebackRate: rr.sub15ComebackMatches / Math.max(1, rr.totalMatches),
      recovered15Rate: rr.recovered15 / Math.max(1, rr.totalMatches),
      elapsedSec: rr.elapsedSec,
      simulatedSeconds: rr.simSeconds,
      speedFactor: rr.simSeconds / Math.max(0.001, rr.elapsedSec),
    },
    chaos: chaos.map((c) => ({ ...c })),
    laws: { ...laws, minSpeed: laws.minSpeed, maxSpeed: laws.maxSpeed },
    determinism,
    failures,
    verdict: failures.length === 0 ? 'PASS' : 'FAIL',
  };
  writeFileSync(resolve(outDir, 'balance_report.json'), JSON.stringify(jsonReport, null, 2));

  console.log(`\nReports written: exports/balance_report.md, exports/balance_report.json`);
  if (failures.length > 0) {
    console.log('\nFAILURES:');
    for (const f of failures) console.log(`  - ${f}`);
    console.log('\nVERDICT: FAIL');
    process.exit(1);
  }
  console.log('\nVERDICT: PASS — all 12 fighters within 35%–65%, avg 35–60s, zero stalemates, deterministic.');
}

main();

