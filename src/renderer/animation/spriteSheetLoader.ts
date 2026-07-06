import type { SpriteAnimation } from './animationRegistry';

export type SpriteSheetLoadStatus = 'loaded' | 'missing';

export type SpriteSheetLoadResult = {
  animation: SpriteAnimation;
  status: SpriteSheetLoadStatus;
};

const imageCache = new Map<string, Promise<SpriteSheetLoadStatus>>();

export function preloadSpriteSheet(animation: SpriteAnimation): Promise<SpriteSheetLoadStatus> {
  const cached = imageCache.get(animation.spriteUrl);

  if (cached) {
    return cached;
  }

  const loadPromise = new Promise<SpriteSheetLoadStatus>((resolve) => {
    const image = new Image();
    image.decoding = 'async';
    image.onload = () => resolve('loaded');
    image.onerror = () => resolve('missing');
    image.src = animation.spriteUrl;
  });

  imageCache.set(animation.spriteUrl, loadPromise);
  return loadPromise;
}

export async function preloadSpriteSheets(animations: SpriteAnimation[]): Promise<SpriteSheetLoadResult[]> {
  const results = await Promise.all(
    animations.map(async (animation) => ({
      animation,
      status: await preloadSpriteSheet(animation)
    }))
  );

  return results;
}
