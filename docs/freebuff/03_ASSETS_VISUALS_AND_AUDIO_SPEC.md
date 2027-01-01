# 03 — COMPLETE ASSETS, 2D VISUAL POLISH & CC0 AUDIO SPEC (`rj36542-create/Fighting`)

**Companion to:** `AGENTS.md` and `02_MASTER_UPGRADE_PROMPT.md`  
**Rule:** Now that the old `AGENTS.md` is wiped, NOTHING is assumed. Implement every visual, asset, and audio fix below explicitly.

---

## 1. EXACT PRE-MADE ASSET SOURCES (CC0 1.0 + APPROVED ZLIB)
Use ONLY real pre-made assets stored locally in `public/assets/vfx/` and `public/assets/sfx/` (NEVER draw 1px wireframe shockwaves, flat translucent cones, or weak placeholder synth beeps):

### A. Approved Zlib OpenVFX Flipbooks (Already in `public/assets/vfx/`)
Preserve all 6 sheets + `.source.json` + `OPENVFX-LICENSE.txt` + `CREDITS.md`:
- `vfx_slash.png` (14 frames) → Sword slash & Vampire scythe sweep (rotated along swing tangent)
- `vfx_swing.png` (6 frames) → Fast melee swing smears
- `vfx_clash.png` (8 frames) → Direct frontline weapon clashes, Laser bounce vertices, Shield armor cracks
- `vfx_shockwave.png` (12 frames) → Hammer slam, 4th-beat Pulsar, Wildcard blast, Poison detonation
- `vfx_explosion.png` (17 frames) → Knockout finale shatter
- `vfx_smoke.png` (30 frames) → Ground impact dust & outer-wall speed-boost sparks

### B. Pre-Made CC0 1.0 Visuals & Glows (`public/assets/vfx/`)
Fetch from these direct CC0 GitHub mirrors (zero login):
- `https://github.com/Tiddybub/2d-assets` → Copy CC0 Kenney `light-masks` (`light_mask.png`) for the glowing white frontline nodes and `splat-pack` / `particle-pack` sparks.
- `https://github.com/Calinou/kenney-particle-pack` → Backup CC0 mirror for crisp 512×512 glow/spark/ring sprites.
- Keep `public/assets/vfx/LICENSE.txt` and `public/assets/vfx/manifest.json` updated.

### C. Pre-Made CC0 1.0 Combat Audio (`public/assets/sfx/`)
Fetch verified **CC0 1.0** `.ogg` / `.wav` samples from:
- `https://github.com/Tiddybub/2d-assets` (`oga-synthesized-explosion/`, `oga-retro-sounds-0/`)
- Kenney CC0 Audio Packs (`Impact Sounds`, `Interface Sounds`, `RPG Audio` — CC0 1.0)
- Required roles mapped in `public/assets/sfx/manifest.json`:
  - `sfx_wall_bounce.ogg` — Crisp wood/tabletop clack (outer wall speed-boost)
  - `sfx_border_hit_low.ogg` + `sfx_border_hit_high.ogg` — 2-layer heavy thump + sharp strike/slash
  - `sfx_clash.ogg` — Crisp metallic weapon-on-weapon clang
  - `sfx_tile_pop.ogg` — Clean short wood-block click (pitched up pentatonically on chained captures)
  - `sfx_surge_stamp.ogg` — Heavy rubber-stamp THUD for the `30s` Chaos Surge Stamp
  - `sfx_knockout.ogg` — Punchy CC0 explosion + victory hit

---

## 2. FIX EVERY UGLY VISUAL ARTIFACT LEFT OVER FROM OLD `AGENTS.md`
1. **Board Art Locked (DO NOT REGRESS):**
   - Keep the exact **V1 chunky beveled tabletop blocks** (`src/render25d/territoryTiles.ts`) and **warm wooden tabletop frame** (`src/render25d/arenas.ts`) on the `18 × 26` (`468` tiles, `57px` square) grid with `0px` top/bottom black void.
   - ZERO Voronoi polygons, ZERO flat Excel graph-paper squares, ZERO `X`-wire lock overlays, ZERO hollow floating squares, ZERO wireframe shockwave circles.
2. **Tabletop Carrier Pucks Under Every Weapon (`src/render25d/weaponAnimator.ts`):**
   - Irregular weapon PNG silhouettes look random in flight. Fix this by rendering a crisp **2D tabletop carrier puck / token** directly underneath each fighter's center point:
     - Fill: fighter's locked color from `src/theme/palette.ts`
     - Outer outline: `2.5px` `#1C1C18` Deep Ink
     - Inner rim: `1.5px` `#F1EBDD` Warm Paper
     - Grounded offset shadow: flat `#1C1C18` (`0.35` alpha, `+3px, +5px`, ZERO `shadowBlur`)
   - Mount the crisp weapon PNG on top, rotating freely from its true handle/hilt pivot (`weaponCutoutCache.ts`).
3. **Fix Dagger's Ugly Spiderweb (`src/render25d/depthRenderer.ts:72–86`):**
   - Stop routing Dagger shards through Laser's 3-vertex full-arena polyline renderer (which strokes 4 overlapping passes across the entire screen).
   - Keep Laser's intentional wall-bouncing geometric beam, but render Dagger shards with **short, crisp fading local motion tails** (`~45–70px` behind each active shard).
4. **Fix Sword / Weapon Frame Clipping (`src/render25d/weaponAnimator.ts:48–59`):**
   - Keep hard arena clipping (`worldRenderer.ts:88–90`), and apply subtle **inward visual edge clearance** when a fighter is within `spriteRadius` of any of the 4 walls so Sword and Hammer are never visually sliced off by the wood frame.
5. **Brighter Glowing White Frontline (`src/render25d/tileAtlas.ts:182–198`):**
   - Rebuild the cached frontline layer ONLY when `dirtyCells.size > 0` (`0` `ctx.shadowBlur`).
   - Draw 3 vivid solid passes:
     1. `10px` warm-white outer bloom (`rgba(244, 231, 176, 0.30)`)
     2. `5.5px` bright white inner bloom (`rgba(255, 255, 255, 0.62)`)
     3. `2.5px` pure `#FFFFFF` razor core + stamped CC0 `light_mask.png` glow nodes at active frontline corners.
6. **Fix the Crushed `30s` Chaos Surge Stamp (`src/render25d/hudOverlays.ts:609`):**
   - Remove `Math.min(1.02, p.scale)` so the GSAP upper-zone taped paper stamp actually slams in from `1.85× -> 1.0×` (`back.out(1.8)`), holds clearly readable for `1.2s`, and docks cleanly into a 5s countdown pill (ZERO center-screen pop-up spam).

---

## 3. COMPLETE CC0 AUDIO OVERHAUL (`src/audio/sfxEngine.ts` & `crispSynthEngine.ts`)
- Replace flat WebAudio beeps with the pre-downloaded CC0 samples in `public/assets/sfx/`.
- **2-Layer Punch:** On border strikes and clashes, layer `sfx_border_hit_low` + `sfx_border_hit_high` for genuine weight.
- **Zero Fatigue:** Randomize pitch (`0.94×–1.06×`) on regular wall bounces; use rising pentatonic pitch strictly on chained `TileFlipQueue` captures.
- **Stop Audio Node Thrash:** Throttle and pool playback cleanly (max `18–20` triggers/sec instead of spamming 60 WebAudio node allocations/sec in `timeline.ts:269–274`), and pause `AudioContext` cleanly on `visibilitychange`.