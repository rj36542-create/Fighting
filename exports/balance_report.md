# ARENA CHAOS — V3 Territory War Balance Report

- Seed: `12345`
- Matches per pairing: **100** (round robin: 6600 standard matches)
- Simulated time: **248674s** in 112.58s wall clock (**2209x realtime**)
- Match duration: avg **37.7s**, min 25.6s, max 56.4s
- 64x+ power escalation rate: **100.0%**
- Stalemates / timeouts: **0** (0 timeouts)

## V3 Pacing & Comeback Audit (unrigged)

- Average fight duration: **37.7s** (target 25–55s) · range 25.6s – 56.4s
- Winner dipped ≤22% territory and still won: **5.0%** of matches
- Sub-20% territory comeback rate: **0.4%** of matches

## Standard Ranked Duel — Win Rates (target 35%–65%)

| # | Fighter | Wins | Losses | Win Rate | Avg Duration | 64x+ Rate | Comebacks | Status |
|---|---------|------|--------|----------|--------------|-----------|-----------|--------|
| 1 | CLONE | 646 | 454 | **58.7%** | 38.7s | 100.0% | 6/460 | PASS |
| 2 | VAMPIRE | 638 | 462 | **58.0%** | 36.7s | 100.0% | 7/469 | PASS |
| 3 | BOOMERANG | 618 | 482 | **56.2%** | 37.3s | 99.9% | 18/500 | PASS |
| 4 | POISON | 613 | 487 | **55.7%** | 37.6s | 100.0% | 6/493 | PASS |
| 5 | MAGNET | 609 | 491 | **55.4%** | 38.3s | 100.0% | 75/566 | PASS |
| 6 | HAMMER | 605 | 495 | **55.0%** | 37.5s | 100.0% | 4/499 | PASS |
| 7 | BOW | 562 | 538 | **51.1%** | 37.4s | 100.0% | 39/577 | PASS |
| 8 | DAGGER | 523 | 577 | **47.5%** | 38.4s | 100.0% | 5/582 | PASS |
| 9 | LASER | 488 | 612 | **44.4%** | 36.9s | 100.0% | 20/632 | PASS |
| 10 | WILDCARD | 470 | 630 | **42.7%** | 37.3s | 100.0% | 0/630 | PASS |
| 11 | SHIELD | 428 | 672 | **38.9%** | 38.7s | 99.9% | 1/673 | PASS |
| 12 | SWORD | 400 | 700 | **36.4%** | 37.4s | 100.0% | 0/700 | PASS |

## Chaos Rules Audit

| Chaos Rule | Matches | Avg Duration | Max Duration | 64x+ Rate | Sudden Death Rate | Stalemates |
|------------|---------|--------------|--------------|-----------|-------------------|------------|
| STANDARD RANKED DUEL | 96 | 37.4s | 53.1s | 100.0% | 0.0% | 0 |
| SPEED DOUBLES ON HIT | 96 | 37.7s | 56.0s | 100.0% | 0.0% | 0 |
| SHRINKING LAVA ARENA | 96 | 37.7s | 55.6s | 100.0% | 0.0% | 0 |
| 1 BOSS VS 12 MINIS | 96 | 35.7s | 46.3s | 96.9% | 0.0% | 0 |
| WEAPON SWAP EVERY 10s | 96 | 37.6s | 43.3s | 100.0% | 0.0% | 0 |
| RICOCHET MADNESS | 96 | 37.3s | 49.3s | 100.0% | 0.0% | 0 |

## Anti-Catch Law Audit

- Matches audited frame-by-frame: **36** across all 6 chaos rules (84127 frames)
- Speed range observed: **240.00 – 980.00 px/s** (allowed 240–980)
- Max body overlap after pushApart: **0.00 px**
- Max distance outside shrinking walls after constraints: **0.00 px**
- Violations: **none**

## Determinism (same seed twice → identical summary)

- Result: **PASS**
  - sword vs laser [standard] seed 3282144377: winner=laser t=39.00s deterministic
  - clone vs poison [shrinking_lava] seed 3544624825: winner=clone t=35.50s deterministic
  - hammer vs wildcard [boss_vs_minis] seed 852558438: winner=hammer t=34.17s deterministic
  - poison vs dagger [weapon_swap] seed 2886254757: winner=dagger t=36.67s deterministic
  - bow vs bow [ricochet_madness] seed 1482145491: winner=bow t=37.00s deterministic
  - dagger vs shield [speed_doubles] seed 2353978800: winner=dagger t=37.67s deterministic

## Verdict

**PASS** — every fighter is inside 35%–65%, average fight lands in 25–55s, zero stalemates, zero law violations, deterministic replays.
