import type { SpriteAnimation } from './animationRegistry';

/** Texture pixels and desktop points are independent, so a Retina pack stays the same size. */
export function getSpriteLayout(animation: SpriteAnimation) {
  const ratio = animation.pixelRatio && animation.pixelRatio > 0 ? animation.pixelRatio : 1;
  const frameWidth = animation.frameWidth / ratio;
  const frameHeight = animation.frameHeight / ratio;
  return { frameWidth, frameHeight, backgroundWidth: animation.columns * frameWidth, backgroundHeight: animation.rows * frameHeight };
}

export function getSpriteFramePosition(animation: SpriteAnimation, frameIndex: number) {
  const { frameWidth, frameHeight } = getSpriteLayout(animation);
  const frame = animation.sourceFrame ?? frameIndex;
  return { x: (frame % animation.columns) * frameWidth, y: Math.floor(frame / animation.columns) * frameHeight };
}
