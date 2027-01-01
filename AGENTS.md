# ARENA CHAOS — AUTHORITATIVE PROJECT RULES & ARCHITECTURE

**Research before editing.** The current user prompt takes precedence over this file. Before each major design, mechanics, or audio decision, use Firecrawl to search Reddit and read relevant developer discussions. Cite the threads and distinguish their advice from project-specific choices. Preserve the approved board, weapon cutouts and combat VFX unless the user requests changes.

**Repository:** `rj36542-create/Fighting` (`main` branch)  
**Scope:** Work ONLY inside this repository. NEVER touch any Math app files.

---

## 1. NON-NEGOTIABLE GUARDRAILS
1. **Zero Fighter Power Caps:** Never cap any fighter's mathematical scaling (beams, craters, clones, bats, dice rolls, glaives, cleave reach). Spec `07` overrides early merging/hiding of projectiles: projectiles and swarms stay **100% visible** (target 50 → 200+ visible entities at 60 FPS) using fixed pre-allocated pools (`MAX_POOL=512`), O(1) cell math, dirty-cell marking and pre-baked tiny cutout stamps (`ctx.drawImage`). No per-frame allocation, `.filter` or `.splice` in hot paths.
2. **Build-Only CI:** `.github/workflows/ci.yml` must ONLY run `npx tsc --noEmit` and `npm run build`. Never add win-rate, balance, or round-robin tests to CI.
3. **Zero Active-Combat Hitstop:** Never pause or freeze the simulation loop during normal combat (ricochets, wall bounces, armor cracks, weapon attacks, or clashes). Only intentional **Knockout Finale** slow-motion and **Final Count** staging may slow or stop combat.
4. **Zero Cosmetic Tile-Flip Overlays:** Keep `TileFlipQueue` (`src/sim/geometricMath.ts`) for staggered geometric territory capture math, but NEVER draw per-tile slap-pop scale, shadow, or flash overlays on top of `boardCache`.
5. Use locally authored hard-edged vector effects and licensed audio. Retain licences and credits for external assets.

---

## 2. LOCKED VISUAL & RENDERING ARCHITECTURE
- **Board Aesthetic:** Preserve the **saturated die-cut tabletop blocks** (`src/render25d/territoryTiles.ts`) and **warm wooden tabletop frame** (`src/render25d/arenas.ts`) on the shared `18 × 26` (`468` tiles, `57px` square) `ArenaGridLayout` (`src/config/layout.ts`) with `0px` top/bottom black void. Do NOT revert to Voronoi polygons or flat graph-paper tiles.
- **Zero Blur Ban:** `0` occurrences of `ctx.shadowBlur`, `ctx.filter`, or live full-screen CSS/SVG `feTurbulence` / `mix-blend-mode` overlays over the battle canvas.
- **Cached Rendering & Low VRAM:**
  - Single-blit `boardCache` (`1` `drawImage` per frame) with dirty-cell redraws only.
  - Cached ink-edged white frontline rebuilt ONLY when `dirtyCells.size > 0`.
  - Compile vector silhouettes once and reuse them. No soft masks or particle sheets.
- **Mobile 60 FPS Budget:**
  - Cap canvas DPR to `Math.min(window.devicePixelRatio || 1, 2)` and use `getContext('2d', { alpha: false })`.
  - Throttle render loop to `60 FPS` (`maxStepsPerFrame = 3`).
  - Keep built-in recording removed and the pause target transparent.
  - Never call React `setState` inside `requestAnimationFrame` (mutate HUD `%` and timer DOM nodes directly only when an integer `%` or whole second changes; keep GSAP idle during normal combat frames).

---

## 3. LOCKED CORE GAMEPLAY & PACING
- **Wall Hit vs. Enemy Border Hit Split:**
  - **Outer Arena Wall Bounce:** Triggers impact speed burst + enemy-territory-seeking rebound toward the nearest active enemy frontline cluster (with ±8°–14° spread; after >0.75s inside own territory bias straight into the largest enemy frontline segment), enforced X/Y velocity floors. **NEVER** fire weapon attacks on outer arena walls.
  - **Enemy Territory Border Hit / Fighter Clash:** Fires the fighter's uncapped geometric weapon power + vector cutout burst.
- **Match Pacing:**
  - **NO `HALF BOARD LOCKED` early win.** Matches end ONLY by true `0`-tile Knockout or `FINAL COUNT`.
  - `0:00`: Combat starts (`5s` striped Intro).
  - `0:22`: Progressive speed escalation begins.
  - `0:30, 1:00, 1:30`: Shuffle-bag **Chaos Surge** (`5s` active) with real 30s overhead physical stamp (1.1s hold, then compact countdown pill).
  - `1:20`: Gradual Edge-Inward Lock-In (`8.0s` hold per ring).
  - `2:25`: `FINAL COUNT` → **Final 3-2-1 Hyper-Rush** (`3.0s` live at ~1.6–1.8× speed with 3→2→1 beats) → **Loser Slice** (diagonal white slash, split halves slide apart, shatter) → Winner card.
  - **No clutch overdrive** (spec `06` removes the old 6s `<=12%` bailout; no "Last Breath" replacement).
  - **Knockout Shatter:** at 0 tiles, 1-frame white-gold flash + starburst + 5–7 rigid polygonal shards (ink outline, cream rim, hard shadow, radial launch).
- **Combat Archetypes (spec `07`):** A = border-impact bruisers (Sword, Hammer, Shield, Wildcard); B = ranged continuous-fire (Bow, Boomerang, Laser, Dagger); C = autonomous visible swarms (Clone, Vampire, Poison, Magnet).
- **Multi-Fighter Arena:** 1v1 `18×26`; 3 fighters ~1.5× area; 4 fighters ~2.0× area; opening zoom-out expansion, shrink from `t=10s` with 4.0s telegraph per ring locked every 5.0s down to `18×26`, neutral dark-slate locked blocks.
- **Audio (spec `07`):** No per-frame voice caps; coalesce identical roles within 8–12ms into one +1.5dB capped pop with 0.93×–1.08× pitch; master `GainNode` → `DynamicsCompressorNode` (threshold -8, knee 12, ratio 10, attack 0.002, release 0.08) → destination; suspend/resume on `visibilitychange`.

---

## 4. ANDROID & EXPORT INTEGRITY
- Preserve native `ArenaVideoPlugin.java` registered in `MainActivity.java` (`MediaStore` `Movies/ArenaChaos` + `@capacitor/share` fallback) and keep `npx tsc --noEmit && npm run build && npx cap sync android` passing cleanly on every push.