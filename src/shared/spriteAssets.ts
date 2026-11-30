import type { PetId } from './petTypes.js';

export const SPRITE_ASSET_SCHEME = 'billu-asset';
export const SPRITE_ASSET_HOST = 'sprite-pack';
export const BILLY_ASSET_HOST = 'billy-pack';
export const SOUND_ASSET_HOST = 'sounds';

const SAFE_PATH_PATTERN = /^[a-z0-9_./-]+$/;

export function isSafeSpriteAssetPath(relativePath: string): boolean {
  if (!relativePath || relativePath.startsWith('/') || relativePath.includes('\\')) {
    return false;
  }

  if (!SAFE_PATH_PATTERN.test(relativePath)) {
    return false;
  }

  return !relativePath.split('/').some((part) => part === '..' || part === '');
}

export function toSpriteAssetUrl(relativePath: string, petId: PetId = 'billu'): string {
  if (!isSafeSpriteAssetPath(relativePath)) {
    throw new Error(`Unsafe sprite asset path: ${relativePath}`);
  }

  return `${SPRITE_ASSET_SCHEME}://${petId === 'billy' ? BILLY_ASSET_HOST : SPRITE_ASSET_HOST}/${relativePath}`;
}

export function toSoundAssetUrl(fileName: 'reminder.mp3' | 'timer.mp3'): string {
  return `${SPRITE_ASSET_SCHEME}://${SOUND_ASSET_HOST}/${fileName}`;
}
