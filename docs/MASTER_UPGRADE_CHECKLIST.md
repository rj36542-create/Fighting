# MASTER UPGRADE CHECKLIST — Specs 01–05 + Upgrades A–E

Read this file at the start of every pass (every ~10 minutes). Tick items only after the code is
in the repo and `npx tsc --noEmit` passes.

## Milestone 1 — Art / UI (Spec 02 + Upgrade A)
- [x] `tileAtlas.ts`: `18×26` grid drawn as deterministic hand-cut jittered quads (`±2.5px`, seeded
      once per board), `3px` dark bottom extrusion lip, `1.5px` top-left rim highlight, `1.5px`
      dark-ink seam, paper grain `0.05`; single-blit `boardCache` + dirty-cell redraws only.
- [x] `arenas.ts`: warm dark-wood / cutting-mat tabletop frame around the board (~95% width, ~77% height).
- [x] `weaponCutoutCache.ts`: boot pipeline for 14 PNGs in `public/assets/weapons/` — matte flatten,
      `2.5px` dark-ink outline, `2px #F6F1E7` sticker border, pre-cached directional shadow, explicit
      `(pivotX, pivotY)` handle pivots per weapon; no per-frame filters.
- [x] `main.ts`: calls the cutout pre-cache at boot.
- [x] `powerLabels.ts`: short 3-word plain-English power tags for all 12 fighters.
- [x] HUD: Top card with icon + name + big `%` + 3-word hook + tug bar + timer, 2× clutch badge,
      DOM/canvas text throttled to integer `%` / whole second (already cached to offscreen strip).
- [x] Wins-only `SEASON 1` leaderboard remains empty on fresh install, `W–L` only, Reset Standings.

## Milestone 2 — Physics / Powers / Pacing (Spec 03 + Upgrades C, D)
- [x] `rng.ts`: add `ShuffleBag` (draw without replacement, reshuffle when empty).
- [x] `engine.ts` rebounds clamped `38°–58°`; `45°` corner deflectors; sub-step when speed > `0.45×tile`.
- [x] Min X and min Y velocity floors after every bounce (no flat wall rides).
- [x] Additive speed rule: launch at `250–270 px/s`; strictly `+3 px/s` per physical enemy-border
      or arena-wall bounce (never per AoE/chain-flipped tile, never on fighter clashes); no
      exponential speed doubling. From `t = 25s`, smooth additive `+3.5 px/s` per second.
- [x] Linear speed growth brightens geometric triangle trails and evolution auras.
- [x] 6.0s clutch overdrive at `<= 12%` (`2× speed + 2× power`), max ONCE per fighter, emits `clutch`.
- [x] Shuffle-bag deck for 30s Chaos Surges (no repeat until deck empty).
- [x] Wildcard gambler rolls: shuffle-bag mild variance, no three 1–2 cell duds in a row, uncapped.
- [x] Timers: Lock-In at `t = 55.0s`, hold `4.0s` (`2.5s` after `t = 70s`); Final Count at `t = 85.0s`.
- [x] Time-based hitstop (`hitstopUntil` real ms, `35–50ms`), smooth-damped `timeScale` `0.2× → 1.0×`.
- [x] Direct frontline clash detection emits `clash` (`40ms` hitstop, recoil, CLANG SFX).
- [x] Caps: `<= 40` active rays/comets/clones/bats per fighter (merge past 40, uncapped math),
      `<= 80` live pooled projectiles total.
- [x] Update verification scripts that assert old 60s clutch / 145s final count / `hitstopFrames`.

## Milestone 3 — Animations (Spec 04 + Upgrade B)
- [x] `weaponAnimator.ts`: ms-based 3-beat anim — Anticipation `65ms easeInBack` (`z 4→12`, `-35°`),
      Execution `85ms easeOutExpo` (`z→0`, `35ms` hitstop, `scaleX 1.18 / scaleY 0.86`),
      Recovery `120ms easeOutBack` to cruise `z = 4 + sin(t*4)*1.2`; uses cutout cache + handle pivot.
- [x] Tile capture slap-pop `110ms` (`scale 1.12→1.0`, cream flash fading), `<= 28` overlays.
- [x] Delete tiny `HYPER SPEED · 0.8s` bar; angled upper-zone 30s stamp (`~72%` width, `48px` tall,
      `-3°`, slam `0→0.18s` `scale 1.8 → 1.0` `back.out(1.8)`, hold to `1.25s`, then compact 5s pill).
- [x] Zero center pop-ups for Evolutions, `RECONNECTED`, `SUPPLY LINE CUT`.
- [x] Upgrade B: clash star burst + white shock ring; clutch radial ink-burst + `0.25s` slow-mo dip
      `0.55× → 1.0×` + fiery halo; supply cut domino wave vs white-gold `SAVED` ripple;
      evolution `0.35s` upward aura ring + weapon scale snap `1.22 → 1.0` + chime;
      Magnet hijack `35ms` projectile freeze + polarity-swap ring + re-tint;
      fading board imprints (Hammer craters, Sword slashes, Pulsar waves) over `1.5s` in FX pool.
- [x] Cinematic knockout: `0.45s` slow-mo `0.25×`, `<= 40` pooled paper shards, fast BFS winner
      sweep, GSAP 2.5D Paper Winner Banner -> Wins-Only Leaderboard + Save to Gallery / Share Video.
- [x] Strict arena `ctx.clip()` around weapons / afterimages / projectiles / FX.

## Milestone 4 — Perf / Verification / APK (Spec 05 + Upgrade E)
- [x] Gate 1: `grep -rn "shadowBlur\|ctx\.filter" src/render25d/ src/sim/` empty;
      DPR `min(dpr, 1.5)`, `{alpha:false}`, 1 board blit/frame.
- [x] Gate 2: `scripts/verify_60fps_stress.ts` for `Hammer vs Boomerang`, `Vampire vs Clone`,
      `Sword vs Dagger`, `Laser vs Wildcard` to 85s: live pooled `<= 80`, avg `< 10ms`, p95 `< 16ms`,
      finish `20s–85s`, 0 leaks / NaN.
- [x] Gate 3: render strips at `t = 2s, 26s, 30.5s, 58s, knockout` (+ Intro, 10s, 30.5s, 60s,
      Leaderboard) for `Sword vs Dagger` and `Laser vs Boomerang`; inspect.
- [x] Gate 4: `ArenaVideoPlugin` registered in `MainActivity.java` (chunked `Directory.Cache`,
      `Movies/ArenaChaos` MediaStore, `@capacitor/share`, UI status/error);
      `npx tsc --noEmit && npm run build && npx cap sync android`.
- [x] Push `main`, wait for green Android APK workflow, download artifact to `exports/`.
- [x] Report commit SHA, ms/frame, max live projectiles, 0 shadowBlur + 1 blit/frame, APK link.

## Status log
- 2026-12-31: checklist created; milestone 1 in progress.
