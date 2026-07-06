import { BILLU_ANIMATIONS, getSpriteSourceRect } from './billuAnimations';

// Example: draw one animation frame on a canvas.
export function drawBillu(ctx: CanvasRenderingContext2D, image: HTMLImageElement, animationName: keyof typeof BILLU_ANIMATIONS, elapsedMs: number) {
  const anim = BILLU_ANIMATIONS[animationName];
  const frame = Math.floor((elapsedMs / 1000) * anim.fps);
  const { sx, sy, sw, sh } = getSpriteSourceRect(animationName, frame);
  ctx.clearRect(0, 0, anim.frameWidth, anim.frameHeight);
  ctx.drawImage(image, sx, sy, sw, sh, 0, 0, anim.frameWidth, anim.frameHeight);
}

// Suggested app behavior:
// mouseenter -> dance_smooth_24fps
// mouseleave -> idle
// click -> random one-shot: wave / jump / spin
// timer done -> celebrate
// reminder due -> reminder_alert
