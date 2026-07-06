import { useCallback, useEffect, useRef } from 'react';
import type { MouseEvent as ReactMouseEvent, PointerEvent as ReactPointerEvent } from 'react';

type InteractionCallbacks = {
  onHoverChange: (isHovering: boolean) => void;
  onSingleClick: () => void;
  onDoubleClick: () => void;
};

export type PetInteractionHandlers = {
  onPointerDown: (event: ReactPointerEvent<HTMLElement>) => void;
  onPointerMove: (event: ReactPointerEvent<HTMLElement>) => void;
  onPointerUp: (event: ReactPointerEvent<HTMLElement>) => void;
  onPointerCancel: (event: ReactPointerEvent<HTMLElement>) => void;
  onMouseEnter: () => void;
  onMouseLeave: () => void;
  onClick: (event: ReactMouseEvent<HTMLElement>) => void;
  onDoubleClick: (event: ReactMouseEvent<HTMLElement>) => void;
  onContextMenu: () => void;
};

const SINGLE_CLICK_DELAY_MS = 240;
const DRAG_THRESHOLD_PX = 4;

export function usePetInteractionHandlers(callbacks: InteractionCallbacks): PetInteractionHandlers {
  const pendingClickTimer = useRef<number | undefined>(undefined);
  const suppressNextClick = useRef(false);
  const dragState = useRef({
    isDragging: false,
    lastScreenX: 0,
    lastScreenY: 0,
    totalDistance: 0
  });

  const cancelPendingClick = useCallback(() => {
    if (pendingClickTimer.current) {
      window.clearTimeout(pendingClickTimer.current);
      pendingClickTimer.current = undefined;
    }
  }, []);

  useEffect(() => cancelPendingClick, [cancelPendingClick]);

  const stopDragging = useCallback((event: ReactPointerEvent<HTMLElement>) => {
    const state = dragState.current;

    if (!state.isDragging) {
      return;
    }

    state.isDragging = false;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }

    if (state.totalDistance > DRAG_THRESHOLD_PX) {
      suppressNextClick.current = true;
      window.setTimeout(() => {
        suppressNextClick.current = false;
      }, 0);
    }
  }, []);

  return {
    onPointerDown: (event) => {
      if (event.button !== 0) {
        cancelPendingClick();
        return;
      }

      cancelPendingClick();
      event.currentTarget.setPointerCapture(event.pointerId);
      dragState.current = {
        isDragging: true,
        lastScreenX: event.screenX,
        lastScreenY: event.screenY,
        totalDistance: 0
      };
    },
    onPointerMove: (event) => {
      const state = dragState.current;

      if (!state.isDragging) {
        return;
      }

      const deltaX = event.screenX - state.lastScreenX;
      const deltaY = event.screenY - state.lastScreenY;

      if (deltaX === 0 && deltaY === 0) {
        return;
      }

      state.lastScreenX = event.screenX;
      state.lastScreenY = event.screenY;
      state.totalDistance += Math.abs(deltaX) + Math.abs(deltaY);

      void window.billu.movePetWindowBy({ deltaX, deltaY }).catch(() => undefined);
    },
    onPointerUp: stopDragging,
    onPointerCancel: stopDragging,
    onMouseEnter: () => callbacks.onHoverChange(true),
    onMouseLeave: () => callbacks.onHoverChange(false),
    onClick: (event) => {
      if (event.button !== 0 || event.detail > 1 || suppressNextClick.current) {
        cancelPendingClick();
        return;
      }

      pendingClickTimer.current = window.setTimeout(() => {
        pendingClickTimer.current = undefined;
        callbacks.onSingleClick();
      }, SINGLE_CLICK_DELAY_MS);
    },
    onDoubleClick: (event) => {
      if (event.button !== 0) {
        return;
      }

      cancelPendingClick();
      callbacks.onDoubleClick();
    },
    onContextMenu: cancelPendingClick
  };
}
