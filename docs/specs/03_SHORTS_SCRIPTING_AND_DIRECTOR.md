# 03 — SHORTS SCRIPTING, AUTOMATED DIRECTOR MODE & HOOK ENGINEERING

## 1. Automated Shorts Director Timeline (`src/director/timeline.ts`)
When **Shorts Director Mode** is enabled, the app runs the entire video sequence automatically with zero manual video editing required:

### PHASE A — THE 4-SECOND HOOK INTRO (`0:00 – 0:04`)
- **Visual Choreography:**
  - `0.0s`: Arena zooms in (`1.45x`). Top banner slams down with spring bounce: **`CHOOSE WHO WILL WIN`** (gold/white `Lilita One` with thick black outline).
  - `0.5s`: **Left Challenger Card** (Red/Warm border) & **Right Challenger Card** (Cyan/Blue border) drop in from opposite sides with `card_drop_thud` SFX. Each card shows:
    - Fighter Name + Current Rank badge (`#3` vs `#5` or `NEW CHALLENGER`)
    - Weapon icon + **3-Word Power Hook** (e.g., `+2 DMG PER HIT` vs `CLONES EVERY 4 HITS`)
  - `2.5s`: Bold center badge pops in: **`PICK NOW! 3... 2... 1...`**
  - `4.0s`: Referee bell (`bell_start`), cards fly out cleanly, camera zooms out to arena, and live physics begins.

### PHASE B — UNSCRIPTED LIVE PHYSICS FIGHT (`0:04 – Knockout`, Uncapped Duration)
- **Live HUD & Readability:**
  - Top bar: Clean dual HP bars (`100 / 100`) + Rank badges + subtle match clock (`00:18`).
  - Above each fighter: Compact live scaling pill (`DMG: 7` or `CLONES: 4`) so viewers immediately see who is snowballing.
  - At **`00:30`**: Dramatic freeze-frame flash + **`30s MYSTERY POWER DROP!`** banner as the crate falls into the arena.
  - At **`1 HP` Clutch**: Brief `0.35s` dramatic zoom + **`1 HP CLUTCH?!`** callout if a fighter survives below `8 HP` and lands a hit.

### PHASE C — KNOCKOUT, LEADERBOARD, REMAINING ROSTER & NEXT FIGHT (`6.5 Seconds` After K.O.)
- `0.0s–1.2s` (Post-KO): Slow-motion (`0.35x`) shatter of the loser into 2.5D tumbling fragments + massive **`WINNER!`** stamp.
- `1.2s–4.5s`: **Live Ranked Leaderboard Overlay** slides up with spring physics:
  - Animates the winner visibly sliding UP past defeated rivals (`#5 -> #3`) with green `+RANK UP` badge and win-streak flame (`3 WIN STREAK`).
  - Directly below the Top 5, displays a compact **`STILL UNDEFEATED / REMAINING`** mini-strip showing silhouettes of fighters who haven't been eliminated yet, PLUS a **`NEXT FIGHT`** preview pill (`#2 HAMMER vs #3 SWORD`).
- `4.5s–6.5s`: **Constrained Comment Bait Banner** drops in at the bottom safe-zone (above Shorts UI):
  - **`WANT YOUR FIGHTER NEXT?`**
  - **`COMMENT: NAME + 1 POWER`** (with extra words detaching and falling off the bottom edge with gravity).

---

## 2. Auto-Generated Voiceover Script (`src/director/scriptGenerator.ts`)
Every time a match finishes (or exports), automatically generate `exports/<match_id>_script.txt` tailored to the **actual events that happened in that seeded physics match** (including exact hit count, whether the 30s Power Drop triggered, and whether there was a low-HP comeback) so you can record or clone it in **Chatterbox TTS** in 30 seconds:

### Exact Script Template Generated Per Match
- **[0:00–0:04 | INTRO HOOK]:**
  *"[Fighter A] is on a [Streak]-fight win streak—so today I threw him against [Fighter B], who [1-line power]. Choose who wins before the bell!"*
- **[0:04–0:28 | EARLY CLASH]:**
  *"Right off the bell, [FirstHitFighter] lands first blood and starts scaling [Stat]. [OtherFighter] is bouncing fast off the walls trying to find an angle..."*
- **[0:30 | IF OVERTIME TRIGGERED]:**
  *"Thirty seconds in and nobody's dropping—so the arena just dropped a Mystery Power Crate! [CrateWinner] grabs [PowerName] and the damage goes insane!"*
- **[CLIMAX / COMEBACK]:**
  *"Wait—[Winner] is down to [LowestHP] HP! One more tap and it's over—NO WAY, [Winner] lands a massive combo and shatters [Loser]!"*
- **[OUTRO / LEADERBOARD + COMMENT HOOK]:**
  *"[Winner] climbs to rank #[NewRank] on the leaderboard, with [RemainingCount] fighters still standing—and [NextMatchup] is up next. Want YOUR fighter in the arena? Drop a name and one power in the comments—top comment fights next!"*
