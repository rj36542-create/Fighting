# ARENA CHAOS V2 — Visual Research

Research notes for the V2 2.5D art, animation and UI rebuild.

## 1. Reference video study (mandatory step)

- **Source:** Google Drive file `1g0oWJHtUTURg8e3mWmfhGllvUs3z4saD` — "Somebody Just Commented ＂BUSHES＂ #gamedev [ULDmjTU4vJ4].webm"
- **Link:** https://drive.google.com/file/d/1g0oWJHtUTURg8e3mWmfhGllvUs3z4saD/view?usp=drivesdk
- **Format:** 1080×1920 vertical, 60 fps, 23.45 s, AV1 + Opus.
- **How it was inspected:** downloaded through the connected Google Drive account, then 15 frames across the full clip (0.5 s steps) plus full-size frames at 0 s / 0.4 s / 0.8 s / 1.2 s / 2 s / 7 s / 12 s / 17 s / 21 s / 22.8 s were extracted with FFmpeg and reviewed.

### 1.1 What the reference does — 2.5D top-down depth

- The world is a **top-down pixel-art toy diorama**. Every object reads as a small, thick, hand-made tabletop piece.
- **Sprite stacking / thickness:** trees, houses, the truck and fences are built from an outline silhouette, a darker bottom/right side band, a lighter top face and a bright rim highlight. Nothing is a flat fill; every sprite has at least 3 value steps (shadow side → body → top highlight).
- **Soft grounded drop shadows:** every prop has a separate dark, low-opacity ellipse/offset shadow on the ground. Shadows are offset down-right and stay under the object, so depth reads at a glance even at small size.
- **Outline contrast:** all gameplay sprites carry a dark navy outline (about 3–5 px at 1080 width). That outline keeps silhouettes readable when the camera zooms out over dense texture.

### 1.2 Tabletop toy-world palette and tile texture

- **Saturated, warm, storybook base:** grass greens (`#62bf3e`, `#7ed957`), road slate (`#5b6078`), warm beige pavers (`#d9c8a2`), cream paper cards (`#fff4d6`), coral/orange-red accents (`#e05a2b`), teal water (`#3fb7c9`), pink blossom.
- **Tiles have hand-made texture:** road dashes, kerb strips, grout lines, grass tufts, tiny flowers and pebbles. Large flat fills are never left empty.
- **UI cards are physical objects:** cream comment cards with an orange/white awning strip at the top, thick navy border, hard offset drop shadow, small reaction icons. They look like paper/card pieces dropped onto the table, not plain HTML boxes.
- **Typography:** heavy rounded display type. In-video captions are white with a thick black outline; comment card text is dark navy on cream. Numbers (32, 200) are oversized and act as visual beats.

### 1.3 Motion language

- **Pop-in overshoot:** cards and captions enter small and rotated, scale past 100% (about 1.1–1.2×), then settle. They never fade in linearly.
- **Physics-driven UI:** comment cards fall, overlap, tilt and later spin away; single words tear off a line and tumble down the screen. Cards collide with the frame rather than being clipped.
- **Camera zoom reveals:** the clip alternates between a close follow shot and wide reveal shots (whole town, 200 houses) with slow eased zoom-out. The camera is never cropped at a random edge; each framing is deliberate and centered on its subject.
- **Dense particles:** small dots, sparkles and leaf/grass flecks add life between the big beats.

## 2. Additional visual research (2.5D sprite stacking, top-down weapons, auto-battler readability)

- **Sprite-stacking technique:** draw the same silhouette as N thin offset layers along Y (about 2–4 px per layer), darken lower layers, put the brightest face on top, add a bevel highlight arc on the top-left and a contact shadow below. Rotating the top-face weapon or the whole stack keeps thickness readable at 60 fps.
- **Top-down weapon silhouettes:** at phone size a weapon needs one strong silhouette plus one bright accent. Broad blades = wide beveled flat + crossguard + bright edge; hammers = big head mass on a slim shaft; scythes = crescent curve; lasers = barrel + lens glow; shields = thick arc; glaives = twin crescent wings. Extra detail (rivets, coils, runes, energy lines) goes inside the silhouette so it does not add noise.
- **Viral weapon-ball / auto-battler readability rules observed across the genre:**
  - 3-value shading minimum (shadow / base / highlight) + dark outline.
  - Bright saturated glow only on the active weapon edge and on power moments; the arena stays calmer so hit sparks and beams pop.
  - Scaling must be visible: bigger blade, thicker trail, extra clones/beams/arrows, brighter aura.
  - Every hit gets a white flash, a ring and sparks; parries get a bigger, sharper burst and an instant sound.
  - Low-HP danger is signalled with heat: red/orange aura, cracks in the puck, pulsing HP bar.

## 3. Asset sourcing (commercial-safe)

| Source | Licence | What was used |
|---|---|---|
| [game-icons.net](https://game-icons.net) via `github.com/game-icons/icons` | **CC BY 3.0** | 12 weapon/emblem SVG icons (one per fighter) + 1 slash VFX icon. Recoloured for UI, HUD emblems, intro/outro cards and sandbox cards. Full attribution in `CREDITS.md`. |
| [Kenney.nl — Impact Sounds](https://kenney.nl/assets/impact-sounds) | **CC0 1.0** | 12 real impact recordings (metal heavy/light/medium, plate heavy, punch heavy, bell, glass, wood) converted to 48 kHz mono WAV. They are layered with the synthesized SFX for weapon clashes, parries, hammer slams and KO. The official Kenney download form blocked automated downloads, so the CC0 pack was fetched from the `Boyquotes/kenney-impact-sounds-for-godot` mirror on GitHub. |
| [OpenGameArt.org](https://opengameart.org) | CC0 / CC-BY filter | Browsed as a fallback for lava tiles and slash sheets; none were imported because the procedural lava and vector slash arcs matched the palette and stayed crisper at 60 fps. |
| [itch.io free assets](https://itch.io/game-assets/free) | CC0 / commercial-use filter | Reference inspiration only (top-down readability rules above); no files imported. |

All sourced raster/vector assets are stored inside `public/assets/` and are credited in `CREDITS.md`.

## 4. ARENA CHAOS V2 visual translation

- **Fighter units:** radius 32–38 px in arena coordinates. Rebuilt as 9-layer extruded pucks with beveled metallic rims, inner sigil (game-icons emblem), directional facing eyes/visor, aura rings, damage cracks below 50% and 25% HP, soft double drop shadow, and overdrive flames/crackle.
- **Weapons:** dedicated multi-layer vector renderers for all 12 weapons (bevels, metallic gradients, glowing edges, animated parts) plus scaling hooks (blade growth, extra beams, extra glaives, bow draw, charge rings).
- **Hazards:** shrinking lava redrawn as glowing cellular magma tiles with crust, bubbles, rising embers and a bright safe-zone rim.
- **UI:** 2-column fighter card grid with real portrait renders (puck + weapon), a live matchup preview card, cream paper + navy ink + coral/gold accents from the reference, and pop-in overshoot animations on cards and banners.
- **Camera:** arena stays centered at all times with clamped micro-zoom 1.0× → 1.08× so no wall or HUD bar is ever cut off.
