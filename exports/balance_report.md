# ARENA CHAOS — Balance Report

- Seed: `12345`
- Matches per pairing: **100** (round robin: 6600 standard matches)
- Simulated time: **142196s** in 25.73s wall clock (**5527x realtime**)
- Match duration: avg **21.5s**, min 7.9s, max 82.6s
- Overtime (30s drop) rate: **7.6%** · Sudden Death rate: **0.5%**
- Stalemates / timeouts: **0** (0 timeouts)

## Standard Ranked Duel — Win Rates (target 35%–65%)

| # | Fighter | Wins | Losses | Win Rate | Avg Duration | 30s Drop Rate | Status |
|---|---------|------|--------|----------|--------------|---------------|--------|
| 1 | POISON | 712 | 388 | **64.7%** | 18.4s | 0.5% | PASS |
| 2 | WILDCARD | 709 | 391 | **64.5%** | 18.5s | 1.4% | PASS |
| 3 | SWORD | 678 | 422 | **61.6%** | 18.2s | 1.5% | PASS |
| 4 | VAMPIRE | 620 | 480 | **56.4%** | 23.3s | 14.7% | PASS |
| 5 | HAMMER | 604 | 496 | **54.9%** | 19.0s | 3.1% | PASS |
| 6 | DAGGER | 497 | 603 | **45.2%** | 20.6s | 3.3% | PASS |
| 7 | MAGNET | 490 | 610 | **44.5%** | 18.1s | 1.1% | PASS |
| 8 | BOW | 470 | 630 | **42.7%** | 26.3s | 19.9% | PASS |
| 9 | BOOMERANG | 467 | 633 | **42.5%** | 22.7s | 9.2% | PASS |
| 10 | CLONE | 463 | 637 | **42.1%** | 20.9s | 6.5% | PASS |
| 11 | SHIELD | 453 | 647 | **41.2%** | 26.7s | 25.5% | PASS |
| 12 | LASER | 437 | 663 | **39.7%** | 25.7s | 4.4% | PASS |

## Chaos Rules Audit

| Chaos Rule | Matches | Avg Duration | Max Duration | 30s Drop Rate | Sudden Death Rate | Stalemates |
|------------|---------|--------------|--------------|---------------|-------------------|------------|
| STANDARD RANKED DUEL | 96 | 22.3s | 42.7s | 11.5% | 0.0% | 0 |
| SPEED DOUBLES ON HIT | 96 | 22.4s | 56.4s | 8.3% | 1.0% | 0 |
| SHRINKING LAVA ARENA | 96 | 22.3s | 70.3s | 8.3% | 1.0% | 0 |
| 1 BOSS VS 12 MINIS | 96 | 16.7s | 35.4s | 6.3% | 0.0% | 0 |
| WEAPON SWAP EVERY 10s | 96 | 25.1s | 45.5s | 28.1% | 0.0% | 0 |
| RICOCHET MADNESS | 96 | 24.8s | 49.4s | 15.6% | 0.0% | 0 |

## Anti-Catch Law Audit

- Matches audited frame-by-frame: **36** across all 6 chaos rules (51369 frames)
- Speed range observed: **260.00 – 980.00 px/s** (allowed 260–980)
- Max body overlap after pushApart: **0.00 px**
- Max distance outside shrinking walls after constraints: **0.00 px**
- Violations: **none**

## Determinism (same seed twice → identical summary)

- Result: **PASS**
  - sword vs laser [standard] seed 3282144377: winner=sword t=29.25s deterministic
  - clone vs poison [shrinking_lava] seed 3544624825: winner=poison t=16.30s deterministic
  - hammer vs wildcard [boss_vs_minis] seed 852558438: winner=hammer t=15.02s deterministic
  - poison vs dagger [weapon_swap] seed 2886254757: winner=dagger t=9.83s deterministic
  - bow vs bow [ricochet_madness] seed 1482145491: winner=bow t=36.42s deterministic
  - dagger vs shield [speed_doubles] seed 2353978800: winner=shield t=19.45s deterministic

## Verdict

**PASS** — every fighter is inside 35%–65%, zero stalemates, zero law violations, deterministic replays.
