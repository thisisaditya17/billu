import { useEffect, useState } from 'react';
import type { PetWindowLayoutContext } from '../../shared/overlayPlacement';

export function usePetWindowLayout(isActive: boolean): PetWindowLayoutContext | undefined {
  const [layoutContext, setLayoutContext] = useState<PetWindowLayoutContext | undefined>();

  useEffect(() => {
    let cancelled = false;
    let receivedEvent = false;
    const updateLayout = (next: PetWindowLayoutContext) => {
      if (cancelled) return;
      setLayoutContext((current) => JSON.stringify(current) === JSON.stringify(next) ? current : next);
    };
    const unsubscribe = window.billu.onPetWindowLayoutChanged((next) => {
      receivedEvent = true;
      updateLayout(next);
    });
    void window.billu.getPetWindowLayout().then((next) => {
      if (!receivedEvent) updateLayout(next);
    }).catch(() => undefined);

    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [isActive]);

  return layoutContext;
}
