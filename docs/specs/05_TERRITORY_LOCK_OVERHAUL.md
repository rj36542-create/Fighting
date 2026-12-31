# 05 — FULL GAMEPLAY, ANIMATION & ASSET OVERHAUL — TERRITORY-LOCK BATTLE ENGINE

Saved copy of the operator prompt so it survives context compaction.

**STRICT WORKSPACE ISOLATION:** Work ONLY inside the `Fighting` repository (`https://github.com/rj36542-create/Fighting`, `main` branch). Do NOT touch, edit, or read any Math Mastery app folders.

---

## WHY THE CURRENT BUILD FEELS BAD (ROOT CAUSES TO RIP OUT IMMEDIATELY)

1. **No Real Unique Powers — Just Generic Pinwheel Blobs:** every fighter only has a `SPD` stat and a generic `5s x2 (2x→128x)` timer that spawns 16 identical orbiting weapons in a giant circle (plus a HUD bug `NEXT DOUBLE: Infinitys → 32x`). Sixteen spinning hammers and sixteen spinning scythes play the same.
2. **Walking-Paint Ruins Tension:** fighters walk freely across enemy tiles and paint under their feet.
3. **Zero Attack Animations & Ugly Character Sprites:** tiny pill-shaped robot icons in the Sandbox, unreadable circular blobs in fights. No real striking animations.
4. **CI Balance Checker Sabotaging Fun:** `scripts/balance_sim.ts` enforces win-rate/duration failure gates (`35–65%`, `25–55s`), pushing earlier edits to nerf powers and add anti-stalemate hacks.

---

## PART 1 — CORE ENGINE REBUILD: STRICT TERRITORY-LOCK ARENA (1v1 & 1v1v1)

1. **Strict Territory Lock (Own Tiles Only):**
   - Fighter A can ONLY move inside Color A tiles. Fighter B only inside Color B tiles. Support **1v1v1 3-way battles** on a 3-color split board.
   - **Enemy tiles act as solid walls.** Moving inside own territory NEVER paints tiles — only a clean geometric neon bounce-trail.
   - **Capture:** when a fighter collides with the enemy border, it **elastically bounces back into its own territory** AND executes its **unique animated border-breaking attack** (or launches summons/projectiles that cross the border) to flip enemy tiles and push the frontline.
   - **Natural Win Condition (zero artificial stalemate rules):** territory physically shrinks until cornered. At **0 tiles** (or 100% conquered) it shatters cleanly and the match ends. Remove ALL anti-stalemate hacks, forced magnet-hugging/kissing steering, and 1-frame board wipes.
2. **Crisp High-Contrast Grid + Glowing White Frontline:** sleek dark toned hexagonal grid (or crisp beveled dark tile grid), rich luminous faction colors (deep crimson, cobalt cyan, molten gold, toxic emerald, royal magenta), sharp glowing white contour border tracing the exact frontline. Tile flip = snappy `130ms` pop-flip + shockwave ripple.
3. **Delete Generic `SPD` & `5s ×2` Timer Completely:** remove `SPD` pills from fighter cards and the broken `NEXT DOUBLE: Infinitys → 32x` banner. Replace with each fighter's **true mathematical scaling rule** on the Sandbox card and a **unique live stat counter** at the top of the fight HUD (`SLAMS ×4`, `BATS 14`, `CLONES 16`, `BEAMS 5`, `VIRUS 28`, `ARROWS 9`) plus live tile counts (`CELLS` / `%`) and a clean territory bar.

---

## PART 2 — ALL 12 FIGHTERS: UNIQUE MATHEMATICAL POWERS & ACTION-DRIVEN 60 FPS ANIMATIONS

CRITICAL RULE: **NEVER turn any fighter into a 16-weapon spinning flower blob.** Every fighter executes a distinct, unmistakable 60 FPS action animation when striking the border or triggering its power, and escalates cleanly.

| Fighter | Unique Math Scaling | Real Action Animation | Live HUD Stat |
|---|---|---|---|
| **HAMMER** (`TITAN CRUSHER`) | Every 3 border slams doubles slam power (`1×1 → 3×3 → 5×5 → 7×7` + multi-slam combo; Tier 3+ double/triple sequential slams) | Raises/winds up the warhammer and SLAMS IT DOWN on the impact point: 35 ms impact freeze, micro screen-shake, molten orange-gold ground cracks, expanding circular shockwave ring; hotter/larger at higher tiers, twin ghost-hammers at double-strike | `SLAM ×4` |
| **VAMPIRE** (`BLOOD SCYTHE`) | Every 3 border slashes spawns 1 Blood Bat; every 6 tiles bitten by bats spawns +1 new Bat (exponential snowball, pooled for locked 60 FPS) | Fast curved crimson scythe-slash swipe with glowing red smear arc across the border + animated flapping crimson Blood Bats flying over the locked border into enemy land, dive-biting tiles into dark-red pockets and firing tiny blood-orbs back | `BATS 12` |
| **SWORD** (`CRIMSON BLADE`) | Every 2 border hits increases cleave depth (`2 → 3 → 4 → 6 → 8` tiles deep) | Lunges into the border and sweeps a broadsword slash with a bright red-white crescent smear arc that slices a clean straight trench into enemy territory | `CLEAVE 6` |
| **LASER** (`PRISM RAIL-CANNON`) | Piercing prism beam every 2 border hits; every 3 hits adds +1 parallel/angled beam (4+ beams ricochet off the far wall back through enemy land) | Turret rotates toward enemy territory, fast glowing charge ring, recoils with white muzzle flash, fires thick multi-layered neon magenta-white plasma beams with sizzling sparks on flipped tiles | `BEAMS 5` |
| **CLONE** (`MITOSIS ORB`) | Every 5 border hits active clones physically split (`1 → 2 → 4 → 8 → 16 → 24` pooled cap), each bouncing independently inside friendly territory and breaking enemy border tiles on contact | Smooth elastic jelly-stretch cell division animation, bright cyan pop ring, crisp geometric bounce trails | `CLONES 16` |
| **SHIELD** (`AEGIS PHALANX`) | Tiles captured by Shield gain 2-hit Armor (enemies must hit twice to flip); every 4 border hits unleashes a wide Phalanx Bulldozer Wave | Slams forward with metallic gong flash, projects a wide glowing cyan hexagonal energy wall that shoves across the border; armored friendly tiles show a subtle glowing blue hex-rune rim | `ARMOR 42` |
| **POISON** (`VENOM FANG`) | Border hits infect enemy tiles; infected tiles spread like a virus to adjacent enemy tiles every `1.2s`; every 3 border hits accelerates contagion tick speed and spread radius | Twin venom fangs snap across the border splashing glowing emerald droplets; infected tiles bubble/pulse bright neon-green as contagion creeps organically | `VIRUS 24` |
| **BOW** (`VOLLEY ARCHER`) | Wall or border bounce fires a fan volley of arrows; every 3 bounces adds +1 arrow per volley (`1 → 2 → 3 → 5 → 8 → 12`) | Bowstring pulls back with a glowing golden energy arrow, snaps forward with recoil, launches streaking golden arrows that pierce enemy tiles with spark bursts | `ARROWS 7` |
| **BOOMERANG** (`ORBIT CUTTER`) | Launches spinning crescent glaives outside its territory that curve deep into enemy land and return; every 3 caught glaives adds +1 active glaive (`1 → 2 → 3 → 4 → 6`) | Fighter twists and flings spinning golden crescent glaives with smooth glowing curved ribbon trails slicing enemy tiles outbound and returning, snappy catch flash | `GLAIVES 4` |
| **DAGGER** (`NEON TWIN`) | Every border hit increases flurry strike count (`2 → 3 → 5 → 8` rapid edge stabs) and slightly ramps bounce speed | Brief neon-cyan speed afterimages and a blistering `0.2s` burst of crisscrossing twin-blade mini-slashes with sharp white-cyan sparks along the frontline | `FLURRY ×6` |
| **MAGNET** (`GRAVITY CORE`) | Every border hit emits a magnetic pulse ripping enemy tiles inward (+2 tiles per 3 hits); enemy projectiles/summons in the pulse field are hijacked, flip electric blue and attack their original owner | U-shaped coil magnet crackles with jagged blue-and-red lightning arcs that yank tiles and zapped projectiles across the border | `HIJACK 9` |
| **WILDCARD** (`CHAOS SHIFTER`) | Every 5 seconds rolls a new fighter identity and executes that fighter's actual border-breaking power, math scaling and attack animation (keeping active summons/viruses on the board) | Iridescent prism star-dice spins and flashes with a holographic morph ring showing its active weapon silhouette and updating its HUD counter (`MODE: HAMMER`, `MODE: BATS`, ...) | `MODE: BATS` |

---

## PART 3 — REAL 2.5D ASSETS & SANDBOX SHOWCASE POLISH

- High-craft 2.5D armored tokens + separate animated weapon sprites matching the 2.5D reference sheets (beveled metallic rims, crisp drop shadows, bold weapon silhouettes):
  - Either crop/alpha-extract the 12 tokens from the reference sheets for UI/token bases AND build matching standalone multi-layer SVG/PNG weapon sprites (`public/assets/fighters/*.png|svg`, `public/assets/weapons/*.png|svg`, `public/assets/projectiles/*.png|svg`), OR combine styled **game-icons.net (CC BY 3.0)** / **Kenney.nl (CC0)** vector & SFX packs with metallic gradients, specular highlights and dark crisp outlines (log CC-BY attributions in `CREDITS.md`).
  - Pre-cache every sprite into offscreen canvases at boot so rendering stays locked at **60 FPS** on Android and `1080×1920` Shorts exports.
- **Sandbox Cards:** crisp 2.5D token + weapon art, full name, 1-line exact mathematical power (`SLAMS DOUBLE EVERY 3 HITS` / `+1 BLOOD BAT EVERY 3 HITS`), animated mini-preview or clear role tag — zero `SPD` tags and zero `2x→128x` copy.
- **Shorts Fight UI & Outro:** zero clutter/buttons over the arena, delete all `CLASH!`/`+56` text spam, fix any blank Leaderboard flash before Save/Export, hold cleanly on the final 100% takeover before transitioning.
- **Punchy Audio:** distinct impact sounds per weapon (heavy bass hammer thud, crisp sword slash, laser zap, bat screech/swoosh, shield metallic clang, bubbling poison tick) with subtle pitch variation.

---

## PART 4 — FIX CI SO IT STOPS SABOTAGING GAMEPLAY + RUN ANDROID BUILD

1. **Make `balance_sim.ts` Advisory Only in CI:**
   - CI strictly fails ONLY on: TypeScript errors (`tsc --noEmit`), Vite production build failures, runtime crashes, `NaN` physics values, or out-of-bounds leaks.
   - Win rates, average duration and unfinished-cap counts are printed as **informational telemetry ONLY** — never fail CI over win-rate percentages.
2. **Visual Quality Verification Before Pushing:**
   - Generate `exports/asset_sheet_preview.png` showing all 12 fighters' actual in-game loaded tokens + animated weapon effects side by side; confirm zero ugly pills/blobs remain.
   - Render a fresh `1080×1920 @ 60fps` sample video (`Hammer vs Vampire`); inspect keyframes for strict territory-lock, glowing white border, Hammer slam animation, Vampire scythe + flying bats, zero `Infinitys` HUD bugs, smooth 60 FPS motion.
3. **Push to `main` & Run the Android APK Build:**
   - Run `npx tsc --noEmit && npm run build`, sync Capacitor (`npx cap sync android`), commit, push to `https://github.com/rj36542-create/Fighting` (`main`).
   - Trigger and run the Android APK build (compile locally if SDK/Gradle exists OR trigger/verify `.github/workflows/android-apk.yml` until it succeeds).
   - Report: commit SHA, confirmation that GitHub Pages + CI + Android APK build succeeded (with exact APK artifact/workflow link), and visual verification results from `Hammer vs Vampire`.
