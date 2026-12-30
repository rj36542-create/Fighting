# 02 — DETERMINISTIC PHYSICS, 12 FIGHTERS & HYBRID CHAOS RULES

## 1. Anti-Catch Physics Laws (`src/physics/engine.ts`)
Build a custom, 100% deterministic `60 Hz` (`dt = 1 / 60`) 2D circle + weapon-hitbox engine using a seeded PRNG (`Mulberry32`). Enforce these **4 mandatory anti-catch laws** so fights NEVER stall, freeze, or glitch:
1. **Zero Friction + Elastic Wall Rebound:** Fighters slide with `0` linear drag and `restitution = 1.0` off arena walls so energy never decays to zero.
2. **Kinetic Energy Floor & Ceiling:** Clamp every fighter's speed strictly between `MIN_SPEED = 260 px/s` and `MAX_SPEED = 980 px/s`.
3. **Anti-Vertical-Loop Guard:** If `Math.abs(vx) < 95 px/s`, inject a subtle horizontal impulse (`±110 px/s`) on the next bounce so fighters never bounce straight up and down missing each other.
4. **Anti-Overlap Separation:** When two fighter bodies collide, resolve positional penetration immediately (`pushApart`) before applying elastic impulse + weapon knockback—zero wedging or teleporting.

---

## 2. Escalation & Anti-Stalemate Rules (`src/physics/escalation.ts`)
Give fights **100% real unscripted freedom** on who wins (fights can run 40s or 2+ minutes if a clutch comeback happens), while preventing boring deadlocks:
- **THE 30-SECOND MYSTERY POWER DROP (MANDATORY):**
  - If a fight reaches **`30.0 seconds`** without a knockout, trigger an alarm banner (**`30s OVERTIME — MYSTERY POWER DROP!`**) and spawn a glowing 2.5D Mystery Crate in the arena.
  - Whichever fighter touches it (or if both survive to `30s`, grant a random Chaos Buff to the trailing fighter / both fighters) receives an immediate game-changing mid-fight power boost (e.g., *2x Weapon Size*, *Triple Projectile*, *Vampire Lifesteal*, *Berserk Speed*, or *Shield Recharge*). This guarantees every longer fight escalates dramatically.
- **THE 55-SECOND SUDDEN DEATH:**
  - If a fight passes `55.0 seconds`, the arena walls slowly close inward (`-6 px/s`) and all damage scales by `+50%` every `10s` until one fighter shatters.

---

## 3. 12 Balanced Starter Fighters (`src/fighters/registry.ts`)
Every fighter has `100 Base HP`, a distinct 2.5D color/icon, a physical weapon hitbox, and a **live-scaling power** displayed right above them:
1. **SWORD (Crimson Blade):** Classic spinning broadsword; **+2 Damage** on every hit (`3 -> 5 -> 7 -> 9...`).
2. **DAGGER (Neon Twin):** High speed, short blade; **+15% Spin & Move Speed** every hit (becomes a blur).
3. **HAMMER (Titan Crusher):** Heavy slow swing, massive knockback; deals **2.5x Wall-Slam Bonus Damage** when knocking an enemy into a wall.
4. **BOW (Volley Archer):** Fires arrows across the arena; **+1 Extra Arrow per volley** every 3 hits.
5. **CLONE (Mitosis Orb):** Weak base hit, but spawns a **mini-clone (25 HP)** every 4 hits (caps at 6 active clones).
6. **SHIELD (Aegis Reflector):** Wide front shield that reflects projectiles & parries melee; **Parrying heals +4 HP** and shocks the attacker.
7. **BOOMERANG (Orbit Cutter):** Throws curved blades that loop back; **Blade size grows +12%** on every catch.
8. **LASER (Prism Beam):** Charges every `2.2s` and fires a piercing beam; **Charge time drops -0.15s** after every hit.
9. **MAGNET (Gravity Core):** Alternates pulling the enemy in and violently repelling them; deals **Aura Burn Damage** when close.
10. **POISON (Venom Fang):** Light strike, applies stacking **DoT Venom (`1 HP/s` per stack)** that ticks continuously.
11. **VAMPIRE (Blood Scythe):** Sweeping crescent scythe; **Heals 35% of all damage dealt**.
12. **WILDCARD / FAN SLOT (`custom_fighters.json`):** Modular data-driven fighter template where any viewer's **Name + Weapon Archetype + Scaling Stat** can be added in 10 lines of JSON without touching engine code.

---

## 4. 6 Hybrid Chaos Rules (`src/fighters/chaosRules.ts`)
Rotate one Chaos Rule per match (or select `STANDARD` for pure ranked duels):
1. **`STANDARD RANKED DUEL`** — Pure 1v1 skill & scaling powers.
2. **`SPEED DOUBLES ON HIT`** — Every clash boosts arena game-speed slightly.
3. **`SHRINKING LAVA ARENA`** — Outer floor tiles turn into burning hazard zones every 8s.
4. **`1 BOSS VS 12 MINIS`** — 1 giant `400 HP` champion vs 12 `25 HP` swarm fighters.
5. **`WEAPON SWAP EVERY 10s`** — Fighters randomly swap weapons mid-match!
6. **`RICOCHET MADNESS`** — Bumper pillars in the center of the arena launch fighters at 2x speed.

---

## 5. Headless 50x Balance Simulator (`scripts/balance_sim.ts`)
Include an npm script (`npm run balance`) that runs **100 headless matches per pairing at 50x speed** and prints a win-rate table + average match duration so no fighter exceeds `65%` or drops below `35%` win rate.
