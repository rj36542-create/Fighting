# 04 — COMPLETE ANDROID 60 FPS, DIRECTION & PHYSICS CLEANUP SPEC (`rj36542-create/Fighting`)

**Companion to:** `AGENTS.md`, `02_MASTER_UPGRADE_PROMPT.md`, and `03_ASSETS_VISUALS_AND_AUDIO_SPEC.md`  
**Rule:** Every exact file path and line number below comes from the verified repository audit. Fix all of them cleanly.

---

## 1. DIRECTION & MOVEMENT FIXES (STOP RANDOM DRIFTING & WASTED WALL ATTACKS)
1. **Fix Bow's Outer-Wall Attack Bug (`src/physics/engine.ts:1759–1767`):**
   - Delete the `if (arch === 'bow') { ... this.fireVolley(b); }` branch inside `onWallBounce()`.
   - Update `src/fighters/registry.ts:118` so Bow's description accurately states that it fires growing arrow volleys on **enemy border hits**.
   - Verify **0** fighters fire weapon attacks on outer arena walls.
2. **Strict Rule Split — Wall Hit = Speed & Redirect | Enemy Border Hit = Weapon Attack:**
   - **Outer Arena Wall Bounce:** Triggers the **`2×` impact speed burst** + crisp CC0 wall spark + `sfx_wall_bounce.ogg`.
   - **Frontline-Biased Triangle Rebounds:** Enforce clean diagonal triangle rebound angles (`38°–58°`) with minimum X and Y velocity floors (`0.34`). Whenever a fighter bounces off an **outer wall inside its own territory**, softly bias the outgoing angle (`10°–20°` within triangle bounds) **toward the nearest active enemy frontline** so fighters aggressively hunt the battlefront instead of drifting in empty corners.
   - **Enemy Territory Border Hit / Fighter Clash:** Fires the fighter's uncapped geometric weapon power + OpenVFX burst.
3. **Readable Straight-Line Bounce Trails (`src/render25d/worldRenderer.ts:196–218`):**
   - Replace messy 25-segment curved trails with a crisp, fading **2-segment straight-line geometric bounce trail** behind each fighter's carrier puck center (with tiny spark dots at wall vertices) so every triangle path reads instantly.

---

## 2. COMPLETE ANDROID 60 FPS FIXES (KILL EVERY MEASURED BOTTLENECK)
1. **Verify ZERO Active-Combat Hitstop Freezes Remain:**
   - Confirm all 9 active-combat `addHitstop` / micro-freeze sites (`src/physics/engine.ts:1062, 1165, 1380, 1750, 1815, 1827, 2170`, `src/sim/attacks.ts:110, 120`, and `src/director/timeline.ts:356–363, 393–396`) are completely removed.
   - Keep ONLY intentional **Knockout Finale** slow-mo (`timeline.ts:678–686`) and **Final Count** staging (`engine.ts:1112–1123`).
2. **Verify ZERO Cosmetic Tile-Flip Overlays Remain (Keep `TileFlipQueue` Math!):**
   - Keep `TileFlipQueue` (`src/sim/geometricMath.ts`) so staggered geometric territory captures still work.
   - Confirm cosmetic `FLIP_TIME = 0.11` timers (`src/physics/territory.ts:25, 75–79, 202, 413–416`) and the 24-tile slap-pop overlay pass (`src/render25d/tileAtlas.ts:121, 169–172, 214–222`) are completely removed (saves up to 48 blits + 24 shadow rects per frame).
3. **Cut OpenVFX VRAM by ~80% via Lazy Per-Match Tinting (`src/render25d/vfxSpritePlayer.ts:6–28`):**
   - Stop pre-tinting all 12 fighters × 4 sheets (`48` canvases / `31+ MiB`) at startup.
   - Tint ONLY the **2–4 active fighters** when a match starts (using `96×96` cells and reusing those canvases on the next match).
4. **Early Projectile Merging (`src/sim/engine.ts:1161, 1956–2019` & `src/sim/attacks.ts:34–39`):**
   - Merge excess rays, glaives, and shards **before** allocating up to 400 intermediate objects or running nested `some/find` lookups—preserving 100% uncapped combined mathematical power with `< 60` live visual projectiles and zero GC spikes.
5. **Render & Recording Guardrails:**
   - `0` `ctx.shadowBlur` / `ctx.filter` / live CSS noise overlays.
   - `1` `boardCache` blit per frame + cached frontline rebuilt ONLY on `dirtyCells.size > 0`.
   - `dpr <= 1.5`, `{ alpha: false }`, `60 FPS` render cap (`maxStepsPerFrame = 3`), `REC` OFF by default (`0ms` recording overhead).
   - Add a clean **Live FPS + Frame-Time (`ms`)** corner toggle in Settings (default OFF) so true on-device Android FPS can be verified directly on the phone.

---

## 3. LOCKED TIMERS & ANDROID APK VERIFICATION
- **Preserve Exact Timers:** `0:00` combat (`2.5s` intro) → `0:25` progressive speed ramp → `0:30 / 1:00 / 1:30` shuffle-bag Chaos Surge Stamp → `1:15` gradual Lock-In (`4s` hold, NO `HALF BOARD LOCKED` early kill) → `1:50` Final Count; `6.0s` once-per-fighter clutch overdrive below `12%` tiles. (Last-12-Tiles 6-Second Rampage stays parked for a future pass.)
- **Verify & Ship:** Run `npx tsc --noEmit && npm run build && npx cap sync android`, inspect rendered frames of `Sword vs Dagger` and `Hammer vs Bow` (`t = 5s, 30.5s, 45s`), push atomic commits to `main`, and deliver the green Android APK.