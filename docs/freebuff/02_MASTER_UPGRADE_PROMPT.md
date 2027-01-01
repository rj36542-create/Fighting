# STEP 1 — FULL LEGACY WIPE & BUG CLEANUP (`rj36542-create/Fighting`)

Work ONLY inside `https://github.com/rj36542-create/Fighting` (`main` branch). Do NOT touch any Math app files.
Execute this **clean wipe** FIRST based on your exact read-only audit, commit it atomically (`chore: wipe legacy specs, combat hitstop, tile overlays and dead code`), and verify `npx tsc --noEmit && npm run build` passes before moving to Step 2.

---

## 1. REPLACE `AGENTS.md` & DELETE ALL 9 OUTDATED SPEC/RULE FILES
1. **Overwrite** root `AGENTS.md` completely with the new authoritative `AGENTS.md` provided alongside this prompt.
2. **Delete** every outdated, conflicting specification and balance artifact:
   - `docs/MASTER_UPGRADE_CHECKLIST.md`
   - `docs/VISUAL_RESEARCH.md`
   - `docs/specs/00_MASTER_AGENT_PROMPT.md`
   - `docs/specs/01_VISUAL_STYLE_AND_FONTS.md`
   - `docs/specs/02_PHYSICS_FIGHTERS_AND_CHAOS.md`
   - `docs/specs/03_SHORTS_SCRIPTING_AND_DIRECTOR.md`
   - `docs/specs/04_EXPORT_PIPELINE_AND_DEPLOY.md`
   - `docs/specs/05_TERRITORY_LOCK_OVERHAUL.md`
   - `scripts/balance_sim.ts`
   - `exports/balance_report.md`
   - `exports/balance_report.json`
   - `exports/arena-chaos-latest-debug.apk` and `exports/arena-chaos-v3-debug.apk` (if tracked)
3. Remove the dead `npm run balance` script from `package.json:12`.
4. Update `README.md` to briefly reflect the current V1 beveled territory engine, uncapped powers, and Android APK build (delete all old HP combat, mystery crate, and balance-gate sections).
5. **KEEP:** `CREDITS.md`, `public/assets/vfx/LICENSE.txt`, `public/assets/vfx/OPENVFX-LICENSE.txt`, font licenses, `public/assets/tiles/README.md`, and `.github/workflows/ci.yml` (typecheck + build only).

---

## 2. RIP OUT ALL 9 ACTIVE-COMBAT HITSTOP FREEZES & STALE TESTS
1. Remove **100%** of active-combat simulation hitstop freezes from:
   - `src/physics/engine.ts` (`addHitstop` / micro-impact freeze calls at lines `1062, 1165, 1380, 1750, 1815, 1827, 2170`)
   - `src/sim/attacks.ts` (Magnet hijack & Laser ricochet hitstop calls at lines `110, 120`)
   - `src/director/timeline.ts` (remove the `220ms` clutch `0.55×` slow-mo stutter at lines `356–363, 393–396`)
2. Keep ONLY intentional **Knockout Finale** slow-mo (`timeline.ts:678–686`) and **Final Count** combat stop (`engine.ts:1112–1123`).
3. Update `scripts/verify_arena_surges.ts:121–124` (delete the outdated assertion requiring a `35ms` Laser ricochet freeze) and update stale terminology/timers in `scripts/verify_tabletop.ts`, `scripts/verify_60fps_stress.ts`, and `scripts/verify_conquest.ts`.

---

## 3. REMOVE COSMETIC TILE SLAP-POP OVERLAYS (KEEP `TileFlipQueue` MATH!)
- **DO NOT** delete `src/sim/geometricMath.ts` (`TileFlipQueue`) or staggered ownership captures.
- **DELETE** the cosmetic per-tile flip animation timers and overlay blits:
  - `src/physics/territory.ts` (remove `FLIP_TIME = 0.11`, visual flip timer arrays, and per-frame timer decay at lines `25, 75–79, 202, 413–416`)
  - `src/render25d/tileAtlas.ts` (remove the 24-tile animated overlay pool, enlarged pop blits, and 24 extra shadow rectangles at lines `121, 169–172, 214–222`)
- When a tile changes owner or state, simply mark it dirty and blit the pre-baked V1 beveled tile sprite cleanly onto `boardCache`.

---

## 4. CLEAN UP DEAD LEGACY SVG ASSETS (VERIFY REFERENCES FIRST)
- Audit `src/render25d/spriteCache.ts:26–31` and all imports. Once confirmed unused by the runtime, delete the redundant legacy SVGs (`public/assets/weapons/*.svg`, `public/assets/fighters/*.svg`, `public/assets/projectiles/arrow.svg`, `bat.svg`, `glaive.svg`) while keeping all **14 full-res weapon PNGs**, all **6 OpenVFX sheets + metadata**, and any referenced orb asset.