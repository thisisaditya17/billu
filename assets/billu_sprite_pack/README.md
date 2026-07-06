# Billu Sprite Pack

This pack was built from the attached screen-recording reference video, not from a newly invented character sheet.

## What is included

- `frames/` - transparent PNG frame sequences.
- `spritesheets/` - grid sheets for all animations and horizontal strips for CSS-friendly 24-frame animations.
- `previews/` - GIF previews and contact sheets.
- `metadata.json` - frame sizes, fps, sheet layout, source-frame indices, and loop settings.
- `billuAnimations.ts` - TypeScript metadata you can drop into an Electron/React app.

## Source analysis

- Source video size: 340x318
- Source fps: 59.975
- Source frame count: 480
- Recovered dance-loop period: 87 frames (1.451 seconds)
- Selected loop start frame: 303
- Output frame size: 256x256 PNG with transparency

## Recommended app mapping

- Mouse leave / default: `idle`
- Mouse hover: `dance_smooth_24fps`
- Single click: random one-shot from `wave`, `jump`, or `spin`
- Study timer running: `idle` or `sleepy` depending on preference
- Reminder due: `reminder_alert`
- Timer complete: `celebrate`

## Rendering grid spritesheets

Each animation entry in `metadata.json` has:

```ts
{
  spritesheet: string,
  frameWidth: 256,
  frameHeight: 256,
  frames: number,
  fps: number,
  columns: number,
  rows: number,
  loop: boolean
}
```

For a frame index `i`:

```ts
const sx = (i % columns) * frameWidth;
const sy = Math.floor(i / columns) * frameHeight;
ctx.drawImage(image, sx, sy, frameWidth, frameHeight, 0, 0, frameWidth, frameHeight);
```

## Notes

The `dance_*` animations use extracted frames from the video. The helper animations (`idle`, `wave`, `jump`, `spin`, `reminder_alert`, `sleepy`, and `celebrate`) are deterministic transforms and overlays made from those extracted frames, so the character design stays consistent with the source video.
