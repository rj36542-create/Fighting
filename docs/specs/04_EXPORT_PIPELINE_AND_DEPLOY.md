# 04 — EXPORT PIPELINE, GITHUB HOSTING & ANDROID PLAY STORE DEPLOY

## 1. Repository & Hosting Architecture (`rj36542-create/Fighting`)
Host this project in the standalone GitHub repository **`https://github.com/rj36542-create/Fighting`**:
- **Why Separate GitHub Repo:** Keeps your game engine 100% isolated from your documentary/stickman pipeline, enables **free GitHub Pages** live web deployment (`https://rj36542-create.github.io/Fighting/`), and runs fast **GitHub Actions** CI (`typecheck` + `balance_sim`).
- **Two Modes in One App:**
  1. **Interactive Game Mode (Mobile & Web):** Users/you can pick any two fighters, toggle Chaos Rules, tap to drop Mystery Crates, view the full Leaderboard, and build a Custom Fighter.
  2. **Shorts Director / Export Mode (`?mode=director&a=sword&b=clone&chaos=standard&seed=42`):** Boots straight into the automated `1080x1920` (9:16) Shorts sequence with safe-zone guides (`bottom 22%` and `right 14%` kept clear of YouTube Shorts / Instagram Reels UI buttons).

---

## 2. Zero-Lag Deterministic `1080x1920 @ 60fps` MP4 Export (`scripts/export_short.mjs`)
Never rely on screen-recording a lagging browser window. Build a deterministic export script using **Playwright/Puppeteer + FFmpeg**:
- **How It Works:**
  1. Launches headless Chromium at `1080x1920` (`deviceScaleFactor: 1`) with `?mode=director&export=1`.
  2. Steps `window.__stepFrame()` manually at exact `1/60s` intervals—so every frame renders at razor-sharp `60fps` even if a match runs 90+ seconds.
  3. Pipes raw PNG/RGBA frames + mixed WebAudio/SFX WAV directly into **FFmpeg** (`libx264 -pix_fmt yuv420p -crf 18`, `aac 48kHz`) to output:
     - `exports/<match_id>_video.mp4` (crisp 9:16 Short ready for your Chatterbox voiceover)
     - `exports/<match_id>_script.txt` (auto-written commentary script synced to that match's actual timestamps)
- **Batch Queue Command:** Support `npm run export:batch -- --count=10` so you can generate 10+ complete, non-repeating Shorts + scripts in a single run, while leaving every 3rd/4th slot open for viewer-requested Fan Fighters from `data/custom_fighters.json`.

---

## 3. Android Play Store Packaging (Capacitor)
Structure the Vite build so wrapping into Android takes zero code rewrites:
- Include `@capacitor/core`, `@capacitor/cli`, and `@capacitor/android` configured with `portrait` orientation lock, `StatusBar` immersive mode, hardware back-button handling, and safe-area CSS insets (`env(safe-area-inset-top/bottom)`).
- Keep a clean, modular `src/monetization/adService.ts` stub (Rewarded Video to unlock Chaos Rules / Custom Fighter slots + optional Banner on Leaderboard) so AdMob SDK keys can be dropped in cleanly once your Shorts start pulling traffic and you're ready for Google Play release.

---

## 4. Mandatory Verification Checklist Before Delivering
Before concluding your build, run and verify:
1. `npm run typecheck` and `npm run build` pass with `0` errors.
2. `npm run balance` confirms all 12 fighters land between `35%` and `65%` win rates with zero infinite stalemates.
3. Export 1 sample Short (`exports/sample_sword_vs_clone.mp4`) and visually inspect keyframe screenshots (`intro_card.png`, `fight_30s_drop.png`, `outro_leaderboard.png`) to confirm:
   - Crisp `Lilita One` + `Space Grotesk` + `JetBrains Mono` typography with zero clipping.
   - True 2.5D stacked depth + grounded shadows matching the Google Drive `Shorts` reference feel.
   - All bottom text sits safely above the YouTube Shorts / Reels UI safe zone.
