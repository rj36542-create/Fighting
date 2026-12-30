# ARENA CHAOS

**Deterministic 2.5D tabletop auto-battler + automated Shorts video engine.**

12 starters · 6 chaos rules · 60 Hz deterministic physics with zero stalemates · 50x headless balance harness · Shorts Director Mode (1080×1920 @ 60 fps, intro → live fight → KO → leaderboard/next-fight/comment-bait outro) · auto-generated voiceover scripts · batch exporter · Capacitor Android shell.

- **Live site (GitHub Pages):** https://rj36542-create.github.io/Fighting/
- **Repo:** https://github.com/rj36542-create/Fighting
- **Direct director URL:** `https://rj36542-create.github.io/Fighting/?mode=director&a=sword&b=clone&chaos=shrinking_lava&seed=1742`

![Intro card](exports/keyframes/intro_card.png)
![30s Mystery Power Drop](exports/keyframes/fight_30s_drop.png)
![Outro leaderboard](exports/keyframes/outro_leaderboard.png)

Sample match: [`exports/sample_laser_vs_sword.mp4`](exports/sample_laser_vs_sword.mp4) · script: [`exports/sample_laser_vs_sword_script.txt`](exports/sample_laser_vs_sword_script.txt) (1080×1920 @ 60 fps, audio normalised to ≈ −16 LUFS)

---

## V2 Overhaul (2.5D look, 260–300 HP escalation, 1-HP Last Stand, comeback balance)

![V2 asset sheet](exports/asset_sheet_preview.png)

| Sandbox (412×915) | 1-HP Last Stand (1080×1920) | Champion banner (1080×1920) |
|---|---|---|
| ![Sandbox](exports/v2_screens/sandbox_412.png) | ![Last Stand](exports/v2_screens/laststand1hp_1080.png) | ![Champion](exports/v2_screens/champion_1080.png) |

- **Reference research + sourced assets** — the visual study of the reference clip is in [`docs/VISUAL_RESEARCH.md`](docs/VISUAL_RESEARCH.md); every third-party asset (game-icons.net weapon/emblem SVGs CC BY 3.0, Kenney Impact Sound WAVs CC0) is listed in [`CREDITS.md`](CREDITS.md).
- **Layered 2.5D renderer** — stacked-layer fighter pucks with contact shadows, new per-weapon depth-pass renderers (`src/render25d/weaponArt.ts`): broadsword/rune blade, twin neon daggers, war hammer with gold striking caps, recurve bow + broadhead arrow, mitosis orbs, crescent glaive, prism laser emitter, horseshoe magnet, venom kris, blood scythe, arcane shield; bubbling magma hazard field (`drawMagmaField`) with basalt crust plates, swelling bubbles and embers.
- **Escalation for all 12 weapons** — Laser charge 1.4 → 1.1 → 0.8 → 0.45 s with double/triple beams; Sword +2 dmg/+8% blade per hit; Dagger speed blender; Hammer wall slams 1.8× → 2.4× → 3.2× with shockwaves; Vampire lifesteal 25% → 45% → 65%; Clone faster low-HP splits; Shield stored charge → counter shockwave → reflected projectiles; Poison faster stacks/spread; Boomerang +1 glaive every 4 hits; Bow 1 → 2 → 3 → 5 arrow volleys; Magnet faster pulses + velocity-stealing lightning; Wildcard random weapon every 5 s with a permanent swap bonus.
- **Overdrive + 1-HP Last Stand** — below 50% → 25% → 10% HP every fighter gains up to +75% attack speed / +60% damage and crit hit-heal (+4 → +10 HP, 2.4 s lock). The first lethal-looking hit per match can trigger **LAST STAND**: HP is set to 1, a 0.35 s slow-mo flash + knockback shockwave fires, and 4 s of peak Overdrive runs with crit hit-heal on every clean hit. The HUD shows gold `LAST STAND` and red `OVERDRIVE` chips under the HP bars.
- **Balance** — `npm run balance` (6600 matches) gates: every fighter 35–65%, average fight 35–60 s, 0 stalemates, determinism, and reports the unrigged 1-HP clutch/comeback win rate (target 10–25%). Latest report: [`exports/balance_report.md`](exports/balance_report.md).
- **UI** — Live Matchup Preview Card at the top of Sandbox (animated 2.5D portraits, Name/Title/Rank, Base Power, Escalation, Low-HP Overdrive, HP/Speed/Scaling badges), A/B slot tabs, a 2-column Fighter Card Grid with full (never truncated) names, real weapon SVG emblems on Home, Sandbox, Leaderboard, Builder and the intro/outro cards, Roster strip on Home, champion banner + confetti in the KO slow-mo, and a single-row `QUIT / PAUSE / DROP CRATE / SOUND` control bar that fits down to 360 px.
- **Audio** — upgraded WebAudio synth recipes + real Kenney Impact layers for metallic clashes/parries, hammer bass, laser zap, vampire drain chime, ascending combo pitch, Last Stand heartbeat/bass-drop, accelerating Overtime tension pulse; offline soundtrack RMS-normalised and muxed with `loudnorm=I=-16`.
- **QA routes** — `?mode=assetsheet` renders the 1920×1080 asset quality-gate sheet (`exports/asset_sheet_preview.png`); director mode accepts `&ff=<seconds>&pause=1[&qa=1]` to jump to a deterministic timeline frame for screenshots.
- **Screenshots** — `exports/v2_screens/` at 412×915 and 1080×1920: home, sandbox (preview card, grid, bottom), intro, mid-fight, 1-HP Last Stand, Overdrive comeback, champion KO and leaderboard outro, plus 360×800 checks.

---

## Quick start

```bash
npm ci                 # Node >= 20
npm run dev            # Vite dev server (interactive game + director mode preview)
npm run typecheck      # tsc --noEmit (strict, noUnusedLocals/Parameters)
npm run build          # production bundle → dist/ (copies data/*.json → dist/data)
npm run balance        # 50x headless balance sim → exports/balance_report.{md,json}
npm run export:short -- --a=sword --b=clone --chaos=shrinking_lava --seed=1742 --keyframes
npm run export:batch -- --count=10         # ranked queue batch → exports/<a>_vs_<b>_<chaos>_s<seed>.mp4 + scripts
```

`npm run export:*` runs `npm run build` first, serves `dist/` from a local one-shot HTTP server, drives headless Chromium with Playwright, and muxes frames + synthesized SFX with FFmpeg. Set `FFMPEG_PATH` if `ffmpeg` is not on `PATH` (the exporter also checks `/opt/freebuff/ffmpeg/bin/ffmpeg`, `/usr/local/bin/ffmpeg`, `/usr/bin/ffmpeg`). First run needs `npx playwright install chromium` (or `chromium-headless-shell`) and network access to Google Fonts.

### Export CLI options

| Flag | Meaning |
|------|---------|
| `--a=<id> --b=<id>` | Fighters (`sword dagger hammer bow clone shield boomerang laser magnet poison vampire wildcard` + custom ids) |
| `--chaos=<rule>` | `standard`, `speed_doubles`, `shrinking_lava`, `boss_vs_minis`, `weapon_swap`, `ricochet_madness` |
| `--arena=<theme>` | Optional arena override (`wood`, `stone`, `lava`, `ice`); defaults from the chaos rule |
| `--seed=<n>` | Deterministic match seed |
| `--name=<label>` | Output basename (default `sample_<a>_vs_<b>`) |
| `--keyframes` | Also write `exports/keyframes/{intro_card,fight_30s_drop,outro_leaderboard}.png` |
| `--batch --count=N` | Ranked-queue batch; chaos rotates through all 6 rules, every 3rd/4th slot prefers a Fan Fighter from `data/custom_fighters.json` (else `wildcard`) |
| `--start-index=K` `--start-seed=S` `--save-leaderboard` `--summary=<file>` | Batch rotation offset, seed base (default 7000), persist evolved ladder back to `data/leaderboard.json`, custom summary filename |
| `--crf=<n> --preset=<p>` | libx264 settings (default `18`, `veryfast`) |
| `--frames=png\|jpeg` | Frame transport. Single runs default to lossless PNG; batch defaults to JPEG q=0.95 (≈2× faster capture, visually transparent after H.264). Pass `--frames=jpeg` explicitly for fast single exports (keyframes are then written as `.jpg`) |

Each export writes the MP4 (H.264 yuv420p 60 fps + AAC 192 kbps 48 kHz stereo with `loudnorm=I=-16:TP=-1.5:LRA=11`, `+faststart`), `<name>_script.txt` (Chatterbox-TTS-ready voiceover script synced to actual match timestamps), `<name>_script.json`, and an export meta JSON. Batch runs write `exports/batch_summary.json`.

> **Bare Linux containers:** Chromium needs system libs (`libglib-2.0`, `libnss3`, …) and a fontconfig file. If `/etc/fonts/fonts.conf` is missing, point `FONTCONFIG_FILE` at a `fonts.conf` that includes `fonts-dejavu-core`, otherwise Canvas glyph fallback aborts Chromium with `SkFontMgr_FontConfigInterface ... Not implemented`. The exporter prints a hint when it detects this.

---

## Game modes (web + Android)

- **Home** — choose **Quick Match**, **Sandbox**, **Ranked Ladder** or **Fighter Builder**.
- **Quick Match** — pick any two starters (or custom fighters), a chaos rule, seed, arena and speed; live HUD with HP bars, pills, banners, crate timer, KO slow-mo, result modal with win-probability, and copy/download of the generated match script.
- **Sandbox** — spawn any fighter, drop the Mystery Power Crate on demand (`DROP CRATE`), pause/resume, sound toggle, debug safe-zone overlay.
- **Leaderboard** — persistent Elo-style ladder (localStorage) seeded from `data/leaderboard.json`; winner +26 RP, loser −20 RP, streak flames, rank changes, reset option.
- **Fighter Builder** — create custom fighters (name, color, archetype, power hook, HP/damage/speed/reach), stored in `localStorage` and exportable as `custom_fighters.json` entries for batch runs (Fan Fighter slots).
- **Directed Shorts mode** — `?mode=director&a=&b=&chaos=&seed=&arena=` runs the exact Director timeline used by the exporter, with native share/copy of the script at the end. `?mode=director&export=1` hides the DOM and exposes `window.__arenaExport`.

### Monetization stub (`src/monetization/adService.ts`)

No ad SDK is bundled. `adService.showRewarded('unlock_chaos' | 'unlock_slot')` simulates a 1.5 s rewarded modal and unlocks 3 extra sandbox chaos rules (`boss_vs_minis`, `weapon_swap`, `ricochet_madness`) and extra custom-fighter slots (2 → 8). Swap the single `simulate()` function for AdMob / H5 Games Ads when wiring real ads. A non-intrusive leaderboard banner placeholder slot exists in the UI.

---

## Architecture

```
data/                      leaderboard.json seed, custom_fighters.json (fan entries for batch)
docs/specs/                the five product spec files (00–04)
index.html                 fonts (Lilita One, Space Grotesk, JetBrains Mono) + app mount
scripts/
  balance_sim.ts           headless 50x balance harness (round robin 100/pairing + chaos audit + law audit + determinism)
  export_short.mjs         Playwright + FFmpeg deterministic exporter (single + batch)
src/
  config/                  layout/safe zones (1080×1920), palette, typography
  physics/
    engine.ts              60 Hz deterministic engine: no friction, restitution 1, speed clamp 260–980,
                           anti-vertical guard |vx|<95 → ±110 px/s, pushApart, crate pickup, hazards, walls
    escalation.ts          30s Mystery Power Crate + 55s Sudden Death (walls −6 px/s, +50% damage / 10s)
    rng.ts                 seeded RNG + easing helpers
  fighters/                12 starter definitions, 6 chaos rules, registry, custom fighter builder, types
  audio/                   procedural SFX synth (`sfxSynth.ts`) + timeline-cued engine (`sfxEngine.ts`) → offline WAV
  render25d/
    arenas.ts              cached tabletop backgrounds (wood / stone / lava / ice), hazards, closing walls
    spriteStack.ts         7-layer 2.5D pucks, emblems, weapons, projectiles, pillars, crate
    juice.ts               hit flashes, sparks, shards, screen shake, floating numbers, slow-mo, zoom cues
    camera.ts              tracking camera (intro 1.45×, fight 1.0×, micro-zoom 1.12×, KO 1.12×, clamped)
    physicsCards.ts        gravity/rotation rigid pieces: fan comment cards + detaching headline words
    worldRenderer.ts       layered render pass
    text.ts / camera helpers
  director/
    timeline.ts            Director: intro 4.0s → deterministic fight → KO slow-mo 1.2s → outro 6.5s
    hudOverlays.ts         intro cards + VS, HP/pill/crate timer HUD, banners, KO stamp, leaderboard outro, comment bait
    scriptGenerator.ts     Chatterbox-ready script (plain + JSON) from actual match facts
  state/leaderboard.ts     RP model (+26/−20), ranking, persistence
  app/
    App.ts                 DOM menus, interactive match loop, sandbox, builder, leaderboard
    exportSession.ts       window.__arenaExport API for the exporter (stepAndCapture / audioWavBase64 / skipTo QA)
  monetization/adService.ts rewarded-ad stub
  main.ts                  boot: web app / director / export session, Capacitor status bar + back button
android/                   Capacitor Android project (portrait-locked WebView shell)
capacitor.config.ts        appId com.arenachaos.app, webDir dist
.github/workflows/         ci.yml (typecheck · build · balance) + deploy-pages.yml (GitHub Pages)
```

### Determinism

- Fixed 60 Hz step (`DT = 1/60`) with a seeded PRNG; no `Math.random` in the simulation, rendering or director cues.
- The Director produces exactly one timeline frame per `stepFrame(DT)` and the exporter calls `stepAndCapture()` once per frame, so the headless video and the interactive director are frame-identical.
- Hitstop pauses engine time but never drops frames; the wall-time fight lasts `engineDuration + hitstop` (about 2–3 s longer than the in-match clock).
- Audio is rendered offline from the same SFX cue log (`audioWavBase64`) and muxed after the video pass.
- `npm run balance` re-runs seeded matches twice and checks summary equality (see Determinism section in `exports/balance_report.md`).

### Shorts Director timeline (File 03)

| Time | Beat |
|------|------|
| 0.0–4.0 s | Intro: "CHOOSE WHO WILL WIN" spring-pops, chaos pill, challenger cards with rank / hook / power line / emblem, VS badge, countdown "PICK NOW! 1…" and camera push-in |
| 4.0 s → KO | Live fight at 1.0× with HUD, pills, banners (first hit, crate, sudden death, chaos events), physics float text, micro zooms. Crate at engine 30 s, sudden death at engine 55 s |
| KO + 0.0–1.2 s | 0.35× slow-mo shatter into 11 tumbling fragments, flash, shake, **WINNER!** starburst stamp with winner plate + streak |
| Outro 0.0–6.5 s | "LEADERBOARD" header + top-5 panel with reorder animation and `+RANK UP` badge, "STILL IN THE ARENA" roster strip, "NEXT FIGHT" strip, then comment-bait banner (`WANT YOUR FIGHTER NEXT?` / `COMMENT: NAME + 1 POWER` whose words tear off and fall off the bottom edge, while 4 fan comment cards tumble and settle behind it) |

Safe zones respected: right 14% and bottom 22% stay free of critical text and numbers.

---

## Balance (50x harness)

`npm run balance` → full report in [`exports/balance_report.md`](exports/balance_report.md) / `.json`.

- Round robin: 12 × 11 × 100 = **6,600 standard matches** at seed 12345.
- Win rates all inside 35–65%: SHIELD 59.1 · WILDCARD 57.9 · LASER 57.3 · BOW 52.8 · BOOMERANG 51.9 · MAGNET 50.7 · CLONE 48.5 · DAGGER 47.7 · HAMMER 45.3 · POISON 45.1 · VAMPIRE 45.1 · SWORD 38.5.
- Avg duration **39.7 s** (min 15.2 s, max 86.7 s, target 35–60 s); overtime (30 s drop) 88.7%; sudden death 8.9%; **0 stalemates / timeouts**.
- **V2 comeback metrics (unrigged):** 1-HP LAST STAND triggered in 57.2% of matches; **1-HP clutch/comeback wins 13.5%** (target 10–25%, 23.6% of Last Stands convert); winner dipped ≤15% HP at some point in 60.4% of matches; sub-15% → ≥40% HP recovery 3.3%.
- Chaos audit: 96 matches × each of the 6 chaos rules, 0 stalemates.
- Anti-catch law audit (36 matches, 91,352 frames): speed always inside 260–980 px/s, max overlap after pushApart 0.00 px, max wall-breach 0.00 px, 0 violations.
- Determinism: 6 seeds across all chaos rules re-run identically (PASS).

---

## Android (Capacitor)

`android/` contains the Capacitor project generated from `capacitor.config.ts` (`appId com.arenachaos.app`, `webDir dist`, portrait orientation locked in `AndroidManifest.xml`, immersive dark status bar). After web changes run:

```bash
npm run cap:sync        # build + cap sync android
npx cap open android    # requires Android Studio / Android SDK
```

The web layer calls `@capacitor/status-bar` and `@capacitor/app` (hardware back closes modals) only when running natively, so the browser build is unaffected.

**Not verified on device:** no Android SDK / emulator was available in the build environment, so the Android project was generated and synced but no APK was compiled or installed.

---

## Design notes & limitations

- **Reference video:** the real reference clip (`1g0oWJHtUTURg8e3mWmfhGllvUs3z4saD`, 1080×1920 @ 60 fps, 23.4 s) was downloaded and frame-sampled. Findings (stacked-slice 2.5D depth, tabletop palette, pop-in overshoot, camera zoom reveals, physics UI cards) are documented in [`docs/VISUAL_RESEARCH.md`](docs/VISUAL_RESEARCH.md); the V2 renderer, UI and asset sheet follow them.
- **Custom Fighter Builder** maps custom powers onto the six tuned power families (melee / shooter / area / swarm / support / chaos) so custom fighters inherit balanced engine behaviour without new physics code.
- **Batch runs** evolve the ladder in memory across the batch (each video's leaderboard reflects all earlier matches in that run). `--save-leaderboard` is opt-in so the committed seed ladder stays canonical.
- **Audio** is WebAudio-synthesized SFX layered with 12 real Kenney Impact Sound samples (CC0, inlined into `src/audio/sampleBank.ts`); there is no music track and no generated voiceover — scripts are written for Chatterbox TTS but TTS itself is not called.
- **Ads** are a functional stub only (see `adService.ts`); no ad SDK or ads.txt is bundled.
