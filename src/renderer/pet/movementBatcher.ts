import type { Movement } from './gestureRecognition';

type MovementBatcherOptions = {
  move: (movement: Movement) => void;
  schedule: (callback: () => void) => number;
  cancel: (id: number) => void;
};

/** Coalesce each paint's pointer events and respect the native IPC movement limit. */
export function createMovementBatcher(options: MovementBatcherOptions) {
  let pendingX = 0;
  let pendingY = 0;
  let scheduled: number | undefined;
  const flush = () => {
    if (scheduled !== undefined) options.cancel(scheduled);
    scheduled = undefined;
    while (pendingX !== 0 || pendingY !== 0) {
      const deltaX = Math.max(-240, Math.min(240, pendingX));
      const deltaY = Math.max(-240, Math.min(240, pendingY));
      pendingX -= deltaX;
      pendingY -= deltaY;
      options.move({ deltaX, deltaY });
    }
  };
  return {
    add: ({ deltaX, deltaY }: Movement) => {
      if (!Number.isFinite(deltaX) || !Number.isFinite(deltaY)) return;
      pendingX += deltaX;
      pendingY += deltaY;
      if (scheduled === undefined) scheduled = options.schedule(flush);
    },
    flush
  };
}
