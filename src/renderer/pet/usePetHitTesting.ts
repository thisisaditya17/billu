import { useEffect } from 'react';

/** Only the pet and visible controls should intercept desktop clicks. */
export function usePetHitTesting(): void {
  useEffect(() => {
    let interactive: boolean | undefined;
    let pressed = false;
    let lastPoint: { x: number; y: number } | undefined;
    const setInteractive = (value: boolean) => {
      if (interactive === value) return;
      interactive = value;
      void window.billu.setPetPointerInteractive(value).catch(() => { interactive = undefined; });
    };
    const isControl = (target: EventTarget | null) => target instanceof Element &&
      Boolean(target.closest('[data-pet-interactive], button, input, select, a'));
    const move = (event: MouseEvent) => {
      lastPoint = { x: event.clientX, y: event.clientY };
      setInteractive(pressed || isControl(document.elementFromPoint(event.clientX, event.clientY)));
    };
    const down = (event: MouseEvent) => { pressed = isControl(event.target); if (pressed) setInteractive(true); };
    const up = (event: MouseEvent) => { pressed = false; move(event); };
    const leave = () => { if (!pressed) setInteractive(false); };
    const blur = () => { pressed = false; setInteractive(false); };
    const focus = () => setInteractive(true);
    const unsubscribe = window.billu.onPetLifecycleChanged((state) => {
      interactive = undefined;
      pressed = false;
      if (state.visible && !state.suspended) {
        setInteractive(lastPoint ? isControl(document.elementFromPoint(lastPoint.x, lastPoint.y)) : false);
      }
    });
    document.addEventListener('mousemove', move);
    document.addEventListener('mousedown', down);
    document.addEventListener('mouseup', up);
    document.addEventListener('mouseleave', leave);
    document.addEventListener('focusin', focus);
    window.addEventListener('blur', blur);
    setInteractive(false);
    return () => {
      unsubscribe();
      document.removeEventListener('mousemove', move);
      document.removeEventListener('mousedown', down);
      document.removeEventListener('mouseup', up);
      document.removeEventListener('mouseleave', leave);
      document.removeEventListener('focusin', focus);
      window.removeEventListener('blur', blur);
      void window.billu.setPetPointerInteractive(true).catch(() => undefined);
    };
  }, []);
}
