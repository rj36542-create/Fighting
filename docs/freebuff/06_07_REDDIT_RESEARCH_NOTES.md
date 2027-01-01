# Firecrawl Reddit Research Notes (for specs 06 + 07 + 6-phase prompt)

Collected before code changes. Used as design reference for the 6-phase prompt, file 06 and file 07.

## 1. Territory-fighting AI / wall-camping in bouncing arena sims
- r/yiotro_games — "How does Opachamda's AI work" — https://www.reddit.com/r/yiotro_games/comments/1010f3z/how_does_opachamdas_ai_work/
  - AI prefers captures of enemy territory over neutral tiles, and re-routes when the frontline moves.
- r/gamedev — "Best practices for a Clash of Clans style siege" — https://www.reddit.com/r/gamedev/comments/l48f1f/best_practices_for_a_clash_of_clans_style_siege/
  - Weighted target selection: pick a target first, then path to it. Do not re-pick every frame.
- r/gamemaker — "Help with enemy AI" — https://www.reddit.com/r/gamemaker/comments/1bj8fs5/help_with_enemy_ai
- r/IndieGame — "Polygo feedback on game modes" — https://www.reddit.com/r/IndieGame/comments/1tkw4bf/polygo_feeback_on_game_modes
  - Bounce-territory capture game: bounce mode feels more dynamic; keep bounce predictable.

Rule implemented: on an outer-wall (or friendly locked wall) hit, reflect the velocity toward the nearest active enemy frontline cluster with a small ±8°–14° spread; after >0.75s inside own territory without touching an enemy border, bias the next bounce straight into the largest enemy frontline segment. Speed burst on wall hit, attack only on enemy border hit.

## 2. Paper-cutout motion graphics / kinetic falling text and cards
- r/AfterEffects — "Kinetic typography help falling text on multiple..." — https://www.reddit.com/r/AfterEffects/comments/kuojgm/kinetic_typography_help_falling_text_on_multiple/
  - Split per line / per letter, animate into a mask.
- r/AfterEffects — "Can anyone suggest ways to create these falling..." — https://www.reddit.com/r/AfterEffects/comments/8dulfm/can_anyone_suggest_ways_to_create_these_falling/
- r/AfterEffects — "How to animate text falling apart letter by letter" — https://www.reddit.com/r/AfterEffects/comments/2afz2p/how_to_animate_text_falling_apart_letter_by/
  - Per-letter position keyframes with ease-in gravity.
- r/AfterEffects — "Paper cut effect made today, any room for..." — https://www.reddit.com/r/AfterEffects/comments/o46dsl/paper_cut_effect_made_todayany_room_for/
  - Stop-motion posterize time, paper texture.
- r/MotionDesign — https://www.reddit.com/r/MotionDesign/comments/dr8ol1/
  - Separate pre-comps per layer for depth.

Implemented: intro cards drop from -120vh staggered 90ms, wobble ±6° → ±1.5°, squash settle + dust; headline words drop sequentially with spring; 3-2-1 countdown numbers drop + 3px thump on hard-shadowed sunburst badge; leaderboard letters/rows/bait cascade.

## 3. Synced 2D cutout shatter & slice-in-half finishers
- r/godot — "How to break a 2D sprite in a cool and easy way" — https://www.reddit.com/r/godot/comments/nimkqg/how_to_break_a_2d_sprite_in_a_cool_and_easy_way/
  - Random break points on a rect → triangles, outward impulse with random rotation, hide the parent sprite.
- r/gamemaker — "Breaking a sprite into pieces death animation" — https://www.reddit.com/r/gamemaker/comments/tqhip6/breaking_a_sprite_into_pieces_death_animation
- r/Unity3D — "Our shattering workflow for destruction" — https://www.reddit.com/r/Unity3D/comments/80d1kz/our_shattering_workflow_for_destruction
  - 1-frame flash on the hit, then swap to fragments with inherited velocity and spin.

Implemented: 1-frame white-gold flash + starburst, 5–7 polygonal shards with ink outline + cream rim + hard shadow, radial launch; final slice: diagonal white slash 0–0.14s, clipped halves slide apart ~250ms, then shatter, then winner card.

## 4. High-density 2D projectile pooling (200+ entities at 60 FPS)
- r/IndieDev — "How do you handle 60 projectiles on screen" — https://www.reddit.com/r/IndieDev/comments/1vj4j56/how_do_you_handle_60_projectiles_on_screen
  - Pooling + data-oriented arrays, centralized logic, batch audio/VFX.
- r/Unity2D — "What's a concept or technique that I'm unaware of" — https://www.reddit.com/r/Unity2D/comments/4vihmo/whats_a_concept_or_technique_that_im_unaware_of
  - Object pooling made 1000+ bullets run at 60 FPS.
- r/godot — "Performance hit with bullet hell style game" — https://www.reddit.com/r/godot/comments/bedke0/performance_hit_with_bullet_hell_style_game
  - Pooling, no per-bullet nodes.
- r/gamemaker — "How many bullets can there be on screen" — https://www.reddit.com/r/gamemaker/comments/l96tfs/how_many_bullets_can_there_be_on_screen_and_how
  - ~200 bullets is fine.
- r/godot — https://www.reddit.com/r/godot/comments/l56m58/in_terms_of_performance_would_it_be_a_bad_idea_to

Implemented: fixed MAX_POOL=512 pools, no per-frame allocation/filter/splice, O(1) cell lookup by integer math, pre-baked tiny cutout stamps drawn with drawImage.

## 5. High-density arcade audio stacking & soft limiting
- r/Unity3D — "How would you approach dozens and hundreds of..." — https://www.reddit.com/r/Unity3D/comments/m1hk4e/how_would_you_approach_dozens_and_hundreds_of/
  - Pitch-shift each instance, compressor on the bus, separate quiet version for dense moments.
- r/gamemaker — "How do you deal with overlapping SFX" — https://www.reddit.com/r/gamemaker/comments/1wc5upz/how_do_you_deal_with_overlapping_sfx
  - Per-sound max voices + cooldown, random pitch 0.97–1.03, few-ms offset, gain 1/sqrt(count), bus compressor.
- r/edmproduction — https://www.reddit.com/r/edmproduction/comments/2jjqyz/

Implemented: remove early caps; coalesce identical roles within 8–12ms into one +1.5dB (capped) pop with 0.93×–1.08× pitch or rising pentatonic; master GainNode → DynamicsCompressorNode (threshold -8, knee 12, ratio 10, attack 0.002, release 0.08) → destination; visibilitychange suspend/resume.

## 6. Projectile readability on mobile
- r/godot — "Is it easy to distinguish the player's fireballs" — https://www.reddit.com/r/godot/comments/1vtnif3/is_it_easy_to_distinguish_the_players_fireballs
- r/gamedesign — "Struggling to communicate with colour" — https://www.reddit.com/r/gamedesign/comments/16kxpe0/struggling_to_communicate_with_colour
  - Bold outlines, limited palette.
- r/RotMG — "Make bullets more visible they are the most..." — https://www.reddit.com/r/RotMG/comments/g8wttz/make_bullets_more_visible_they_are_the_most
  - Contrast + outline + draw on top layer.

Implemented: crisp #1C1C18-outlined cutout darts/blades, bright tip/fletching, drawn on top layer.
