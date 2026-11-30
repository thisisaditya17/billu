import { screen } from 'electron';
import type { Point, Rectangle } from 'electron';
import type { PetWindowLayoutContext } from '../shared/overlayPlacement.js';
import { getPetStageMetrics } from '../shared/petStage.js';

const DEFAULT_SCREEN_MARGIN = 32;

export function getPetWindowSizeForPetSize(petSize: number): Pick<Rectangle, 'width' | 'height'> {
  const metrics = getPetStageMetrics(petSize);

  return {
    width: metrics.windowWidth,
    height: metrics.windowHeight
  };
}

/** Symmetric transparent padding grows around the cat, without moving its center. */
export function resizePetWindowBounds(bounds: Rectangle, petSize: number): Rectangle {
  const size = getPetWindowSizeForPetSize(petSize);
  return {
    ...size,
    x: Math.round(bounds.x + (bounds.width - size.width) / 2),
    y: Math.round(bounds.y + (bounds.height - size.height) / 2)
  };
}

export function getDefaultPetWindowBounds(petSize: number): Rectangle {
  const metrics = getPetStageMetrics(petSize);
  const workArea = screen.getPrimaryDisplay().workArea;

  return clampPetWindowBounds(
    {
      width: metrics.windowWidth,
      height: metrics.windowHeight,
      x: Math.round(workArea.x + workArea.width - metrics.paddingX - metrics.spriteSize - DEFAULT_SCREEN_MARGIN),
      y: Math.round(workArea.y + workArea.height - metrics.paddingTop - metrics.spriteSize - DEFAULT_SCREEN_MARGIN)
    },
    petSize
  );
}

export function clampPetWindowBounds(bounds: Rectangle, petSize: number): Rectangle {
  const metrics = getPetStageMetrics(petSize);
  const nextBounds = {
    width: metrics.windowWidth,
    height: metrics.windowHeight,
    x: Math.round(bounds.x),
    y: Math.round(bounds.y)
  };
  const workArea = screen.getDisplayNearestPoint(getVisiblePetCenter(nextBounds, petSize)).workArea;

  return {
    ...nextBounds,
    x: clampCoordinate(
      nextBounds.x,
      workArea.x - metrics.paddingX,
      workArea.x + workArea.width - metrics.paddingX - metrics.spriteSize
    ),
    y: clampCoordinate(
      nextBounds.y,
      workArea.y - metrics.paddingTop,
      workArea.y + workArea.height - metrics.paddingTop - metrics.spriteSize
    )
  };
}

export function isVisibleOnAnyDisplay(bounds: Rectangle, petSize: number): boolean {
  const visiblePetBounds = getVisiblePetBounds(bounds, petSize);
  return screen.getAllDisplays().some((display) => intersects(visiblePetBounds, display.workArea));
}

export function getPetWindowLayoutContext(bounds: Rectangle, petSize: number): PetWindowLayoutContext {
  const workArea = screen.getDisplayNearestPoint(getVisiblePetCenter(bounds, petSize)).workArea;

  return {
    petWindowBounds: toOverlayRect(bounds),
    screenWorkArea: toOverlayRect(workArea)
  };
}

function getVisiblePetBounds(bounds: Rectangle, petSize: number): Rectangle {
  const metrics = getPetStageMetrics(petSize);

  return {
    x: Math.round(bounds.x + metrics.paddingX),
    y: Math.round(bounds.y + metrics.paddingTop),
    width: metrics.spriteSize,
    height: metrics.spriteSize
  };
}

function getVisiblePetCenter(bounds: Rectangle, petSize: number): Point {
  const visiblePetBounds = getVisiblePetBounds(bounds, petSize);

  return {
    x: Math.round(visiblePetBounds.x + visiblePetBounds.width / 2),
    y: Math.round(visiblePetBounds.y + visiblePetBounds.height / 2)
  };
}

function toOverlayRect(bounds: Rectangle): PetWindowLayoutContext['petWindowBounds'] {
  return {
    x: Math.round(bounds.x),
    y: Math.round(bounds.y),
    width: Math.round(bounds.width),
    height: Math.round(bounds.height)
  };
}

function clampCoordinate(value: number, min: number, max: number): number {
  if (max < min) {
    return min;
  }

  return Math.min(max, Math.max(min, value));
}

function intersects(a: Rectangle, b: Rectangle): boolean {
  return a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;
}
