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
