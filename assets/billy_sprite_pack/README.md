# Billy sprite pack

Billy uses the exact animated cat supplied by the user:
[original `cat_dance` GIF](https://emoji.slack-edge.com/T0B43PPTDK9/cat_dance/d4767feaa3f7ebaf.gif).
The unmodified download is preserved as `source.gif`; its SHA-256 is recorded in
`metadata.json`. No authorship or redistribution license is asserted by this pack.

The source is 116 × 106 pixels with 30 transparent frames. Its 1,350 ms loop uses
20 ms for frames 0–2 and 28–29, and 50 ms for frames 3–27. The `fps` metadata field
is an average only; use `frameDurationsMs` to preserve the original rhythm.

`spritesheets/dance_grid.png` retains all 30 decoded source frames in their original
order, arranged in six columns and five rows. Each frame has a transparent
512 × 512 backing canvas at `pixelRatio: 2`, displayed as 256 × 256 logical pixels.
A single uniform scale fits the original 116 × 106 source canvas within
400 × 400 backing pixels (200 × 200 logical pixels), centered on every frame,
preserving proportions and leaving space for gentle runtime movement. The atlas
is 3,072 × 2,560 pixels. Source transparency is retained. The 512 × 512 thumbnail
is the upright pose at source frame 4, rendered with the same scale and placement.

The high-density assets are decoded directly from the original GIF. This avoids
enlarging the old 256-pixel prepared frames again on Retina displays and gives
transforms a denser sampling surface. It cannot recover detail absent from the
116 × 106 original; no sharpening, invented detail, or redrawn artwork is used.
`frameWidth`, `frameHeight`, and preparation `alphaBounds` are backing pixels.
The renderer divides layout dimensions and background offsets by `pixelRatio`;
source atlas coordinates stay in backing pixels when sampling an image.

The original GIF still supplies Billy's resting artwork, thumbnail, dance, and
legacy motions. Those source assets are unchanged.

`custom/` adds cheek rub, peekaboo, playful pounce, and paw wave using actual
generated pose drawings. Their edit templates and style references come only
from the original GIF. Preparation crops, translates, and uniformly scales each
drawn frame; it never synthesizes poses with warping or mesh deformation.
The rejected warped sequences and older redraws are excluded from this pack.
See [custom animation notes](custom/README.md) for sources, prompts, and preparation.

To reproduce the PNGs and metadata from the preserved GIF, run from the project root:

```sh
node --import tsx scripts/prepare-billy-assets.ts
```

The script uses the project's installed Electron and Chromium `ImageDecoder` and
canvas APIs. It needs no added runtime dependencies, network access, or image
generation service. It creates a hidden, isolated window and temporary profile,
checks every frame for content and transparent transform margins, and removes its
temporary files on exit. Use the locked Electron version for reproducible PNG bytes.
