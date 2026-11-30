import { PET_OVERLAY_MARGIN, type PetStageMetrics } from './petStage.js';

export type OverlayRect = {
  x: number;
  y: number;
  width: number;
  height: number;
};

export type OverlaySize = {
  width: number;
  height: number;
};

export type OverlayPlacement = 'above' | 'below' | 'left' | 'right';

export type PetWindowLayoutContext = {
  petWindowBounds: OverlayRect;
  screenWorkArea: OverlayRect;
};

export type OverlayPlacementInput = {
  petWindowBounds: OverlayRect;
  petStageMetrics: PetStageMetrics;
  screenWorkArea: OverlayRect;
  overlaySize: OverlaySize;
  preferredPlacement?: OverlayPlacement;
  gap?: number;
  screenMargin?: number;
};

export type OverlayPlacementResult = {
  placement: OverlayPlacement;
  x: number;
  y: number;
  maxWidth: number;
  maxHeight: number;
};

const DEFAULT_GAP = 10;
const DEFAULT_SCREEN_MARGIN = PET_OVERLAY_MARGIN;

export function computeOverlayPlacement(input: OverlayPlacementInput): OverlayPlacementResult {
  const gap = input.gap ?? DEFAULT_GAP;
  const screenMargin = input.screenMargin ?? DEFAULT_SCREEN_MARGIN;
  const catBounds = getCatScreenBounds(input.petWindowBounds, input.petStageMetrics);
  const available = getAvailableArea(input.petWindowBounds, input.screenWorkArea, screenMargin);
  // A stack taller than the available canvas must scroll; placement uses its fitted viewport.
  const overlaySize = { width: Math.min(input.overlaySize.width, available.width), height: Math.min(input.overlaySize.height, available.height) };
  const preferred = input.preferredPlacement ?? 'above';
  const candidates = getPlacementOrder(preferred, catBounds, input.screenWorkArea).flatMap(
    (placement) => {
      const unclamped = getCandidatePosition(placement, catBounds, overlaySize, gap);
      const clamped = clampToWorkArea(unclamped, overlaySize, available, 0);
      // Cross-axis edge positions reduce unavoidable overlap for tall stacks in a small canvas.
      const alternatives = placement === 'above' || placement === 'below'
        ? [{ ...clamped, x: available.x }, { ...clamped, x: available.x + available.width - overlaySize.width }]
        : [{ ...clamped, y: available.y }, { ...clamped, y: available.y + available.height - overlaySize.height }];
      return [clamped, ...alternatives].map((position) => ({
        placement, ...position,
        overlapArea: getOverlapArea({ ...position, ...overlaySize }, catBounds),
        preferredPenalty: placement === preferred ? 0 : 1,
        distance: Math.hypot(position.x - unclamped.x, position.y - unclamped.y)
      }));
    }
  );

  const best = candidates.sort((a, b) => {
    if (a.overlapArea !== b.overlapArea) {
      return a.overlapArea - b.overlapArea;
    }

    return a.preferredPenalty - b.preferredPenalty || a.distance - b.distance;
  })[0];

  return {
    placement: best.placement,
    x: Math.round(best.x - input.petWindowBounds.x),
    y: Math.round(best.y - input.petWindowBounds.y),
    maxWidth: available.width,
    maxHeight: available.height
  };
}

function getCatScreenBounds(windowBounds: OverlayRect, metrics: PetStageMetrics): OverlayRect {
  return {
    x: windowBounds.x + metrics.paddingX,
    y: windowBounds.y + metrics.paddingTop,
    width: metrics.spriteSize,
    height: metrics.spriteSize
  };
}

function getPlacementOrder(
  preferredPlacement: OverlayPlacement,
  catBounds: OverlayRect,
  workArea: OverlayRect
): OverlayPlacement[] {
  const horizontalFallback = catBounds.x + catBounds.width / 2 < workArea.x + workArea.width / 2 ? 'right' : 'left';
  const sideFallback = horizontalFallback === 'right' ? 'left' : 'right';

  if (preferredPlacement === 'above') {
    return ['above', 'below', horizontalFallback, sideFallback];
  }

  if (preferredPlacement === 'below') {
    return ['below', 'above', horizontalFallback, sideFallback];
  }

  return [preferredPlacement, preferredPlacement === 'left' ? 'right' : 'left', 'above', 'below'];
}

function getCandidatePosition(
  placement: OverlayPlacement,
  catBounds: OverlayRect,
  overlaySize: OverlaySize,
  gap: number
): Pick<OverlayRect, 'x' | 'y'> {
  if (placement === 'above') {
    return {
      x: catBounds.x + catBounds.width / 2 - overlaySize.width / 2,
      y: catBounds.y - overlaySize.height - gap
    };
  }

  if (placement === 'below') {
    return {
      x: catBounds.x + catBounds.width / 2 - overlaySize.width / 2,
      y: catBounds.y + catBounds.height + gap
    };
  }

  if (placement === 'left') {
    return {
      x: catBounds.x - overlaySize.width - gap,
      y: catBounds.y + catBounds.height / 2 - overlaySize.height / 2
    };
  }

  return {
    x: catBounds.x + catBounds.width + gap,
    y: catBounds.y + catBounds.height / 2 - overlaySize.height / 2
  };
}

function clampToWorkArea(
  position: Pick<OverlayRect, 'x' | 'y'>,
  overlaySize: OverlaySize,
  workArea: OverlayRect,
  margin: number
): Pick<OverlayRect, 'x' | 'y'> {
  return {
    x: clamp(position.x, workArea.x + margin, workArea.x + workArea.width - overlaySize.width - margin),
    y: clamp(position.y, workArea.y + margin, workArea.y + workArea.height - overlaySize.height - margin)
  };
}

function clamp(value: number, min: number, max: number): number {
  if (max < min) {
    return min;
  }

  return Math.min(max, Math.max(min, value));
}

function getOverlapArea(a: OverlayRect, b: OverlayRect): number {
  const overlapWidth = Math.max(0, Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x));
  const overlapHeight = Math.max(0, Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y));
  return overlapWidth * overlapHeight;
}

function getAvailableArea(window: OverlayRect, workArea: OverlayRect, margin: number): OverlayRect {
  const x = Math.max(window.x, workArea.x) + margin;
  const y = Math.max(window.y, workArea.y) + margin;
  return {
    x, y,
    width: Math.max(0, Math.min(window.x + window.width, workArea.x + workArea.width) - margin - x),
    height: Math.max(0, Math.min(window.y + window.height, workArea.y + workArea.height) - margin - y)
  };
}
