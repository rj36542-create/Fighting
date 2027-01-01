# ARENA CHAOS — AUTHORITATIVE PROJECT RULES & ARCHITECTURE

**Research before editing.** The current user prompt takes precedence over this file. Before each major design, mechanics, or audio decision, use Firecrawl to search Reddit and read relevant developer discussions. Cite the threads and distinguish their advice from project-specific choices. Preserve the approved board, weapon cutouts and combat VFX unless the user requests changes.

**Repository:** `rj36542-create/Fighting` (`main` branch)  
**Scope:** Work ONLY inside this repository. NEVER touch any Math app files.

---

## 1. NON-NEGOTIABLE GUARDRAILS
1. **Zero Fighter Power Caps:** Never cap any fighter's mathematical scaling (beams, craters, clones, bats, dice rolls, glaives, cleave reach). Maintain 60 FPS strictly via **early Mega-Entity / Super-Projectile merging** (consolidating excess entities *before* allocating hundreds of intermediate objects) while preserving 100% combined uncapped power.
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
  - **Outer Arena Wall Bounce:** Triggers `2×` impact speed burst + frontline-biased triangle rebound (`38°–58°`, enforced X/Y velocity floors `0.34`). **NEVER** fire weapon attacks on outer arena walls.
  - **Enemy Territory Border Hit / Fighter Clash:** Fires the fighter's uncapped geometric weapon power + vector cutout burst.
- **Match Pacing:**
  - **NO `HALF BOARD LOCKED` early win.** Matches end ONLY by true `0`-tile Knockout or `FINAL COUNT`.
  - `0:00`: Combat starts (`5s` striped Intro).
  - `0:22`: Progressive speed escalation begins.
  - `0:30, 1:00, 1:30`: Shuffle-bag **Chaos Surge** (`5s` active) with bold angled upper-zone stamp (ZERO center-screen pop-up spam).
  - `1:20`: Gradual Edge-Inward Lock-In (`8.0s` hold per ring).
  - `2:25`: `FINAL COUNT`.
  - Low-tile (`<= 12%`) clutch overdrive: `6.0s`, once per fighter, `2×` speed + `2×` power (no global slow-mo stutter).

---

## 4. ANDROID & EXPORT INTEGRITY
- Preserve native `ArenaVideoPlugin.java` registered in `MainActivity.java` (`MediaStore` `Movies/ArenaChaos` + `@capacitor/share` fallback) and keep `npx tsc --noEmit && npm run build && npx cap sync android` passing cleanly on every push.