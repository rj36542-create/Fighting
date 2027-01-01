# Optional tile templates

Place approved square, neutral grayscale or cream-shaded PNG sprites here:
`tile_base.png`, `tile_locked.png`, `tile_armored.png`, and `tile_cut.png`.
Use transparent backgrounds and retain surface detail in the RGB channels.
The renderer decodes the images at startup, tints them to each fighter's
signature palette and pre-bakes its state atlas. Any missing or invalid
template falls back to the built-in matte cardstock face.
