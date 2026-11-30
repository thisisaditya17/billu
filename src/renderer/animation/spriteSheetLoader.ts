import type { SpriteAnimation } from './animationRegistry';

export type SpriteSheetLoadStatus = 'loaded' | 'missing';

export type SpriteSheetLoadResult = {
  animation: SpriteAnimation;
  status: SpriteSheetLoadStatus;
};

const imageCache = new Map<string, Promise<SpriteSheetLoadStatus>>();
// Keep decoded images alive so a first CSS background swap does not wait for another decode.
const decodedImages = new Map<string, HTMLImageElement>();

export function preloadSpriteSheet(animation: SpriteAnimation): Promise<SpriteSheetLoadStatus> {
  const cached = imageCache.get(animation.spriteUrl);

  if (cached) {
    return cached;
  }

  const loadPromise = new Promise<SpriteSheetLoadStatus>((resolve) => {
    const image = new Image();
    let finished = false;
    const finish = (status: SpriteSheetLoadStatus) => {
      if (finished) return;
      finished = true;
      clearTimeout(deadline);
      image.onload = null;
      image.onerror = null;
      if (status === 'loaded') decodedImages.set(animation.spriteUrl, image);
      resolve(status);
    };
    const deadline = setTimeout(() => finish('missing'), 10_000);
    image.decoding = 'async';
    image.onload = () => {
      void image.decode().then(() => finish('loaded')).catch(() => finish('missing'));
    };
    image.onerror = () => finish('missing');
    image.src = animation.spriteUrl;
  }).then((status) => {
    if (status === 'missing') imageCache.delete(animation.spriteUrl);
    return status;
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
