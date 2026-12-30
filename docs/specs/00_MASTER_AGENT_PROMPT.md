# MASTER AGENT KICKOFF PROMPT — HYBRID 2.5D ARENA + CHAOS SHORTS ENGINE

You are building **ARENA CHAOS**, a deterministic, physics-driven **2.5D top-down auto-battler game & automated YouTube Shorts / Instagram Reels video generator** built in **TypeScript + Vite + HTML5 Canvas (2.5D Sprite-Stacked Engine) + Capacitor (Android-ready)** inside the standalone GitHub repository **`rj36542-create/Fighting`**.

## STRICT ENGINEERING & EXECUTION RULES
1. **Do NOT cram everything into one file.** Follow the modular architecture split across these 5 specification files:
   - `00_MASTER_AGENT_PROMPT.md` (This file — repo setup, folder structure, build order)
   - `01_VISUAL_STYLE_AND_FONTS.md` (Google Drive reference inspection, 2.5D tabletop diorama aesthetic, Reddit-proven typography/fonts, game juice, and audio)
   - `02_PHYSICS_FIGHTERS_AND_CHAOS.md` (Deterministic `1/60s` physics engine, anti-stalemate math, 12 starter fighters, 6 Chaos Rules, 30-second Escalation Drop, and 50x headless win-rate balancer)
   - `03_SHORTS_SCRIPTING_AND_DIRECTOR.md` (Automated Shorts Director Mode: 4s `CHOOSE WHO WILL WIN` intro, unscripted fight overlay HUD, knockout shatter, live Leaderboard + Remaining Roster + Next Fight + Comment Bait outro, and auto-generated Chatterbox TTS voiceover script)
   - `04_EXPORT_PIPELINE_AND_DEPLOY.md` (Zero-lag deterministic `1080x1920 @ 60fps` MP4 export via headless Chrome + FFmpeg, persistent `leaderboard.json` + Wildcard Fan Fighter JSON loader, and GitHub Pages / Android Capacitor setup)
2. **MANDATORY REFERENCE VIDEO CHECK FIRST:**
   - Before writing any rendering or UI code, inspect the reference video inside Google Drive folder **`Shorts`** (the top-down 2.5D pixel/toy road & bushes video with falling physics-driven comment cards and snappy zoom reveals). Extract its tactile 2.5D shadow depth, spring pop-in animation curves, and physics-falling text mechanics.
3. **Build Order (Execute Phase by Phase — Verify Each Before Moving On):**
   - **Phase 1:** Scaffold clean TypeScript + Vite repo (`src/physics/`, `src/render25d/`, `src/fighters/`, `src/director/`, `src/ui/`, `scripts/`), load Google Fonts, and lock the `1080x1920` (9:16) viewport + interactive Play/Sandbox mode + Shorts Director Mode toggle.
   - **Phase 2:** Implement deterministic seeded physics (`1/60s` fixed timestep) with all 4 anti-catch guards + 12 distinct fighters + 6 Chaos Rules + the **30-Second Mid-Fight Mystery Power Drop** + `50x` headless balance runner (`npm run balance`).
   - **Phase 3:** Build the 2.5D sprite-stacked renderer, tabletop diorama arenas, hitstop, screen shake, floating stat counters, and procedural WebAudio/SFX system (with pitch variation).
   - **Phase 4:** Build **Shorts Director Mode** (Intro -> Live Fight -> Outro Leaderboard/Next Fight/Comment Hook) + automatic per-match voiceover script generator (`match_script.txt` / `.json` ready for Chatterbox TTS cloning).
   - **Phase 5:** Wire deterministic `1080x1920 @ 60fps` MP4 export (`npm run export:short -- --fighterA=sword --fighterB=clone --chaos=shrinking_arena`) + verify zero dropped frames, zero frozen physics, and clean mobile touch UI.

## REQUIRED REPOSITORY FOLDER STRUCTURE (`rj36542-create/Fighting`)
- `data/leaderboard.json` — Persistent ranks, wins, losses, streaks, remaining roster
- `data/custom_fighters.json` — Easy JSON slot for viewer-requested Fan Fighters
- `src/config/palette.ts` — Locked tactile tabletop & UI colors
- `src/config/typography.ts` — Font pairings & kinetic text styles
- `src/physics/rng.ts` — Deterministic Mulberry32 seeded PRNG
- `src/physics/engine.ts` — Fixed 1/60s timestep, elastic bounces, energy clamps
- `src/physics/escalation.ts` — 30s Mystery Power Drop + 55s Sudden Death rules
- `src/fighters/types.ts` — Fighter & Weapon interfaces
- `src/fighters/registry.ts` — 12 balanced starter fighters + custom JSON loader
- `src/fighters/chaosRules.ts` — 6 Hybrid Chaos modifiers
- `src/render25d/spriteStack.ts` — 2.5D layered depth + contact shadow renderer
- `src/render25d/arenas.ts` — Textured tabletop arenas (Wood, Stone, Lava, Ice)
- `src/render25d/juice.ts` — Hitstop, squash/stretch, screen shake, shatter debris
- `src/render25d/physicsCards.ts` — 2D rigid-body falling comment cards & breaking text
- `src/director/timeline.ts` — Auto-states: INTRO (4s) -> FIGHT (uncapped) -> OUTRO
- `src/director/hudOverlays.ts` — "CHOOSE WHO WILL WIN", live stat pills, leaderboard
- `src/director/scriptGenerator.ts` — Generates ready-to-record Chatterbox TTS script per match
- `src/audio/sfxEngine.ts` — Pitch-varied clinks, power-ups, shatters, bell, crowd
- `scripts/balance_sim.ts` — Runs 100 headless matches per fighter at 50x speed
- `scripts/export_short.mjs` — Deterministic 1080x1920 @ 60fps capture -> FFmpeg MP4
- `package.json` — Scripts, dependencies, and Capacitor Android config
