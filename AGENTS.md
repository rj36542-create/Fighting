# AGENTS.md — ARENA CHAOS MASTER ARCHITECTURE, GEOMETRIC MATH, 2.5D DEPTH & AUDIO SPEC

**CRITICAL SYSTEM INSTRUCTION FOR AI CODING AGENTS (CODEX / CLAUDE CODE):**
1. **Save & Persist:** Save this exact document as `AGENTS.md` in the root directory of `https://github.com/rj36542-create/Fighting` (`main` branch). Read it completely before every task and obey every rule without exception.
2. **Strict Isolation:** Work ONLY inside `rj36542-create/Fighting`. Never touch external directories or unrelated repositories.
3. **Zero Power Caps & Zero Balance Gating:**
   - **NO POWER CAPS:** Never clamp projectile counts, bounce counts, BFS wave rings, slam radius, cleave depth, clone swarms, or roll limits inside a match. Keep 60 FPS strictly via **object pooling** and **visual Mega/Alpha entity merging** past ~45 active screen entities while HUD numbers scale infinitely.
   - **NO BALANCE CI:** `.github/workflows/ci.yml` must strictly run ONLY `npx tsc --noEmit` and `npm run build`. Never write win-rate scripts or nerf fighters.
4. **Modular File Discipline:** Keep every TypeScript module focused and under ~450 lines (`src/sim/geometricMath.ts`, `src/render25d/depthRenderer.ts`, `src/render25d/weaponAnimator.ts`, `src/audio/crispSynthEngine.ts`, `src/ui/hudMotion.ts`, `src/export/nativeVideoExport.ts`).

---

## 1. OFFICIAL SOURCES, REFERENCE ASSETS & AGENT SKILLS
Use these exact official sources and assets—never invent broken placeholders:
- **Custom 2.5D Cel-Shaded Weapon Sprites (14 PNGs):**
  - **Source Folder:** `https://drive.google.com/drive/folders/1n2IGlyOcJZrUT-sm61y89Hse78vz_95Z`
  - **Files:** `hammer.png`, `sword.png`, `vampire.png`, `vampire_bat.png`, `laser.png`, `clone.png`, `shield.png`, `poison.png`, `bow.png`, `bow_arrow.png`, `boomerang.png`, `dagger.png`, `magnet.png`, `wildcard.png`.
  - **Asset Rule:** All 14 sprites MUST sit in `public/assets/weapons/` with **100% clean alpha transparency** (zero brown/wood background pixels), trimmed empty padding, normalized to `256×256` offscreen canvases at boot, and rendered as **standalone weapons** (zero circular coin/puck bases anywhere).
- **In-App 60 FPS UI Motion Graphics (`GSAP`):**
  - **Official Repo:** `https://github.com/greensock/gsap-skills` (`npx skills add greensock/gsap-skills` or `gsap` npm package).
  - Use GSAP spring/elastic timelines (`back.out(1.7)`, `expo.out`, `elastic.out(1, 0.4)`) for Intro VS slams, upper-edge 30s Chaos Surge stamps, Victory reveals, and Leaderboard climbs.
- **Visual Reference Standards (Reference Clips Provided by User):**
  - **Geometric Chain & Dark Contrast Reference (`@cacahasardeux`):** Deep dark low-contrast Voronoi territory cells + glowing pure-white frontline contour (`#FFFFFF` core + additive bloom) + straight-line geometric bounce trails + exact-count BFS shockwaves (`PEARL` dice) + autonomous swarms (`FOREST` clones).
  - **2.5D Depth & Cel-Shaded Weapon Reference (User's Custom Hammer/Sword/Scythe Pack):** Thick black ink outlines, extruded 2.5D bevel thickness, grounded directional drop shadows, and glowing internal energy cores.

---

## 2. HOW TO BUILD REAL GEOMETRIC CHAINS (EXACT MATH & DATA STRUCTURES)
**Why previous builds looked boring:** Flipping 30 tiles on the same frame (`for each cell -> cell.owner = id`) and drawing a translucent pink triangle or static circle is NOT a geometric chain—it is a flat 1-frame stamp.
You MUST implement `src/sim/geometricMath.ts` using a **time-staggered `TileFlipQueue`** and **4 exact mathematical algorithms**:

### A. Central `TileFlipQueue` (Time-Propagated Domino Execution)
- Data structure: `{ cellId: number, newOwner: FighterId, triggerAtMs: number, chainStep: number, glowColor: string }`.
- Every frame, pop all entries where `simTime >= triggerAtMs`:
  1. Flip `cell.owner = newOwner`.
  2. Trigger a `180ms` **2.5D tile-flip pop** (bright white-hot border flash + subtle scale elevation).
  3. Trigger a throttled **musical pitch-stepped pop** (`freq = baseFreq * Math.pow(2, Math.min(chainStep, 20) / 24)`) so chains literally sound like falling dominoes.

### B. Exact Geometric Chain Equations (All 12 Uncapped Powers)
1. **LASER — Wall-Reflecting Ray Chain (`+1 bounce` / `+1 beam` every 3 hits):**
   - **Math:** Spawn a moving ray-head at impact $\mathbf{p}_0$ with unit direction $\mathbf{d}$ and speed $v = 980\text{ px/s}$. Each substep $\Delta t$: $\mathbf{p}_{t+1} = \mathbf{p}_t + \mathbf{d} \cdot v \Delta t$.
   - **Wall Reflection:** When $x \le x_{\min}$ or $x \ge x_{\max}$, set $d_x = -d_x$ and push vertex $\mathbf{p}$ to `ray.vertices[]`. When $y \le y_{\min}$ or $y \ge y_{\max}$, set $d_y = -d_y$ and push vertex $\mathbf{p}$.
   - **Result:** Every enemy Voronoi cell entered by $\mathbf{p}_t$ flips immediately in real time while rendering an additive-glow (`lighter`) polyline across all bounce vertices.
2. **BOW — Symmetrical Angular Fan Rays (`+1 arrow` every 3 bounces):**
   - **Math:** Aim `bow.png` directly at the nearest enemy frontline normal $\theta_0$ (never sideways). Launch $N$ `bow_arrow.png` ray-comets across fan angles $\theta_i = \theta_0 + \left(i - \frac{N-1}{2}\right)\Delta\theta$ ($\Delta\theta = 9^\circ$), each piercing enemy cells and flipping every cell crossed (without painting solid wall-to-wall cut bridges).
3. **BOOMERANG — Circular Orbit + Tangent Vector Launch (`+1 orb` every 3 hits):**
   - **Math:** Maintain $N$ glowing mini-glaive orbs rotating around Boomerang at radius $R = 34\text{ px}$ with angle $\phi_i(t) = \omega t + \frac{2\pi i}{N}$.
   - **Tangent Release:** On border impact, detach all $N$ orbs along their exact perpendicular **tangent unit vector** $\mathbf{t}_i = (-\sin\phi_i, \cos\phi_i)$ at speed $760\text{ px/s}$ as blazing comets that carve across enemy territory before respawning on orbit.
4. **SWORD — Swept Curved Arc Queue (`+2 reach` every 2 hits):**
   - **Math:** Swing `sword.png` through a 3-beat $150^\circ$ slash (`easeInBack` $\rightarrow$ `easeOutExpo` $\rightarrow$ `easeOutElastic`). Project a curved quadratic Bézier crescent wave forward along strike vector $\mathbf{u}$, queuing intersected enemy cells at `triggerAtMs = now + dist * 0.45ms` with a tapered additive-glow white-crimson smear (ZERO flat translucent pink triangles).
5. **SHIELD — Frontline-Border Adjacency Zipper + Hex Armor (`+2 wave reach` every 3 hits):**
   - **Math:** Starting from hit cell $c_0$, run a bidirectional walk strictly through Voronoi neighbors $c_k \in \text{Adj}(c_{k-1})$ that currently border at least one enemy cell (`isFrontline(c_k) === true`), scheduling each step at `now + k * 24ms`. Claimed cells gain 2-hit cyan hex armor (visibly cracks with sparks on first hit).
6. **WILDCARD — Exact-Count Staggered Voronoi BFS (`+5 maxRoll` every 5 hits):**
   - **Math:** Render a bold glowing live rolled number directly above Wildcard (`4`, `19`, `54`, `114`). On border hit, roll $K \in [1, \text{maxRoll}]$ and run a Breadth-First Search on the Voronoi adjacency graph starting at $c_0$, stopping after exactly $K$ enemy cells are visited, and scheduling depth ring $d$ at `now + d * 28ms`.
7. **HAMMER — Ring-by-Ring BFS Fracture + 4th-Beat Pulsar (`+1 ring` every 3 hits):**
   - **Math:** 3-beat overhead slam (`-45°` pull-back $\rightarrow$ `+75°` smash + `35ms` hitstop + molten cracks) queuing concentric Voronoi BFS rings (`d * 30ms`). Every **4th hit** fires a massive **Golden Pulsar Shockwave** sweeping extra rings outward.
8. **POISON — Delayed Multi-Center Contagion Ripples (`+1 pulse power` every 3 hits):**
   - **Math:** Drop pulsing emerald venom nodes on hit cells; after `350ms`, each node detonates a synchronized expanding BFS contagion ring (`28ms` per ring).
9. **VAMPIRE — V-Formation Flapping Bat Comets (`+1 bat` every 3 hits):**
   - **Math:** Launch `vampire_bat.png` comets arranged in V-formation offsets $(\pm k \cdot 16\text{ px}, -k \cdot 14\text{ px})$ with 60 FPS sinusoidal wing-flap (`scaleX = 0.55 + 0.45 * Math.abs(Math.sin(t * 24))`) and crimson glow trails (destructible by heavy enemy waves/beams; merge into Alpha Bats past ~40 active units).
10. **MAGNET — Inward BFS Vortex + Velocity Polarity Reversal (`+2 pulled cells` every 3 hits):**
    - **Math:** Pulls border cells inward via reverse-ordered BFS queue with crackling red-blue arcs AND flips any enemy comet/arrow/orb/bat within radius $R_{\text{mag}}$ by inverting its velocity $\mathbf{v} \leftarrow -\mathbf{v}$, changing its owner to Magnet, and flashing electric indigo.
11. **CLONE — Frontline-Biased Tiny Mini-Swarm (`+1 clone` every 2 hits of Main Clone):**
    - **Math:** Only Main Clone (crowned with a bright core ring) increments spawn count. Spawned mini-clones render at **`20%` scale**, have **3 border-hit durability** (and shatter if hit by heavy AoE waves/beams), and steer with a `0.35` attraction bias toward the nearest enemy frontline so they swarm aggressively instead of wandering in back corners (merge >45 visual dots into glowing Alpha Clones).
12. **DAGGER — Autonomous Edge-Biting Splitter Shards (`+1 shard` every 2 hits):**
    - **Math:** Splits off fast glowing cyan blade-shards (`~24%` scale) that bounce along enemy borders with sharp geometric trails.

---

## 3. TRUE 2.5D DIMENSION & LIGHTING RULES (`src/render25d/depthRenderer.ts`)
Use a dark obsidian paper-cut diorama throughout combat and UI.
- Layer 0. Matte charcoal (#141211 to #1B1918), inset shadow box, 6px layered rim.
- Layer 1. Rich faction cardstock with one 128×128 fiber tile at 0.06 opacity, subtle faction marks, 1px creases, 3.5px dark bottom lip, 1px light rim and raised 2.5px #F5F0E6 frontline.
- Layer 2. Queue captures animate for 180ms with an 8px lift, detached shadow and horizontal 1 → .08 → 1.06 → 1 flip. Swap faces halfway with a cream flash.
- Layer 3. Transparent weapons float at 5 + 1.5 sin(t), lift with back.in, strike with expo.out, pause for 35ms and recover with back.out. Shadow offset is 6 + .9z. Use sharp ribbons, bright vertices, stacked rings and at most 50 pooled paper sparks.
- Layer 4. Compact stacked ink-edged HUD cards, upper surge stamp, knockout and standings with offset shadows.

---

## 4. CRISP AUDIO & DYNAMIC SOUNDTRACK ARCHITECTURE (`src/audio/crispSynthEngine.ts`)
**Why previous audio felt dull:** Repetitive raw square/triangle clicks without transients, stereo layering, or musical harmony sound flat and harsh. Build a **layered procedural WebAudio synthesizer + dynamic background pulse**:
1. **Subtle Reactive Ambient Synth Pulse (Toggleable Sound Button):**
   - Generate a low-volume, non-intrusive dark-synth bass pulse (`55 Hz` / `82.4 Hz` warm low-pass filtered sub-oscillator at `~12%` mix) that gently speeds up in tempo during **30s Chaos Surges** and **`1:40` Lock-In**—giving Shorts recordings real background energy without drowning out SFX.
2. **Crisp Multi-Layered Hit & Chain SFX:**
   - **Border Bounce:** Layered short sine punch (`180 Hz -> 65 Hz` in `45ms`) + crisp high-pass filtered noise transient (`2.4 kHz`, `18ms`) for a tactile glassy/metallic snap.
   - **Domino Chain Pops (`TileFlipQueue`):** Clean marimba/pluck harmonic (`triangle + sine` octave, `60ms` decay) stepping up a **C-minor pentatonic scale** (`C4, Eb4, F4, G4, Bb4, C5...`) across `chainStep`—zero muddy distortion.
   - **Signature Weapon Stingers:** Sub-bass boom (`48 Hz`) + crackle for Hammer; razor FM metallic sweep for Sword/Dagger; high-voltage laser chirp for Laser/Magnet; crisp bowstring twang + air whoosh for Bow/Boomerang/Vampire.
   - **Master Bus Clarity:** Route all audio through a WebAudio `BiquadFilterNode` (cut muddy `250 Hz` boxiness, boost crisp `3.5 kHz` presence) + `DynamicsCompressorNode` (`threshold -14dB, ratio 6:1`) so Android speakers sound punchy and crystal clear.

---

## 5. TIMING, KNOCKBACK, ZERO POP-UP SPAM & ANDROID VIDEO EXPORT
- **No 1-Second Insta-Kills:** Flipping the cell under an enemy fighter **physically knocks the enemy fighter back** into its largest connected friendly pocket. Elimination happens ONLY when total territory hits `0` cells (or a trapped pocket shrinks to `0`).
- **Smart Encirclement:** 360° interior encirclement (0 outer walls) flips in `0.4s`; wall-assisted Supply-Line Cuts trigger a **`3.0s` pulsing dashed warning border** directly on the tiles (reconnecting 1 cell saves it; holding 3.0s collapses it).
- **Low-Tile Comeback Overdrive (`<= 12%`):** Grants **`2× Speed + 2× Power` for 60 seconds** shown directly on the fighter's blazing aura + tiny `2×` HUD badge.
- **Zero Center Pop-Up Spam + Upper 30s Surge Stamp:** NEVER put opaque text boxes over the center arena (`OVERCHARGED`, `RECONNECTED`, `SUPPLY LINE CUT` stay strictly on the fighters/tiles). Every **30 seconds** (`t = 30s, 60s, 90s...`), slam a **bold GSAP-animated angled STAMP** cleanly in the **upper safe zone** (`0px` overlap with the compact top HUD or arena) for `1.2s` from a randomized non-repeating surge pool (`HYPER SPEED`, `DOUBLE IMPACT`, `FRONTLINE ORB`, `NEON BLACKOUT`, `SHOCKWAVE BOUNCE`).
- **Lock-In Strictly at `1:40` (`100s`):** Zero locked tiles before `1:40`; edge-inward solid lock walls after `10s` hold; `FINAL COUNT` at `2:25` (`145s`).
- **Cinematic Knockout Ending:** `0.45s` slow-motion (`0.25×`) shatter burst + fast BFS color sweep + sleek animated 2.5D Winner Banner (NO greyed-out freeze screen) $\rightarrow$ **Custom Ranked / Wins-Only Leaderboard** (empty on fresh APK install).
- **Working Android MediaStore + Share Export:** Register native `MediaStore` saver in `MainActivity.java`, detect supported `MediaRecorder` MIME type (`video/mp4` $\rightarrow$ `video/webm;codecs=vp8`), write `1.5 MB` chunks via `@capacitor/filesystem` to `Directory.Cache`, export to `Movies/ArenaChaos` via `MediaStore` (`IS_PENDING`), wire `@capacitor/share`, and show visible status/error text.

---

## 6. MANDATORY SELF-VERIFICATION & ANDROID APK DELIVERY
1. Visually inspect multi-frame combat strips from **`Laser vs Boomerang`**, **`Wildcard vs Shield`**, **`Sword vs Hammer`**, and **`Clone vs Vampire`** to verify:
   - True 2.5D dark obsidian board + glowing white frontline (NO thick black cobblestone grid).
   - Real wall-bouncing laser rays, tangent-flung orbiting comets, frontline cyan zippers, exact-count BFS dice blasts, and curved crescent sword waves (ZERO flat pink triangles, ZERO center pop-up boxes).
   - Crisp layered audio + subtle dark-synth pulse with zero clipping.
2. Run `npx tsc --noEmit && npm run build && npx cap sync android`, commit & push to `rj36542-create/Fighting` (`main`), wait for the GitHub Actions **Android APK** workflow to finish green, and deliver the commit SHA + APK link.