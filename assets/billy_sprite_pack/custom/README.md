# Billy drawn-frame interactions

These are actual generated pose drawings, created with the built-in `image_gen`
tool from original-only Billy reference images. An edit template repeats the
original GIF's neutral frame; a second reference contains original dance poses.
No previous redesign or warped frame was used as a character reference.

- Peekaboo, Paw wave, and Cheek rub: 16 selected drawings each.
- Playful pounce: 15 drawings; one source pose with duplicated paw marks was omitted.

The exact prompt sequence is saved in [prompts.json](prompts.json). Unmodified
selected source PNGs are in `source/`; prepared sprite atlases are in `spritesheets/`.
The original idle, dance, thumbnail, and Billu pack remain unchanged.

Preparation only crops whole cells, translates them into position, and uses one
uniform scale per sequence. It does not warp, bend, morph, recolour, repaint, clone
endpoints, or invent in-between poses. The renderer plays these drawn frames
directly, with no motion transform attached to the custom clips.

`metadata.json` records each source hash, selected frame indices, crops, fixed
anchors, shared scale, frame timings, and prepared atlas hash. Tests reconstruct
the prepared pixels from the declared source crops to verify this restriction.
Generated drawings retain small visual variations; registration preserves the
intentional drawn crouch and leap while correcting sheet layout offsets.

To stage a reproducible pack from the saved source PNGs:

```sh
node --import tsx scripts/prepare-billy-custom.ts assets/billy_sprite_pack/custom/import-config.json
```

Inspect the staged output, then publish those exact reviewed bytes:

```sh
node --import tsx scripts/prepare-billy-custom.ts --publish <staged-directory>
```

Publication archives the previous pack. Rejected warp code and artwork are kept
under `.artifacts/` and are not part of the application or its build pipeline.
