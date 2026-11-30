import { APP_SETTINGS_LIMITS } from './settingsTypes.js';

export const SOURCE_SPRITE_SIZE = 256;
export const MAX_PET_OVERLAY_WIDTH = 280;
export const PET_OVERLAY_MARGIN = 8;
const MIN_OVERLAY_STAGE_PADDING_Y = 300;

export type PetStageMetrics = {
  spriteSize: number;
  spriteScale: number;
  paddingTop: number;
  paddingBottom: number;
  paddingX: number;
  windowWidth: number;
  windowHeight: number;
};

export function getPetStageMetrics(petSize: number): PetStageMetrics {
  const spriteSize = clampInteger(petSize, APP_SETTINGS_LIMITS.petSize.min, APP_SETTINGS_LIMITS.petSize.max);
  const paddingTop = Math.max(MIN_OVERLAY_STAGE_PADDING_Y, Math.round(spriteSize * 0.35));
  const paddingBottom = Math.max(MIN_OVERLAY_STAGE_PADDING_Y, Math.round(spriteSize * 0.15));
  const paddingX = Math.max(
    Math.round(spriteSize * 0.15),
    // At a screen edge only the cat plus one side's padding remain on-screen.
    MAX_PET_OVERLAY_WIDTH + PET_OVERLAY_MARGIN * 2 - spriteSize
  );

  return {
    spriteSize,
    spriteScale: spriteSize / SOURCE_SPRITE_SIZE,
    paddingTop,
    paddingBottom,
    paddingX,
    windowWidth: spriteSize + paddingX * 2,
    windowHeight: spriteSize + paddingTop + paddingBottom
  };
}

function clampInteger(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) {
    return min;
  }

  return Math.min(max, Math.max(min, Math.round(value)));
}
