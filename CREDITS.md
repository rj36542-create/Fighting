# Art & Audio Credits

## 2.5D sprite set (`public/assets/fighters`, `public/assets/weapons`, `public/assets/projectiles`)
Original layered vector art generated in-repo by `scripts/generate_assets.mjs` (beveled metallic
rims, radial faction gradients, ink outlines, drop shadows, specular highlights).
No third-party artwork is cropped or shipped in these folders.

## Weapon icon silhouettes (`public/assets/icons/*.svg`)
Sourced from **game-icons.net** — licensed under
[CC BY 3.0](https://creativecommons.org/licenses/by/3.0/).
The SVGs are recolored / embedded inside the generated 2.5D sprites above.
Authors: Lorc, Delapouite and contributors (game-icons.net).

## Sound effects
Procedural synthesis in `src/audio/sfxSynth.ts` / `src/audio/sfxEngine.ts` (no external samples
required at runtime). The optional sample layer in `public/assets/sfx/*.wav` comes from
**Kenney.nl** (CC0).

## Freebuff handoff resources

These assets by Kenney use [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/).

- [light_mask.png](https://github.com/Tiddybub/2d-assets/blob/80795348682933eac10432ac1a55cf849f4304eb/effects/light-masks/Transparent/circle_a.png) comes from [Light Masks](https://kenney.nl/assets/light-masks), Transparent/circle_a.png, renamed unchanged.
- [sfx_wall_bounce.ogg](https://github.com/rj36542-create/Fighting/blob/7d76c464259c5086399dcec00250efd098fc846b/public/assets/sfx/wood_heavy_0.wav) — Impact Sounds, wood_heavy_0.wav, WAV to Ogg Vorbis.
- [sfx_border_hit_low.ogg](https://github.com/rj36542-create/Fighting/blob/7d76c464259c5086399dcec00250efd098fc846b/public/assets/sfx/punch_heavy_1.wav) — Impact Sounds, punch_heavy_1.wav, WAV to Ogg Vorbis.
- [sfx_border_hit_high.ogg](https://github.com/ismetcabbar9-oss/kenney-audio-assets/blob/b7729283e47d38f203d85560cfda5b2c1fd6fc7e/Audio%20(295%20files)/RPG%20sounds%20(50%20sounds)/chop.ogg) — RPG sounds (50 sounds), chop.ogg, Original Ogg.
- [sfx_clash.ogg](https://github.com/rj36542-create/Fighting/blob/7d76c464259c5086399dcec00250efd098fc846b/public/assets/sfx/metal_heavy_1.wav) — Impact Sounds, metal_heavy_1.wav, WAV to Ogg Vorbis.
- [sfx_tile_pop.ogg](https://github.com/ismetcabbar9-oss/kenney-audio-assets/blob/b7729283e47d38f203d85560cfda5b2c1fd6fc7e/Audio%20(295%20files)/UI%20sounds%20(50%20sounds)/click2.ogg) — UI sounds (50 sounds), click2.ogg, Original Ogg.
- [sfx_surge_stamp.ogg](https://github.com/ismetcabbar9-oss/kenney-audio-assets/blob/b7729283e47d38f203d85560cfda5b2c1fd6fc7e/Audio%20(295%20files)/RPG%20sounds%20(50%20sounds)/bookClose.ogg) — RPG sounds (50 sounds), bookClose.ogg, Original Ogg.
- [sfx_knockout.ogg](https://github.com/rj36542-create/Fighting/blob/7d76c464259c5086399dcec00250efd098fc846b/public/assets/sfx/punch_heavy_0.wav) — Impact Sounds, punch_heavy_0.wav, WAV to Ogg Vorbis.

The Impact Sounds conversions use the existing [Kenney Impact Sounds](https://kenney.nl/assets/impact-sounds) bank in this repository. The RPG and UI files use the [Kenney Asset Pack 1 mirror](https://github.com/ismetcabbar9-oss/kenney-audio-assets/blob/b7729283e47d38f203d85560cfda5b2c1fd6fc7e/LICENSE.md).

## OpenVFX

Copyright 2026 OpenVFX Contributors. The six sheets in public/assets/vfx (vfx_slash.png, vfx_swing.png, vfx_clash.png, vfx_shockwave.png, vfx_explosion.png and vfx_smoke.png) use the [Zlib license](public/assets/vfx/OPENVFX-LICENSE.txt). See the [sheet manifest](public/assets/vfx/manifest.json) for each original URL. The separate [Kenney Particle Pack license](public/assets/vfx/LICENSE.txt) applies to Kenney materials.
