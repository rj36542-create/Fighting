# ARENA CHAOS

**Deterministic 2.5D tabletop auto-battler + automated Shorts video engine.**

12 starters · 6 chaos rules · 60 Hz deterministic physics with zero stalemates · 50x headless balance harness · Shorts Director Mode (1080×1920 @ 60 fps, intro → live fight → KO → leaderboard/next-fight/comment-bait outro) · auto-generated voiceover scripts · batch exporter · Capacitor Android shell.

- **Live site (GitHub Pages):** https://rj36542-create.github.io/Fighting/
- **Repo:** https://github.com/rj36542-create/Fighting
- **Direct director URL:** `https://rj36542-create.github.io/Fighting/?mode=director&a=sword&b=clone&chaos=shrinking_lava&seed=1742`

![Intro card](exports/keyframes/intro_card.png)
![30s Mystery Power Drop](exports/keyframes/fight_30s_drop.png)
![Outro leaderboard](exports/keyframes/outro_leaderboard.png)

Sample match: [`exports/sample_sword_vs_clone.mp4`](exports/sample_sword_vs_clone.mp4) · script: [`exports/sample_sword_vs_clone_script.txt`](exports/sample_sword_vs_clone_script.txt)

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
| `--frames=png\|jpeg` | Frame transport. Single runs default to lossless PNG; batch defaults to JPEG q=0.95 (≈2× faster capture, visually transparent after H.264). Keyframe runs always use PNG |

Each export writes the MP4 (H.264 yuv420p 60 fps + AAC 192 kbps 48 kHz stereo, `+faststart`), `<name>_script.txt` (Chatterbox-TTS-ready voiceover script synced to actual match timestamps), `<name>_script.json`, and an export meta JSON. Batch runs write `exports/batch_summary.json`.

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
- Win rates all inside 35–65%: POISON 64.7 · WILDCARD 64.5 · SWORD 61.6 · VAMPIRE 56.4 · HAMMER 54.9 · DAGGER 45.2 · MAGNET 44.5 · BOW 42.7 · BOOMERANG 42.5 · CLONE 42.1 · SHIELD 41.2 · LASER 39.7.
- Avg duration 21.5 s (min 7.9, max 82.6); 30 s drop rate 7.6%; sudden death 0.5%; **0 stalemates / timeouts**.
- Chaos audit: 96 matches × each of the 6 chaos rules, 0 stalemates.
- Anti-catch law audit (36 matches, 51,369 frames): speed always inside 260–980 px/s, max overlap after pushApart 0.00 px, max wall-breach 0.00 px, 0 violations.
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

- **Reference video:** the Drive folder `Shorts/Refrence` (`1Enpp8mEaASRGCcY6AuX_lHfnvhZV-SX4`) is empty. The only similarly named file in Drive (`REFRENCE VIDEO`, `1jrk3rnzffQgjAw32wtsh0eyMKum8NosT`) is a "make a cartoon with Claude" tutorial, not the top-down toy-road auto-battler described in the spec. The visual style therefore follows the written spec (cream paper cut-outs, chunky ink outlines, Lilita One display type, tape, spring pop-ins, hard offset shadows) plus the tactile cut-out animation principles seen in that tutorial. If the intended reference is shared, palette/pose/layout details can be tuned to it.
- **Custom Fighter Builder** maps custom powers onto the six tuned power families (melee / shooter / area / swarm / support / chaos) so custom fighters inherit balanced engine behaviour without new physics code.
- **Batch runs** evolve the ladder in memory across the batch (each video's leaderboard reflects all earlier matches in that run). `--save-leaderboard` is opt-in so the committed seed ladder stays canonical.
- **Audio** is fully synthesized SFX (no music track, no voiceover generated); scripts are written for Chatterbox TTS but TTS itself is not called.
- **Ads** are a functional stub only (see `adService.ts`); no ad SDK or ads.txt is bundled.
