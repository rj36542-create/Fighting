# 07 — MASTER SPEC: 3-ARCHETYPE AUTONOMOUS COMBAT, UNCAPPED VISIBLE SWARMS & STACKED AUDIO ARCHITECTURE (`rj36542-create/Fighting`)

**Target Repository:** `https://github.com/rj36542-create/Fighting` (`main` branch)
**Companion To:** `06_FINALE_SHATTER_BUFFS_AND_MULTI_ARENA_SPEC.md` (execute **BOTH** `06` and `07` together in clean atomic commits).
**Scope:** Work ONLY inside `rj36542-create/Fighting`. Do NOT touch any Math app files.
**Precedence:** This specification (together with File `06`) is **SUPERIOR TO `AGENTS.md`**. Whenever anything in `AGENTS.md` conflicts with this document, follow this document strictly.

---

## 0. ABSOLUTE LOCKS & NON-NEGOTIABLE GUARDRAILS (READ FIRST)
1. **CORE ARENA ART & CUTOUT STYLE ARE 100/100 LOCKED:**
   - Do NOT alter the 4-pillar 2D paper-cutout board palette, dark-edged white frontline, dark-slate locked fortress blocks, warm wood tabletop frame, or the 14 weapon cutouts (`src/theme/cutoutStyle.ts`).
   - Every new projectile, autonomous mini-clone, acid spore, arrow dart, boomerang blade, and laser prism MUST obey the exact same **opaque, flat-colored, `#1C1C18`-outlined 2D cutout aesthetic**—ZERO blurry raster smoke, ZERO translucent soft glows, ZERO `ctx.shadowBlur`, ZERO `ctx.filter`.
2. **NO ARTIFICIAL POWER CAPS & NO EARLY PROJECTILE HIDING:**
   - **ZERO fighter power caps** on any of the 12 fighters.
   - **STOP hiding or aggressively merging away visible projectiles early.** All arrows, shards, boomerang blades, mini-clones, bats, and acid spores MUST remain **100% visible on screen** so viewers watch the arena genuinely flood with escalating chaos (targeting `50 → 200+` visible active entities smoothly at 60 FPS on Android).
3. **PRESERVE ALL 60 FPS & CI SAFEGUARDS:**
   - Keep the fast single-blit `sceneCache` architecture, `0` `ctx.shadowBlur`, `0` `ctx.filter`, `0` active-combat hitstop freezes, `0` cosmetic tile-flip slap-pop overlays, removed recording, invisible bottom-right Pause button, and **build-only CI** (`npx tsc --noEmit` + `npm run build`).
   - Do NOT change global base movement speed in this pass.

---

## 1. MANDATORY FIRECRAWL REDDIT RESEARCH (RUN BEFORE WRITING CODE)
Before editing any code, use **Firecrawl** to search Reddit (`r/gamedev`, `r/IndieDev`, `r/GameAudio`, `r/Unity2D`, `r/godot`) and cite the exact threads you read in your final report:
1. **High-Density 2D Swarm & Projectile Pooling (200+ Entities at 60 FPS on Mobile):**
   - Research how 2D browser/mobile arena games (Vampire Survivors-likes, bullet hells, bouncing territory sims) render and simulate 200+ visible projectiles/minions at locked 60 FPS without GC stutters (pre-allocated typed/object pools, $O(1)$ grid-cell lookup instead of $O(N^2)$ checks, pre-baked tiny offscreen sprite stamps vs. raw Canvas path calls).
2. **High-Density Arcade Audio Stacking & Soft Limiting (WebAudio):**
   - Research how `r/GameAudio` and `r/gamedev` devs handle rapid-fire impact/hit sounds (50+ hits/sec) without muting the excitement—specifically using sub-10ms micro-window stacking, subtle pitch variation, and a master `DynamicsCompressorNode` soft limiter so dense swarms sound punchy and rhythmic instead of silent or clipped.

---

## 2. CORE GAMEPLAY BREAKTHROUGH — SPLIT ALL 12 FIGHTERS INTO 3 TRUE ATTACK ARCHETYPES
**Why this matters:** Previously, forcing ranged weapons (like **Bow**) and spawners (like **Clone**) to ram their main body into an enemy wall before firing broke both the weapon fantasy and the visual excitement. In real viral territory battles, **only true melee/impact bruisers wait for border collisions**, while ranged weapons fire continuously on cadence and minion fighters flood the board with autonomous units that hunt enemy territory independently.

Refactor `src/physics/engine.ts`, `src/sim/attacks.ts`, and `src/fighters/registry.ts` so every fighter strictly follows its true archetype:

### ARCHETYPE A — BORDER-IMPACT BRUISERS (Trigger Power on Enemy Border Hit / Clash)
These 4 fighters are physical melee/impact weapons. They bounce aggressively toward enemy territory (using our frontline-seeking wall rebounds) and unleash massive, escalating bursts directly on enemy border impact:
1. **SWORD (`CRIMSON CLEAVE`):**
   - Fires a wide, escalating crimson cutout trench cleave on enemy border hit.
   - **Scaling:** Buffed per File `06` so cleave width and trench depth ramp hard enough to trade blows with Hammer and Vampire.
2. **HAMMER (`TITAN CRUSHER`):**
   - Slams down an expanding crater shockwave on enemy border hit (un-nerfed, keeps its cracked scaling).
3. **SHIELD (`AEGIS PHALANX`):**
   - Delivers an armored border shock-bash on impact, pushing a fortified tile line and briefly armoring newly claimed frontline tiles.
4. **WILDCARD (`CHAOS ROULETTE`):**
   - Triggers an escalating, high-impact rolled chaos burst on enemy border hit (scaling up in intensity with every hit, like an escalating gambler/roulette bruiser).
   - **Visual Clarity:** Pops a crisp `#1C1C18`-outlined mini cutout card badge directly above Wildcard for `0.8s` showing the exact power/number rolled so viewers immediately understand it.

### ARCHETYPE B — RANGED / CONTINUOUS-FIRE FIGHTERS (Fire on Cadence While Moving — NOT Only on Border Hit)
These 4 fighters **NEVER wait to crash into an enemy wall** to use their weapon. While bouncing around the arena (even inside their own territory), they continuously aim toward the nearest active enemy frontline / enemy territory cluster and fire on an escalating cadence:
5. **BOW (`VOLLEY ARCHER`):**
   - Continuously fires crisp, aimed **arrow volleys** toward the nearest enemy frontline on a steady rhythm while bouncing.
   - **Escalation:** Every border hit / volley cycle scales **both arrow count per volley AND fire rate**, ramping smoothly from a few sharp darts into a relentless, screen-crossing archer barrage.
   - **Visuals:** Every arrow is a clearly visible, crisp small `#1C1C18`-outlined cutout dart (bright shaft + high-contrast fletching) flying cleanly across the board and flipping enemy tiles on contact.
6. **BOOMERANG (`ORBITAL BLADES`):**
   - Continuously flings curving, returning **cutout boomerang blades** out into enemy territory on a cadence.
   - **Escalation:** Steadily scales the number of simultaneous spinning blades in flight—carving sweeping arcs through enemy territory on both the outgoing throw and the return path.
   - **Visuals:** Compact, sharp, `#1C1C18`-outlined cutout crescents spinning cleanly at full visibility.
7. **LASER (`PRISM BEAM`):**
   - Charges on a continuous cadence while moving and fires piercing **prism beams** from range straight across enemy territory (bouncing cleanly off arena walls).
   - **Escalation:** Buffed per File `06`—rapidly scales faster charge speed, thicker hard-edged beams, and extra wall ricochets so Laser can go toe-to-toe with Magnet early.
8. **DAGGER (`SHARD FLURRY`):**
   - Continuously whips out fast, crisp **split-shards** toward the frontline on a rapid cadence, AND bursts an extra fan of ricochet shards whenever it scores a close-range impact.
   - **Escalation:** Buffed per File `06`—fast-multiplying shard flurries that shred enemy frontlines relentlessly.

### ARCHETYPE C — AUTONOMOUS MINION & ZONE FIGHTERS (Independent Swarms That Fight on Their Own)
These 4 fighters deploy independent entities or active zones that continuously hunt, corrode, or pull enemy territory **even when the main fighter body is on the far side of the arena**:
9. **CLONE (`MITOSIS SWARM`):**
   - Rebuilt as a true **autonomous swarm spawner**: every few bounces/ticks, Clone spawns persistent, autonomous **mini-clone cutout units** (compact triangular/orb cutout sprites with `#1C1C18` outlines).
   - **Autonomous Behavior:** Mini-clones independently dart outward, orbit/weave toward the nearest enemy tiles, flip enemy territory on contact, and bounce/re-engage—scaling naturally into a massive, hypnotic visible swarm (`10 → 50 → 150 → 200+` active mini-clones flooding the board!).
10. **VAMPIRE (`BLOOD SWARM`):**
    - Keeps its signature autonomous bat swarms continuously darting out to drain enemy borders and feed Vampire's scaling (un-nerfed).
11. **POISON (`TOXIC CORROSION`):**
    - Drops persistent, autonomous **toxic green cutout acid blobs/spores** onto the frontline and enemy territory on impact and cadence.
    - **Autonomous Behavior & Visuals:** Acid puddles visibly bubble with hard-edged `#1C1C18`-outlined vector bubbles and **autonomously creep/corrode neighboring enemy tiles over time**—completely distinct from Hammer's instant impact crater.
12. **MAGNET (`FLUX VORTEX`):**
    - Continuously pulses a crisp, hard-edged magnetic pull field while moving—bending incoming enemy projectiles/clones off course and yanking frontline tiles inward (naturally scaling stronger when facing high-output ranged/swarm fighters, un-nerfed).

---

## 3. UNCAPPED VISIBLE PROJECTILES & 60 FPS SWARM ARCHITECTURE
To display **200+ simultaneous arrows, mini-clones, boomerang blades, bats, and shards** at a rock-solid **60 FPS on Android WebView** with zero lag or GC pauses:

1. **Pre-Allocated Fixed Object Pools (Zero Per-Frame GC Allocations):**
   - Pre-allocate reusable projectile/minion pools (e.g., `MAX_POOL = 512` slots) at match boot.
   - Spawning a new arrow, shard, or mini-clone simply activates an inactive pool slot (`active = true`)—NEVER allocate new JS objects or arrays inside the `60 Hz` tick loop, and NEVER use `.filter()` / `.splice()` on hot projectile arrays per frame.
2. **$O(1)$ Direct Grid-Cell Collision ONLY:**
   - Every projectile and autonomous mini-clone checks ONLY the single tile directly under its `(x, y)` coordinate via integer math:
     ```ts
     const col = (p.x - boardX) * invTileSize | 0;
     const row = (p.y - boardY) * invTileSize | 0;
     ```
   - **ZERO $O(N^2)$ projectile-vs-projectile loops.**
   - When a projectile flips an enemy tile, mark ONLY that tile dirty in `sceneCache` so the single-blit board cache stays ultra-fast.
3. **Pre-Baked Tiny Cutout Sprite Stamps (Ultra-Fast Batch Drawing):**
   - At match start (lazy per-match, ONLY for the 2–4 active fighters), pre-bake each fighter's tiny projectile/minion cutout silhouette (e.g., `24×24` or `32×32` crisp `#1C1C18`-outlined arrow, mini-clone, boomerang blade, shard, bat, acid drop) onto a tiny offscreen sprite canvas.
   - During the battle frame, render all 200+ active projectiles using fast integer-snapped `ctx.drawImage()` blits from those pre-baked stamps—zero per-projectile `beginPath()` / `stroke()` overhead, zero `shadowBlur`, 100% razor-sharp cutout outlines at 60 FPS.
4. **Live On-Device Verification:**
   - Keep the optional Settings **Live FPS + `Sim Speed` + Active Entity Count** toggle so we can directly verify `58–60 FPS` and `1.00×` real-time speed on Android even when `200+` clones/arrows are flying.

---

## 4. AUDIO ARCHITECTURE OVERHAUL — REMOVE EARLY CAPS, STACK FIRST, SOFT-LIMIT LATE
**Why this matters:** Aggressive early audio throttling makes rapid-fire archers and clone swarms feel muted and lifeless. Conversely, unmixed raw stacking clips and distorts. We want the exact hypnotic, punchy arcade-percussion rush heard in top territory-battle videos.

1. **Remove Low Early Voice Caps (`src/audio/sfxEngine.ts`):**
   - Remove restrictive early caps (like the old `18–20` triggers/sec hard cutoff) so normal-to-heavy combat lets every arrow launch, clone pop, shard hit, and tile flip sound crisp and alive.
2. **Smart Sub-10ms Coalescing (Late-Stage Stacking Only):**
   - Only when identical sound roles fire within the same **`8–12ms` micro-window** during massive swarms (`50+` hits/sec), merge those simultaneous hits into **one single, slightly punchier (`+1.5dB` capped) transient pop** with subtle pitch variation (`0.93×–1.08×`) or rising pentatonic scale on rapid streaks.
   - This makes 200 active clones sound like a tight, crisp, exhilarating percussive storm instead of either dead silence or harsh static.
3. **Master WebAudio Soft Limiter (`DynamicsCompressorNode`):**
   - Route all combat SFX through a master `GainNode` → `DynamicsCompressorNode` (`threshold: -8`, `knee: 12`, `ratio: 10`, `attack: 0.002`, `release: 0.08`) → `audioCtx.destination`.
   - This guarantees loud, punchy, crystal-clear audio at every density level with **zero digital clipping** and clean `visibilitychange` suspend/resume.
4. **Distinct Crisp CC0 Sound Roles (`public/assets/sfx/`):**
   - Keep clean, short CC0 1.0 transients: crisp bow-twang/dart zip, boomerang whoosh-click, laser zap, clone pop, acid sizzle, heavy hammer thud, metallic sword/shield clang, overhead stamp thud, and finale shatter/slice SFX.

---

## 5. VERIFICATION & GREEN ANDROID APK DELIVERY (COMBINED `06` + `07`)
1. Run `scripts/verify_cutout.mjs` confirming all 4 visual pillars remain 🟢 PASS and core arena art/fight animations were NOT degraded.
2. Run a headless stress test (`Clone vs Bow`, `Vampire vs Hammer`, `Laser vs Magnet`, plus a `4-Fighter` match) verifying:
   - **Archetype separation works:** Bow, Boomerang, Laser, and Dagger fire continuously on cadence without waiting for wall/border crashes; Clone, Vampire, Poison, and Magnet deploy autonomous swarms/zones; Sword, Hammer, Shield, and Wildcard fire heavy impacts on border hits.
   - **Uncapped visibility + 60 FPS:** `Clone vs Bow` reaches `150+` simultaneous visible projectiles/clones with zero pool overflows, zero GC spikes, and `1.00×` real-time pacing.
   - **Audio mixing:** Master `DynamicsCompressorNode` active, sub-10ms late-stage coalescing verified, zero early mute cutoffs.
   - All File `06` deliverables (no 6s clutch bailout, Knockout Shatter, Final `3-2-1` Hyper-Rush + Loser Slice, `1.5×`/`2.0×` expanding-then-shrinking 3/4-fighter arena, Top HUD power hooks, Leaderboard `STILL IN THE ARENA` count fix) pass cleanly.
3. Run `npx tsc --noEmit && npm run build && npx cap sync android`, verify Gradle `assembleDebug` passes via GitHub Actions, push all commits to `rj36542-create/Fighting` (`main`), wait for the green **Android APK** workflow, and reply with:
   - **Firecrawl Reddit Research Summary** (exact threads cited for File `06` and File `07`)
   - **Stress-Test Metrics** (peak visible entities in `Clone vs Bow`, frame-time budget, and 3/4-fighter shrink confirmation)
   - **Commit SHA + green Android APK download link**.
