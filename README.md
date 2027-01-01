# ARENA CHAOS

Deterministic 2.5D tabletop territory auto-battler and automated Shorts video engine.

12 starters · 2–4 fighter matches · 18 × 26 beveled tabletop territory grid (468 tiles) · uncapped geometric weapon scaling · 5-second animated intro · 60 FPS render budget · Capacitor Android shell.

- **Live site (GitHub Pages):** https://rj36542-create.github.io/Fighting/
- **Repo:** https://github.com/rj36542-create/Fighting

---

## Quick start

```bash
npm ci                 # Node >= 20
npm run dev            # Vite dev server (game + director mode)
npm run typecheck      # tsc --noEmit (strict)
npm run build          # production bundle → dist/
npm run cap:sync       # build + cap sync android
```

### Android (Capacitor)

`android/` is the Capacitor Android project (`appId com.arenachaos.app`, `webDir dist`,
portrait locked). After web changes run:

```bash
npm run cap:sync
```

To compile a debug APK locally (requires JDK 21+ and the Android SDK platform 37):

```bash
cd android && ./gradlew assembleDebug
```

The APK is written to `android/app/build/outputs/apk/debug/app-debug.apk`.
Native video export uses `ArenaVideoPlugin.java` (MediaStore `Movies/ArenaChaos`) with
`@capacitor/share` as fallback.

---

## Gameplay rules

- **Board:** chunky V1 beveled blocks (`src/render25d/territoryTiles.ts`) inside a warm wooden
  tabletop frame (`src/render25d/arenas.ts`) on the shared `18 × 26` (`468` cells, `57 px`)
  grid. Full-bleed wood fills the viewport height; no black bars or teal gaps.
- **Zero power caps:** weapon reach, beams, craters, clones, bats, dice rolls and glaives scale
  without a ceiling. 60 FPS is kept through early merging of excess entities (combined power
  is preserved) instead of capping power.
- **Wall hit vs enemy border hit:**
  - Outer arena wall bounce → non-stacking `2×` impact speed burst, diagonal rebound
    (`38°–58°`, min axis floor `0.34`), frontline-biased redirect inside own territory, and
    CC0 wall spark / sound. **No weapon attacks fire on outer walls.**
  - Enemy territory border hit / fighter clash → the fighter's uncapped geometric weapon
    power + OpenVFX / CC0 burst.
- **Match pacing (fixed timers):**
  - `0:00` combat starts (5.0 s animated intro: "WHAT DO YOU THINK? WHO WILL WIN?")
  - `0:25` smooth progressive speed ramp
  - `0:30 / 1:00 / 1:30` shuffle-bag Chaos Surge (`5 s` active). First surge slams the taped
    rubber stamp; later surges drop a hanging tag from the top HUD bar.
  - `1:15` edge-inward Lock-In (`4.0 s` hold per ring)
  - `1:50` FINAL COUNT → `~1:54"` final tally
  - `<= 12%` tiles: one `6.0 s` clutch overdrive per fighter (`2×` speed + `2×` power)
- **Ending:** matches finish only by true `0`-tile conquest / last core standing, or FINAL
  COUNT. No early "half board locked" win, no active-combat hitstop freezes.

---

## Director / Shorts mode

`?mode=director&a=sword&b=dagger&chaos=standard&seed=42&arena=wood` plays the deterministic
vertical timeline (1080 × 1920): 5 s intro splash → live fight → upgraded 3.8 s Knockout
finale (explosion, board sweep, VICTORY showcase) → dynamic 3.8 s leaderboard (hanging panel,
rank climb, comment-bait card). The same `Director` drives the interactive app and the headless
exporter, so both are frame-identical.

`?mode=director&export=1` exposes `window.__arenaExport` for `scripts/export_short.mjs`
(Playwright + FFmpeg H.264/AAC 60 fps). Requires `ffmpeg` on `PATH` or via `FFMPEG_PATH`.

---

## Audio & assets

- Pre-made **Zlib** OpenVFX flipbooks (`public/assets/vfx/vfx_*.png`) and CC0 `light_mask.png`;
  licenses in `public/assets/vfx/`.
- Pre-made **CC0 1.0** Kenney impact/tabletop samples (`public/assets/sfx/`, mapped in
  `manifest.json` and embedded for offline WAV rendering). All credits in [`CREDITS.md`](CREDITS.md).
- VFX tinting is lazy per match (only the 2–4 active fighters), `dpr <= 1.5`,
  `{ alpha: false }`, single `boardCache` blit per frame with dirty-cell redraws, cached
  glowing frontline rebuilt only on ownership changes, and zero `ctx.shadowBlur` / `ctx.filter`.
- `REC` (live clip recording) is OFF by default. Settings (pause menu) has a **Live FPS +
  frame-time** toggle, default OFF.

---

## Project layout

```
data/                      leaderboard + custom fighter seeds
docs/freebuff/             upgrade specs 02–05
public/assets/             weapons (14 PNG), vfx sheets, sfx, tiles, fonts, orb
scripts/                   verification fixtures + Playwright/FFmpeg exporter
src/
  config/                  layout (18×26 grid, safe zones, director timings), typography
  physics/                 engine.ts (60 Hz deterministic), territory.ts, boardGeometry.ts
  sim/                     attacks.ts, geometricMath.ts (TileFlipQueue, rays, BFS)
  render25d/               tileAtlas.ts, territoryTiles.ts, weaponAnimator.ts, depthRenderer.ts,
                           vfxSpritePlayer.ts, worldRenderer.ts, arenas.ts, juice.ts
  director/                timeline.ts (Director), hudOverlays.ts, scriptGenerator.ts
  audio/                   sfxEngine.ts (WebAudio), sfxSynth.ts (offline WAV), crispSynthEngine.ts
  app/                     App.ts, exportSession.ts, framePacer.ts, videoExport.ts
  fighters/                registry.ts (12 starters), chaosRules.ts, types.ts
android/                   Capacitor Android project
.github/workflows/         ci.yml (typecheck + build), deploy-pages.yml
```

CI runs only `npx tsc --noEmit` and `npm run build`.
