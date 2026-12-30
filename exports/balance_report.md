# ARENA CHAOS — Balance Report

- Seed: `12345`
- Matches per pairing: **100** (round robin: 6600 standard matches)
- Simulated time: **261968s** in 50.70s wall clock (**5167x realtime**)
- Match duration: avg **39.7s**, min 15.2s, max 86.7s
- Overtime (30s drop) rate: **88.7%** · Sudden Death rate: **8.9%**
- Stalemates / timeouts: **0** (0 timeouts)

## V2 Pacing & Natural Comeback Audit (unrigged)

- Average fight duration: **39.7s** (target 35–60s) · range 15.2s – 86.7s
- 1-HP LAST STAND triggered: **57.2%** of matches (3776/6600)
- **1-HP Clutch/Comeback rate** (LAST STAND at 1 HP → went on to win): **13.5%** of matches (target ~10–25%) · 23.6% of Last Stands convert
- Winner dipped ≤15% HP at any point and still won: **60.4%** of matches (supplementary)
- Sub-15% HP comeback (dropped ≤15%, recovered to ≥40% HP or won): **60.5%** of matches · recovered to ≥40% HP: **3.3%**

## Standard Ranked Duel — Win Rates (target 35%–65%)

| # | Fighter | Wins | Losses | Win Rate | Avg Duration | 30s Drop Rate | Low-HP Wins | Status |
|---|---------|------|--------|----------|--------------|---------------|-------------|--------|
| 1 | SHIELD | 650 | 450 | **59.1%** | 43.4s | 93.9% | 240/690 | PASS |
| 2 | WILDCARD | 637 | 463 | **57.9%** | 42.0s | 95.7% | 392/855 | PASS |
| 3 | LASER | 630 | 470 | **57.3%** | 43.9s | 96.5% | 492/962 | PASS |
| 4 | BOW | 581 | 519 | **52.8%** | 38.4s | 92.7% | 436/954 | PASS |
| 5 | BOOMERANG | 571 | 529 | **51.9%** | 34.5s | 76.8% | 297/826 | PASS |
| 6 | MAGNET | 558 | 542 | **50.7%** | 36.7s | 87.7% | 361/903 | PASS |
| 7 | CLONE | 534 | 566 | **48.5%** | 35.5s | 67.9% | 269/835 | PASS |
| 8 | DAGGER | 525 | 575 | **47.7%** | 37.8s | 89.3% | 362/937 | PASS |
| 9 | HAMMER | 498 | 602 | **45.3%** | 39.0s | 95.0% | 300/902 | PASS |
| 10 | POISON | 496 | 604 | **45.1%** | 34.8s | 81.5% | 342/946 | PASS |
| 11 | VAMPIRE | 496 | 604 | **45.1%** | 52.2s | 99.7% | 234/838 | PASS |
| 12 | SWORD | 424 | 676 | **38.5%** | 38.1s | 87.5% | 263/939 | PASS |

## Chaos Rules Audit

| Chaos Rule | Matches | Avg Duration | Max Duration | 30s Drop Rate | Sudden Death Rate | Stalemates |
|------------|---------|--------------|--------------|---------------|-------------------|------------|
| STANDARD RANKED DUEL | 96 | 39.3s | 66.9s | 87.5% | 8.3% | 0 |
| SPEED DOUBLES ON HIT | 96 | 36.6s | 56.5s | 83.3% | 1.0% | 0 |
| SHRINKING LAVA ARENA | 96 | 38.0s | 62.1s | 84.4% | 7.3% | 0 |
| 1 BOSS VS 12 MINIS | 96 | 13.0s | 40.8s | 5.2% | 0.0% | 0 |
| WEAPON SWAP EVERY 10s | 96 | 46.7s | 76.5s | 86.5% | 24.0% | 0 |
| RICOCHET MADNESS | 96 | 43.0s | 69.6s | 96.9% | 12.5% | 0 |

## Anti-Catch Law Audit

- Matches audited frame-by-frame: **36** across all 6 chaos rules (91352 frames)
- Speed range observed: **260.00 – 980.00 px/s** (allowed 260–980)
- Max body overlap after pushApart: **0.00 px**
- Max distance outside shrinking walls after constraints: **0.00 px**
- Violations: **none**

## Determinism (same seed twice → identical summary)

- Result: **PASS**
  - sword vs laser [standard] seed 3282144377: winner=laser t=37.25s deterministic
  - clone vs poison [shrinking_lava] seed 3544624825: winner=clone t=31.93s deterministic
  - hammer vs wildcard [boss_vs_minis] seed 852558438: winner=hammer t=9.97s deterministic
  - poison vs dagger [weapon_swap] seed 2886254757: winner=poison t=36.50s deterministic
  - bow vs bow [ricochet_madness] seed 1482145491: winner=bow t=53.43s deterministic
  - dagger vs shield [speed_doubles] seed 2353978800: winner=dagger t=39.93s deterministic

## Verdict

**PASS** — every fighter is inside 35%–65%, average fight lands in 35–60s, zero stalemates, zero law violations, deterministic replays.
