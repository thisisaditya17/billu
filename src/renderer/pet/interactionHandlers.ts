import { useEffect, useRef } from 'react';
import type { MouseEvent as ReactMouseEvent, PointerEvent as ReactPointerEvent } from 'react';
import { DragRecognizer, PetStrokeRecognizer, type Movement } from './gestureRecognition';
import { ClickRecognizer } from './clickRecognition';
import { createMovementBatcher } from './movementBatcher';

type InteractionCallbacks = {
  onHoverChange: (isHovering: boolean) => void;
  onSingleClick: () => void;
  onDoubleClick: () => void;
  onPetStroke?: () => void;
  onDragStart?: () => void;
  onDragEnd?: (cancelled?: boolean) => void;
};

type PointerEvent = ReactPointerEvent<HTMLElement>;
export type PetInteractionHandlers = {
  onPointerDown: (event: PointerEvent) => void;
  onPointerMove: (event: PointerEvent) => void;
  onPointerUp: (event: PointerEvent) => void;
  onPointerCancel: (event: PointerEvent) => void;
  onLostPointerCapture: (event: PointerEvent) => void;
  onMouseEnter: () => void;
  onMouseLeave: () => void;
  onClick: (event: ReactMouseEvent<HTMLElement>) => void;
  onDoubleClick: (event: ReactMouseEvent<HTMLElement>) => void;
  onContextMenu: () => void;
};

type InteractionPlatform = {
  now: () => number;
  timeout: (callback: () => void, delay: number) => number;
  cancelTimeout: (id: number) => void;
  frame: (callback: () => void) => number;
  cancelFrame: (id: number) => void;
  move: (movement: Movement) => void;
};

const browserPlatform: InteractionPlatform = {
  now: () => performance.now(),
  timeout: (callback, delay) => window.setTimeout(callback, delay),
  cancelTimeout: (id) => window.clearTimeout(id),
  frame: (callback) => window.requestAnimationFrame(callback),
  cancelFrame: (id) => window.cancelAnimationFrame(id),
  move: (delta) => { void window.billu.movePetWindowBy(delta).catch(() => undefined); }
};

export function usePetInteractionHandlers(callbacks: InteractionCallbacks): PetInteractionHandlers {
  const callbacksRef = useRef(callbacks);
  callbacksRef.current = callbacks;
  const interaction = useRef<ReturnType<typeof createPetInteractionHandlers> | undefined>(undefined);
  if (!interaction.current) interaction.current = createPetInteractionHandlers(() => callbacksRef.current);
  useEffect(() => {
    const current = interaction.current!;
    const onBlur = () => { current.cancel(); callbacksRef.current.onHoverChange(false); };
    window.addEventListener('blur', onBlur);
    return () => { window.removeEventListener('blur', onBlur); current.cancel(); };
  }, []);
  return interaction.current.handlers;
}

/** Imperative recognition is separate from React so pointer cancellation can be verified directly. */
export function createPetInteractionHandlers(getCallbacks: () => InteractionCallbacks, platform = browserPlatform) {
  let pointerId: number | undefined;
  const drag = new DragRecognizer();
  const stroke = new PetStrokeRecognizer();
  const click = new ClickRecognizer({
    schedule: platform.timeout, cancel: platform.cancelTimeout,
    onSingleClick: () => getCallbacks().onSingleClick(),
    onDoubleClick: () => getCallbacks().onDoubleClick()
  });
  const movement = createMovementBatcher({ move: platform.move, schedule: platform.frame, cancel: platform.cancelFrame });
  const endDrag = (cancelled = false) => {
    movement.flush();
    pointerId = undefined;
    if (drag.finish()) { click.suppress(); getCallbacks().onDragEnd?.(cancelled); }
  };
  const cancel = () => { click.suppress(); endDrag(true); stroke.reset(); };
  const updateDrag = (event: PointerEvent) => {
    if (event.pointerId !== pointerId) return;
    const wasDragging = drag.isDragging;
    const delta = drag.move({ x: event.screenX, y: event.screenY });
    if (delta) {
      if (!wasDragging) { click.suppress(); getCallbacks().onDragStart?.(); }
      movement.add(delta);
    }
  };
  const releaseCapture = (event: PointerEvent) => {
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
  };
  const handlers: PetInteractionHandlers = {
    onPointerDown: (event) => {
      stroke.reset();
      if (event.button !== 0 || !event.isPrimary) { cancel(); return; }
      click.press();
      pointerId = event.pointerId;
      drag.start({ x: event.screenX, y: event.screenY });
      event.currentTarget.setPointerCapture(event.pointerId);
    },
    onPointerMove: (event) => {
      if (drag.isPressed) { updateDrag(event); return; }
      if (click.hasPending || !getCallbacks().onPetStroke) { stroke.reset(); return; }
      const rect = event.currentTarget.getBoundingClientRect();
      if (stroke.sample({
        x: event.clientX - rect.left, y: event.clientY - rect.top,
        width: rect.width, height: rect.height, buttons: event.buttons, now: platform.now()
      })) getCallbacks().onPetStroke?.();
    },
    onPointerUp: (event) => {
      if (event.pointerId !== pointerId) return;
      updateDrag(event);
      endDrag();
      releaseCapture(event);
    },
    onPointerCancel: (event) => {
      if (event.pointerId !== pointerId) return;
      cancel();
      releaseCapture(event);
    },
    onLostPointerCapture: (event) => { if (event.pointerId === pointerId) cancel(); },
    onMouseEnter: () => getCallbacks().onHoverChange(true),
    onMouseLeave: () => { stroke.reset(); getCallbacks().onHoverChange(false); },
    onClick: (event) => click.click(event.button, event.detail),
    onDoubleClick: (event) => click.doubleClick(event.button),
    onContextMenu: cancel
  };
  return { handlers, cancel };
}
