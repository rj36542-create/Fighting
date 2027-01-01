# ARENA CHAOS — AUTHORITATIVE PROJECT RULES & ARCHITECTURE

**Repository:** `rj36542-create/Fighting` (`main` branch)  
**Scope:** Work ONLY inside this repository. NEVER touch any Math app files.

---

## 1. NON-NEGOTIABLE GUARDRAILS
1. **Zero Fighter Power Caps:** Never cap any fighter's mathematical scaling (beams, craters, clones, bats, dice rolls, glaives, cleave reach). Maintain 60 FPS strictly via **early Mega-Entity / Super-Projectile merging** (consolidating excess entities *before* allocating hundreds of intermediate objects) while preserving 100% combined uncapped power.
2. **Build-Only CI:** `.github/workflows/ci.yml` must ONLY run `npx tsc --noEmit` and `npm run build`. Never add win-rate, balance, or round-robin tests to CI.
3. **Zero Active-Combat Hitstop:** Never pause or freeze the simulation loop during normal combat (ricochets, wall bounces, armor cracks, weapon attacks, or clashes). Only intentional **Knockout Finale** slow-motion and **Final Count** staging may slow or stop combat.
4. **Zero Cosmetic Tile-Flip Overlays:** Keep `TileFlipQueue` (`src/sim/geometricMath.ts`) for staggered geometric territory capture math, but NEVER draw per-tile slap-pop scale, shadow, or flash overlays on top of `boardCache`.
5. **Permissive Pre-Made Assets Only:** Use pre-made **CC0 1.0** (Kenney, OpenGameArt) and **Zlib** (OpenVFX) assets stored locally in `public/assets/vfx/` and `public/assets/sfx/` with accurate license and credit files preserved (`CREDITS.md`, `OPENVFX-LICENSE.txt`, `LICENSE.txt`). Never use copyrighted or meme audio.

---

## 2. LOCKED VISUAL & RENDERING ARCHITECTURE
- **Board Aesthetic:** Preserve the exact **V1 chunky beveled tabletop blocks** (`src/render25d/territoryTiles.ts`) and **warm wooden tabletop frame** (`src/render25d/arenas.ts`) on the shared `18 × 26` (`468` tiles, `57px` square) `ArenaGridLayout` (`src/config/layout.ts`) with `0px` top/bottom black void. Do NOT revert to Voronoi polygons or flat graph-paper tiles.
- **Zero Blur Ban:** `0` occurrences of `ctx.shadowBlur`, `ctx.filter`, or live full-screen CSS/SVG `feTurbulence` / `mix-blend-mode` overlays over the battle canvas.
- **Cached Rendering & Low VRAM:**
  - Single-blit `boardCache` (`1` `drawImage` per frame) with dirty-cell redraws only.
  - Cached glowing white frontline rebuilt ONLY when `dirtyCells.size > 0`.
  - **Lazy VFX Tinting:** Only pre-tint OpenVFX sheets for the **2–4 active fighters in the current match**—never all 12 fighters at boot.
- **Mobile 60 FPS Budget:**
  - Cap canvas DPR to `Math.min(window.devicePixelRatio || 1, 1.5)` and use `getContext('2d', { alpha: false })`.
  - Throttle render loop to `60 FPS` (`maxStepsPerFrame = 3`).
  - Keep `REC` (`liveMatchRecorder`) **OFF by default** (`0ms` recording overhead during normal play).
  - Never call React `setState` inside `requestAnimationFrame` (mutate HUD `%` and timer DOM nodes directly only when an integer `%` or whole second changes; keep GSAP idle during normal combat frames).

---

## 3. LOCKED CORE GAMEPLAY & PACING
- **Wall Hit vs. Enemy Border Hit Split:**
  - **Outer Arena Wall Bounce:** Triggers `2×` impact speed burst + frontline-biased triangle rebound (`38°–58°`, enforced X/Y velocity floors `0.34`). **NEVER** fire weapon attacks on outer arena walls.
  - **Enemy Territory Border Hit / Fighter Clash:** Fires the fighter's uncapped geometric weapon power + pre-made OpenVFX/Kenney burst.
- **Match Pacing:**
  - **NO `HALF BOARD LOCKED` early win.** Matches end ONLY by true `0`-tile Knockout or `FINAL COUNT`.
  - `0:00`: Combat starts (`2.5s` taped Intro).
  - `0:25`: Progressive speed escalation begins.
  - `0:30, 1:00, 1:30`: Shuffle-bag **Chaos Surge** (`5s` active) with bold angled upper-zone stamp (ZERO center-screen pop-up spam).
  - `1:15`: Gradual Edge-Inward Lock-In (`4.0s` hold per ring).
  - `1:50`: `FINAL COUNT`.
  - Low-tile (`<= 12%`) clutch overdrive: `6.0s`, once per fighter, `2×` speed + `2×` power (no global slow-mo stutter).

---

## 4. ANDROID & EXPORT INTEGRITY
- Preserve native `ArenaVideoPlugin.java` registered in `MainActivity.java` (`MediaStore` `Movies/ArenaChaos` + `@capacitor/share` fallback) and keep `npx tsc --noEmit && npm run build && npx cap sync android` passing cleanly on every push.