# 01 — VISUAL STYLE, REFERENCE VIDEO DIRECTION, FONTS & GAME JUICE

## 1. Reference Video Visual Direction (Google Drive -> `Shorts` Folder)
Inspect the reference clip in your **Google Drive `Shorts` folder** before styling anything. Replicate these exact visual pillars inside a **2.5D Tabletop Diorama Arena**:
- **Tactile 2.5D Depth (No Flat Circles):** Render every fighter orb/puck, rotating weapon, and arena obstacle using **6–8 stacked 2.5D offset layers** (`y - layerIndex * 2.5px`) with subtle top-edge highlights and a soft, grounded dark contact shadow (`rgba(15, 20, 30, 0.38)`) offset downward on the arena floor. Fighters must look like physical painted wooden/toy pucks sliding on a real miniature board.
- **Spring Pop-In Spawns:** Every UI banner, fighter unit, weapon, and 30-second mystery crate spawns with spring overshoot (`scale: 0.0 -> 1.18 -> 0.96 -> 1.0` over `14 frames`).
- **Physics-Driven Breaking Text & Cards:** Like the comment card at the end of the reference video where extra words detach and tumble downward with gravity, use lightweight 2D rigid-body gravity + rotation (`vy`, `angularVelocity`) for:
  - Knocked-out fighters shattering into 8–12 tumbling 2.5D fragments.
  - Sub-words detaching and falling off UI banners during punchlines.
- **Dynamic Director Camera:**
  - **Intro (`0:00–0:04`):** Zoomed tight (`1.45x`) onto the two fighters dropping into the center, then snapping smoothly back (`1.0x`) when the bell rings.
  - **Fight:** Subtle elastic camera tracking toward the midpoint of both fighters (`lerp 0.08`) + micro-zoom (`1.12x`) during 1-HP clutch moments or 30s Power Drops.

---

## 2. Best Fonts for 2.5D Shorts & Indie Games (Reddit-Proven Pairing)
Never use plain Arial, Roboto, or thin fonts—they vanish on small phone screens. Load these **3 Google Fonts** in `index.html` and lock them in `src/config/typography.ts`:
1. **Primary Display & Kinetic Captions — `Lilita One` (or `Titan One`):**
   - Chunky, rounded, heavy arcade/diorama display font with thick dark ink stroke (`6px–8px #141824`) and hard drop shadow (`0 5px 0 #141824`). Proven on `r/gamedev` & Shorts channels for instant 0.2-second mobile legibility.
   - Use for: **`CHOOSE WHO WILL WIN`**, **`VS`**, **`30s POWER DROP!`**, **`K.O.!`**, and **`LEADERBOARD`**.
2. **UI Cards, Powers & Leaderboard Rows — `Space Grotesk` (Bold `700`):**
   - Clean, punchy geometric indie-game font that reads crisply inside compact fighter stat cards and power descriptions without clutter.
3. **Live Scaling Numbers & Timers — `JetBrains Mono` (ExtraBold `800`):**
   - Tabular monospaced numbers so rapidly climbing stats (`DMG: 1 -> 2 -> 4 -> 8`, `SPD: 1.8x`, `00:34`) never jitter horizontally as digits change.

---

## 3. Mandatory "Game Juice" & Audio Polish (Fixes Reddit Catch #4)
- **Hitstop (Impact Freeze):** On every weapon hit, freeze physics movement for `3–5 frames` (`50–80ms`) while keeping screen shake and hit sparks active.
- **White Hit Flash:** Flash the damaged fighter pure `#FFFFFF` for `2 frames` on impact.
- **Squash & Stretch:** Compress fighter scale (`1.22 x 0.78`) along the collision normal for `6 frames` when bouncing off walls or clashing weapons.
- **Escalating Speed Trails:** Once a fighter's speed or damage scales past `1.5x`, emit color-matched afterimage ghosts behind them.
- **Non-Abrasive Layered SFX (`src/audio/sfxEngine.ts`):**
  - Randomize pitch (`±12%`) and low-pass filter sharp frequencies on every hit so rapid clashes sound crisp and crunchy—never harsh metallic ear-fatigue.
  - Distinct cues for: `card_drop_thud`, `bell_start`, `weapon_clash`, `flesh_hit_pop`, `scale_up_chime`, `mystery_crate_spawn`, `sudden_death_alarm`, `ko_shatter`, and `rank_up_fanfare`.
