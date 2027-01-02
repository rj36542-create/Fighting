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

All bundled samples derive from [Kenney — Impact Sounds](https://kenney.nl/assets/impact-sounds) under [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/).
The source files were already present in commit f1ef174. Edits include onset trimming, filtering, pitch shifts, layering, level matching and tail fades. The same 48 kHz mono PCM bank is embedded for offline playback.

| File | Use | Original input(s) |
| --- | --- | --- |
| bell_heavy_0.wav | bell | bell_heavy_0.wav |
| glass_heavy_0.wav | shatter | glass_heavy_0.wav |
| metal_heavy_0.wav | clash body | metal_heavy_0.wav |
| metal_heavy_1.wav | clash edge | metal_heavy_1.wav |
| metal_light_0.wav | parry | metal_light_0.wav |
| metal_light_1.wav | dagger | metal_light_1.wav |
| metal_medium_0.wav | slash | metal_medium_0.wav |
| plate_heavy_0.wav | hammer | plate_heavy_0.wav |
| plate_heavy_1.wav | last stand | plate_heavy_1.wav |
| punch_heavy_0.wav | low thump | punch_heavy_0.wav |
| punch_heavy_1.wav | strike | punch_heavy_1.wav |
| wood_heavy_0.wav | wall | wood_heavy_0.wav |
| tick.wav | single tile | wood_heavy_0.wav, metal_light_0.wav |
| crack.wav | 2–6 tiles | plate_heavy_0.wav, wood_heavy_0.wav, glass_heavy_0.wav |
| burst.wav | 7+ tiles | punch_heavy_1.wav, glass_heavy_0.wav, wood_heavy_0.wav |
| slap.wav | card landing | wood_heavy_0.wav, punch_heavy_0.wav |
| stamp.wav | surge | plate_heavy_1.wav, wood_heavy_0.wav, punch_heavy_0.wav |
| blast.wav | knockout | glass_heavy_0.wav, metal_heavy_0.wav, punch_heavy_0.wav |

Additional transients and tones are synthesized in the game. Combat effects are original vector cutouts. Historical OpenVFX and light mask licences are retained for provenance.
