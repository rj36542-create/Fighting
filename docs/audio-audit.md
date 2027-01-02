# Combat audio audit

## Source checks

Firecrawl returned HTTP 200 for each page below and the [CC0 1.0 deed](https://creativecommons.org/publicdomain/zero/1.0/). Status applies to the page at review time. It does not establish a license for an entire catalog or guarantee future availability.

| Source | HTTP | Decision |
| --- | --- | --- |
| [Kenney](https://kenney.nl/assets/impact-sounds) | 200 | Impact Sounds. Selected for wood, glass, metal, plate and punch layers. |
| [GameSounds.xyz](https://gamesounds.xyz/) | 200 | Directory with Kenney and other collections. Used the direct author page instead. |
| [itch.io](https://nextgenrungames.itch.io/nextgen-combat-impact-kit-cc0) | 200 | NextGen Combat Impact Kit CC0. Alternative combat kit. |
| [OpenGameArt](https://opengameart.org/content/impact) | 200 | Impact by qubodup. Alternative impact. |
| [Freesound](https://freesound.org/people/Natty23/sounds/349206/) | 200 | Paper Smack by Natty23. No Freesound sample imported. |
| [Mixkit](https://mixkit.co/free-sound-effects/video-game/) | 200 | Video game category. Separate Mixkit license. |
| [Pixabay](https://pixabay.com/sound-effects/film-special-effects-pop-88305/) | 200 | Pop by dillm. No mirrored file imported. |
| [Sonniss](https://sonniss.com/gameaudiogdc/) | 200 | GameAudioGDC archive. No need for a second license or a large archive. |
| [99Sounds](https://99sounds.org/rumore-cinematic-impacts/) | 200 | Cinematic impacts page. Longer dramatic accents were unnecessary. |
| [SignatureSounds](https://freesound.org/people/SignatureSoundsOrg/sounds/869253/) | 200 | 048 UI Game SFX by SignatureSoundsOrg on Freesound. Alternative UI sound. |

Only Kenney Impact Sounds was used. The project already contained these source WAVs at f1ef174. The new edits use those copies. No remote sample fetch, music, or new third-party mirror is needed. [Credits](../CREDITS.md) and the [manifest](../public/assets/sfx/manifest.json) map every output to the inputs. A CC0 declaration is not a Content ID test.

## Design decisions

- [GameAudio on simultaneous copies](https://www.reddit.com/r/GameAudio/comments/1g1m2nx/phase_issues_when_using_the_same_sound_on_many/) discusses the limits of pitch variation for correlated sounds. Count flips before allocating voices. A missing tile cue cannot be fixed by turning up the master. A priority-based voice stealer can discard quiet tails under load, but would risk losing the shape of rapid swarm attacks. This mix instead groups duplicate events and preserves different roles.
- [GameAudio on mixing many layers](https://www.reddit.com/r/GameAudio/comments/10em4ms/how_do_you_go_about_mixing_sfxs_with_crazy_many/) suggests clearing unwanted low frequencies and managing levels before compression. The bank was high-passed at 75 Hz, trimmed, peak-bounded and RMS matched. No reverb is added to the tile samples. The existing 250 Hz cut and 3.5 kHz presence EQ feed a [DynamicsCompressorNode](https://developer.mozilla.org/en-US/docs/Web/API/DynamicsCompressorNode), a second limiter and a soft output curve.
- [Sounddesign on punch layers](https://www.reddit.com/r/sounddesign/comments/72d55s/making_punch_sound_effects/) discusses surface-specific impacts. The card uses wood and punch, the stamp adds plate, and the knockout combines glass, metal and punch. The transient and body are mixed into a single file per tile tier.
- [Gamedev source recommendations](https://www.reddit.com/r/gamedev/comments/he4kzd/is_there_any_place_to_find_good_royalty_free/) and [IndieDev source discussion](https://www.reddit.com/r/IndieDev/comments/1vm2dss/where_to_get_free_sound_effects_in_2026/) informed the shortlist. There is no reliable popularity ranking. Only the actual contributor or pack license was considered for reuse.

## Timing and verification

At 60 Hz, the first frame and the following frame can contribute to a 25 ms window. Schedule one sound at the deadline after the last eligible tick. Use 43 ms for one tile, 71 ms for two through six and 135 ms for seven or more. A small four-step pitch cycle keeps repeated captures distinct. These are project choices rather than universal Reddit thresholds.

Run node --import tsx scripts/verify_audio_pairs.mjs for bank identity, sample onset, batching boundaries, power steps and multiplayer entry ordering. CI remains build-only.

Chromium fetched and decoded all 18 local files. Using seed 11, a browser harness collected Director events and rendered the busiest whole-second-aligned five-second window of each fight through the live voice functions and master graph in a stereo 48 kHz OfflineAudioContext. It scheduled all logged events without the real-time 10 ms duplicate merge. Clone vs Bow at timeline 41 s had 1,065 cues, 0.926 peak. Hammer vs Sword at 70 s had 374 cues, 0.912 peak. Neither rendered window contained a sample at or above full scale. These tests do not measure Android speaker quality or device latency.
