# ARENA CHAOS — V3 Territory War Balance Report

- Seed: `12345`
- Matches per pairing: **2** (round robin: 132 standard matches)
- Simulated time: **6949s** in 10.14s wall clock (**685x realtime**)
- Match duration: avg **52.6s**, min 10.7s, max 180.0s
- 64x+ power escalation rate: **0.0%**
- Stalemates / timeouts: **18** (18 timeouts)

## V3 Pacing & Comeback Audit (unrigged)

- Average fight duration: **52.6s** (target 25–55s) · range 10.7s – 180.0s
- Winner dipped ≤22% territory and still won: **0.0%** of matches
- Sub-20% territory comeback rate: **0.0%** of matches

## Standard Ranked Duel — Win Rates (target 35%–65%)

| # | Fighter | Wins | Losses | Win Rate | Avg Duration | 64x+ Rate | Comebacks | Status |
|---|---------|------|--------|----------|--------------|-----------|-----------|--------|
| 1 | BOW | 12 | 1 | **92.3%** | 50.7s | 0.0% | — | FAIL |
| 2 | HAMMER | 20 | 2 | **90.9%** | 19.8s | 0.0% | — | FAIL |
| 3 | CLONE | 18 | 3 | **85.7%** | 25.1s | 0.0% | — | FAIL |
| 4 | BOOMERANG | 13 | 5 | **72.2%** | 22.8s | 0.0% | — | FAIL |
| 5 | POISON | 11 | 5 | **68.8%** | 27.4s | 0.0% | — | FAIL |
| 6 | LASER | 12 | 10 | **54.5%** | 31.6s | 0.0% | — | PASS |
| 7 | WILDCARD | 9 | 13 | **40.9%** | 42.2s | 0.0% | — | PASS |
| 8 | SWORD | 8 | 12 | **40.0%** | 26.0s | 0.0% | — | PASS |
| 9 | VAMPIRE | 4 | 12 | **25.0%** | 41.0s | 0.0% | — | FAIL |
| 10 | MAGNET | 4 | 13 | **23.5%** | 45.1s | 0.0% | — | FAIL |
| 11 | DAGGER | 3 | 18 | **14.3%** | 40.3s | 0.0% | — | FAIL |
| 12 | SHIELD | 0 | 20 | **0.0%** | 26.7s | 0.0% | — | FAIL |

## Chaos Rules Audit

| Chaos Rule | Matches | Avg Duration | Max Duration | 64x+ Rate | Sudden Death Rate | Stalemates |
|------------|---------|--------------|--------------|-----------|-------------------|------------|
| STANDARD RANKED DUEL | 8 | 43.1s | 180.0s | 0.0% | 0.0% | 1 |
| SPEED DOUBLES ON HIT | 8 | 50.6s | 172.5s | 0.0% | 0.0% | 0 |
| SHRINKING LAVA ARENA | 8 | 49.5s | 180.0s | 0.0% | 0.0% | 1 |
| 1 BOSS VS 12 MINIS | 8 | 50.6s | 172.5s | 0.0% | 0.0% | 0 |
| WEAPON SWAP EVERY 10s | 8 | 42.3s | 180.0s | 0.0% | 0.0% | 1 |
| RICOCHET MADNESS | 8 | 49.4s | 180.0s | 0.0% | 0.0% | 1 |

## Anti-Catch Law Audit

- Matches audited frame-by-frame: **12** across all 6 chaos rules (46227 frames)
- Speed range observed: **375.00 – 800.00 px/s** (allowed 240–980)
- Max body overlap after pushApart: **83.43 px**
- Max distance outside shrinking walls after constraints: **0.00 px**
- Violations: **25**
  - standard seed 4020890920 f53: overlap 3.11 px
  - standard seed 4020890920 f54: overlap 8.73 px
  - standard seed 4020890920 f55: overlap 13.41 px
  - standard seed 4020890920 f56: overlap 17.16 px
  - standard seed 4020890920 f57: overlap 20.76 px
  - standard seed 4020890920 f58: overlap 24.28 px
  - standard seed 4020890920 f59: overlap 27.68 px
  - standard seed 4020890920 f60: overlap 30.96 px
  - standard seed 4020890920 f61: overlap 34.09 px
  - standard seed 4020890920 f62: overlap 37.03 px
  - standard seed 4020890920 f63: overlap 39.74 px
  - standard seed 4020890920 f64: overlap 42.20 px
  - standard seed 4020890920 f65: overlap 44.34 px
  - standard seed 4020890920 f66: overlap 51.85 px
  - standard seed 4020890920 f67: overlap 64.87 px
  - standard seed 4020890920 f68: overlap 75.85 px
  - standard seed 4020890920 f69: overlap 72.31 px
  - standard seed 4020890920 f70: overlap 60.10 px
  - standard seed 4020890920 f71: overlap 48.14 px
  - standard seed 4020890920 f72: overlap 36.94 px
  - standard seed 4020890920 f73: overlap 25.83 px
  - standard seed 4020890920 f74: overlap 14.90 px
  - standard seed 4020890920 f75: overlap 4.20 px
  - standard seed 4020890920 f112: overlap 3.33 px
  - standard seed 4020890920 f113: overlap 15.19 px

## Determinism (same seed twice → identical summary)

- Result: **PASS**
  - sword vs laser [standard] seed 3282144377: winner=laser t=18.25s deterministic
  - clone vs poison [shrinking_lava] seed 3544624825: winner=clone t=35.18s deterministic
  - hammer vs wildcard [boss_vs_minis] seed 852558438: winner=hammer t=21.73s deterministic
  - poison vs dagger [weapon_swap] seed 2886254757: winner=poison t=24.87s deterministic
  - bow vs bow [ricochet_madness] seed 1482145491: winner=bow t=180.00s deterministic
  - dagger vs shield [speed_doubles] seed 2353978800: winner=dagger t=34.62s deterministic

## Verdict

Win rates, durations and unfinished counts above are **advisory telemetry only** and do not fail CI.

**PASS** — no runtime crashes, no NaN physics values, no out-of-bounds leaks.
