# 06 — COMPLETE MASTER SPEC: FINALE SHATTER, FINAL 3-2-1 HYPER-RUSH SLICE, FIGHTER BUFFS, VISUAL CLARITY & MULTI-FIGHTER ARENA (`rj36542-create/Fighting`)

**Target Repository:** `https://github.com/rj36542-create/Fighting` (`main` branch)
**Scope:** Work ONLY inside this repository. Do NOT touch any Math app files.
**Precedence:** This specification is **SUPERIOR TO `AGENTS.md`**. Whenever anything in `AGENTS.md` conflicts with this document, follow this document strictly.

---

## 0. ABSOLUTE LOCKS & NON-NEGOTIABLE GUARDRAILS (READ FIRST)
1. **DO NOT TOUCH THE CORE ARENA ART OR EXISTING COMBAT VFX (100/100 LOCKED):**
   - The current 4-pillar 2D paper-cutout arena tiles, unified `#1C1C18` ink outline weight (`src/theme/cutoutStyle.ts`), shared bottom-right `+4, +5` hard directional shadow vector, dark-edged white frontline, dark-slate locked fortress blocks, 14 weapon cutouts, and opaque vector combat animations (slashes, starbursts, shockwaves, shards) are **100/100 LOCKED**.
   - Every new animation you add in this pass (Knockout Shatter, Final `3-2-1` Loser Slice, Poison acid puddles, Wildcard roll badge, Bow darts, Boomerang blades) MUST match this exact same opaque `#1C1C18`-outlined 2D paper-cutout aesthetic—ZERO blurry raster smoke, ZERO translucent soft glows, ZERO mismatched styles.
2. **DO NOT CHANGE GLOBAL MATCH SPEED:**
   - Leave base/global fighter speed and global power-impact multipliers untouched in this pass. We are fixing individual lagging fighters (Sword, Dagger, Laser) without inflating already-cracked fighters (Vampire, Hammer, Magnet, Poison).
3. **DELETE THE 6-SECOND CLUTCH OVERDRIVE BAILOUT (AND DO NOT ADD "LAST BREATH"):**
   - Completely remove the 6-second low-tile (`<= 12%`) clutch overdrive bailout. It was triggering constantly right before the finish line and handing out cheap `COMEBACK KING` wins.
   - Do **NOT** add a "Last Breath" or "Final Strike" replacement. Matches should end in clean, earned Knockouts or our new decisive Final `3-2-1` Hyper-Rush Slice.
4. **PRESERVE ALL 60 FPS & CI SAFEGUARDS:**
   - Keep the fast single-blit scene cache, `0` `ctx.shadowBlur`, `0` `ctx.filter`, `0` active-combat hitstop freezes, `0` cosmetic tile-flip slap-pop overlays, removed recording, invisible bottom-right Pause button, **ZERO fighter power caps**, and **build-only CI** (`npx tsc --noEmit` + `npm run build`).

---

## 1. MANDATORY FIRECRAWL REDDIT RESEARCH (RUN BEFORE WRITING CODE)
Before editing any code, use **Firecrawl** to search Reddit (`r/gamedev`, `r/IndieDev`, `r/Unity2D`, `r/godot`) and cite the exact threads you read in your final report:
1. **Synced 2D Cutout Shatter & Slice-in-Half Finishers:**
   - Research how crisp 2D cutout / comic / vector games animate **character/weapon shattering into rigid polygonal pieces** and **clean diagonal slice-in-half finishers** (flash frame timing, separation velocity, angular spin, shadow detachment) so the new finale animations sync seamlessly with our existing 100/100 opaque vector combat animations.
2. **FPS-Safe High-Count 2D Projectile Readability on Mobile:**
   - Research how top-down 2D arena games keep small, numerous projectiles (**Bow arrows** and **Boomerang blades**) clearly readable on phone screens without creating visual clutter or dropping below 60 FPS.

---

## 2. NEW DECISIVE FINALE: KNOCKOUT SHATTER & FINAL `3-2-1` HYPER-RUSH SLICE
**Why this matters:** Right now, when a match ends, defeated fighters just stop moving—there is no sudden, visceral feeling that a fighter was actually destroyed. We are fixing both ending paths so every video ends on a punchy, unmistakable visual climax.

### A. True Knockout (`0` Tiles Remaining) — Physical Cutout Shatter
The exact frame a fighter's territory drops to `0` tiles:
1. **Do NOT just freeze or fade out the defeated weapon.**
2. **Shatter the Defeated Weapon Cutout:**
   - Trigger a brief `1-frame` crisp white-gold opaque flash + an opaque `#1C1C18`-outlined vector impact starburst directly on the defeated fighter.
   - Immediately replace the defeated weapon sprite with **5–7 rigid, hard-edged polygonal cutout shards** (tinted with the defeated fighter's palette + uniform `#1C1C18` ink outline + `#F4EEDB` cut-paper rim + hard bottom-right `+4, +5` offset shadow).
   - Launch the shards outward radially with snappy initial velocity, varied rotational spin, and quick deceleration so they scatter like broken cardstock pieces across the arena.
   - Pair with a crisp CC0 shatter/explosion SFX, then drop in the Winner striped-awning card cleanly.

### B. Final `3-2-1` Countdown (`FINAL COUNT`) — Hyper-Fast Rush + Clean Slice of the Loser
**Why this matters:** Freezing or stopping fighters during the final `3-2-1` countdown kills the excitement right at the climax. Instead, the final 3 seconds must feel like a frantic all-out sprint, ending in a razor-sharp execution slice of whoever couldn't win the board.
1. **Hyper-Fast Rush During `3 → 2 → 1` (DO NOT STOP FIGHTERS):**
   - During the final `3.0 seconds` of `FINAL COUNT`, keep combat **100% live and active** and crank all remaining fighters into a **blazing hyper-fast visual frenzy** (`~1.6×–1.8×` speed boost + rapid clashing across the remaining open tiles).
   - Drop the crisp cutout `3` → `2` → `1` countdown beats in sync with the frenzy so viewers feel the last-second race for tiles.
2. **The Decisive Execution Slice at `0`:**
   - The exact millisecond the countdown hits `0`, identify the **losing fighter(s)** (the fighter with fewer tiles who failed to take the board) and visibly **cut them in half**:
     - **0.00s – 0.14s (The Cut):** Flash a razor-sharp, opaque diagonal **cutout slash line** (`#FFFFFF` core + thick `#1C1C18` ink border + fighter-winner accent streak) straight across the losing fighter's body, paired with a crisp metallic/paper-slice CC0 SFX.
     - **0.14s – 0.65s (Split & Shatter):** Split the losing weapon cutout cleanly along that diagonal into **two severed halves** (using crisp offscreen/clipped halves with `#1C1C18` cut edges and hard shadows) that slide apart cleanly for `~250ms` and then burst into crisp cutout shards.
     - **0.65s+ (Victory):** Drop in the Winner striped-awning card cleanly over the victorious fighter.

---

## 3. 3-FIGHTER (`1.5×`) & 4-FIGHTER (`2.0×`) EXPANDING-THEN-SHRINKING ARENA
**Why this matters:** In 3-fighter and 4-fighter Custom Ranked matches, the standard `1v1` board (`18 × 26`) is too cramped—fighters have no room to build territories. However, if a giant arena stays zoomed out forever, everything looks tiny on a mobile phone. This opening expansion + gradual shrink solves both problems.

1. **Dynamic Grid Sizing & Smooth Opening Expansion:**
   - **Standard `1v1` (2 fighters):** Keep the exact existing `18 × 26` (`468` tiles) grid untouched.
   - **3 Fighters (`1.5×` Area):** Scale the grid dimensions cleanly to ~`1.5×` total playable area (e.g., `22 × 32` square tiles, keeping the exact `1:1` square tile aspect ratio).
   - **4 Fighters (`2.0×` Area):** Scale the grid dimensions cleanly to ~`2.0×` total playable area (e.g., `26 × 36` square tiles, keeping `1:1` square tiles).
   - **Opening Expansion Animation:** When a 3-fighter or 4-fighter match starts, briefly frame the camera at standard `1v1` scale, then **smoothly zoom out and expand the tabletop arena** to full `1.5×` / `2.0×` size (`~0.8s` eased zoom) as all 3 or 4 fighters drop onto their starting territories.
2. **Gradual Neutral Shrink Back Down to `1v1` Footprint:**
   - **First Shrink Wave:** At `t = 10s`, begin locking the outermost open ring inward. Each ring telegraphs cleanly for **`4.0 seconds`** before sealing into **neutral dark-slate fortress tiles** (do NOT award locked outer rings to the leading fighter—keeping them neutral prevents unfair leader snowballing).
   - **Ongoing Shrink Cadence:** Continue locking one outer ring inward every **`5.0 seconds`** (with its `4.0s` telegraph) while smoothly zooming the camera viewport back in so the active open arena fills the phone screen and tiles/fighters grow crisp and large again.
3. **Stop Locking Once at Standard `1v1` Size:**
   - The exact moment the remaining open playable area shrinks down to the standard `1v1` dimensions (`18 × 26`, roughly around `1:30–2:00`), **STOP locking walls completely**.
   - From that point on, no more walls close in—let the surviving fighters tear each other apart at full late-game intensity until a true Knockout Shatter or Final `3-2-1` Slice ends the match.

---

## 4. FIGHTER POWER-TIER BUFFS (ZERO NERFS) & VISUAL CLARITY UPGRADES
**Why this matters:** In live testing, **Vampire, Hammer, Magnet, and Poison** are already awesome, "cracked" powerhouses that snowball hard within seconds. We must **NOT nerf** any of them and must **NOT raise global power-impact**. Instead, we lift the lagging fighters up to their level and make unclear powers visually unmistakable.

### A. Buff the Lagging Tier (Zero Nerfs to Cracked Fighters)
- **Keep Untouched:** Vampire, Hammer, Magnet, and Poison stay un-nerfed.
- **Sword (Buff):** Increase Sword's per-hit cleave width and trench reach scaling so Sword scales into a terrifying mid-game threat that can trade blows with Vampire and Hammer.
- **Dagger (Buff):** Accelerate Dagger's shard-flurry scaling curve so Dagger ramps aggressively instead of stalling out after early hits.
- **Laser (Buff):** Magnet currently outpaces Laser early because Magnet hijacks high output. Accelerate Laser's early beam-width and ricochet scaling so Laser hits its cracked ceiling fast enough to go toe-to-toe with Magnet in the first 15 seconds.

### B. Make Poison & Wildcard Visually Unmistakable
- **Poison (Stop Looking Like Hammer):**
  - Right now, Poison feels like a Hammer impact blast and jumps weirdly from hit 1 to hit 2 without looking like poison.
  - **Visual Fix:** Render distinct, **hard-edged toxic green cutout acid puddles, popping vector acid bubbles, and visible creeping corrosion ticks** spreading across infected tiles (100% opaque `#1C1C18`-outlined cutout style, zero blurry smoke).
  - **Scaling Audit:** Inspect Poison's hit-1 → hit-2 capture logic so its territory spread reads clearly as authentic spreading corrosion rather than an accidental instant-chunk Hammer blast.
- **Wildcard (Show What Power Rolled):**
  - Viewers currently cannot tell what Wildcard's power is doing.
  - **Visual Fix:** Every time Wildcard triggers a chaos roll, pop a crisp, readable **mini cutout card/roulette icon badge** directly above Wildcard for `0.8s` (thick `#1C1C18` outline, cream card fill, bold icon/short label like `CRATER!`, `LASER!`, `VOLLEY!`, `CLONE!`) so viewers immediately see what it rolled.

### C. FPS-Safe Projectile Readability (`Bow` & `Boomerang`)
- **Bow:** Render Bow's arrows as **clearly visible, crisp small `#1C1C18`-outlined cutout darts** (high-contrast shaft + bright fletching tip) so every volley is unmistakably readable on a phone screen without hurting 60 FPS.
- **Boomerang:** Allow Boomerang's visible spinning blades to **scale slightly higher in visible count** using compact, crisp `#1C1C18`-outlined cutout silhouettes so its escalating power reads clearly on screen while staying locked at 60 FPS (respecting our pooled/merged projectile budget).

---

## 5. TOP BATTLE HUD & LEADERBOARD BUG FIXES
1. **Restore Fighter Power Hooks in the Top Battle HUD:**
   - Put each fighter's short, crisp power description (e.g., `CRIMSON CLEAVE`, `VOLLEY ARCHER`, `TOXIC CORROSION`) cleanly back into the Top Battle HUD so viewers immediately know what each fighter does throughout the fight.
   - Keep the **sliding circular tug-of-war ball** on the live percentage seam and keep static `1x POWER` removed (only swap to live boost badges like `2× SPEED!` when a real surge is active).
2. **Fix the Leaderboard `STILL IN THE ARENA` Count Bug (`38866.jpg`):**
   - Currently, even after 5 fighters have already fought and appear in the ranked standings (`Sword`, `Vampire`, `Boomerang`, `Magnet`, `Poison`), the `STILL IN THE ARENA` tray still says **`12 REMAINING`** and renders all 12 icons.
   - Filter out every fighter who has already played in the current season from `STILL IN THE ARENA`—updating both the rendered icon tray and the `X REMAINING` counter accurately (e.g., after 5 fighters play, show only the 7 unplayed icons and `7 REMAINING`).

---

## 6. VERIFICATION & GREEN ANDROID APK DELIVERY
1. Run `scripts/verify_cutout.mjs` and confirm all 4 visual pillars remain 🟢 PASS and core arena art/fight animations were NOT degraded.
2. Run headless verification confirming:
   - 6-second clutch overdrive is completely removed (0 false `COMEBACK KING` triggers).
   - Knockout Shatter and Final `3-2-1` Hyper-Rush + Loser Slice trigger cleanly.
   - 3-fighter (`1.5×`) and 4-fighter (`2.0×`) arenas expand smoothly, shrink neutrally back to `1v1` (`18×26`), and stop locking once at `1v1` size.
   - Sword, Dagger, and Laser show stronger mid-game scaling; Poison & Wildcard visuals are distinct; Bow darts & Boomerang blades are clearly visible at 60 FPS.
   - Leaderboard `STILL IN THE ARENA` count decrements accurately as fighters play.
   - All 60 FPS safeguards (`0` `shadowBlur`, `0` active hitstop, `0` tile-flip pop overlays, single-blit cache) remain intact.
3. Run `npx tsc --noEmit && npm run build && npx cap sync android`, verify Gradle `assembleDebug` passes via GitHub Actions, push all commits to `rj36542-create/Fighting` (`main`), wait for the green **Android APK** workflow, and reply with:
   - **Firecrawl Reddit Research Summary** (exact threads cited for cutout shatter/slice animations and FPS-safe Bow/Boomerang projectiles)
   - **Complete Changelog** covering every section above
   - **Commit SHA + green Android APK download link**.
