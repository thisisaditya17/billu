import { useEffect, useState } from 'react';
import type { PetWindowLayoutContext } from '../../shared/overlayPlacement';

const LAYOUT_POLL_INTERVAL_MS = 250;

export function usePetWindowLayout(isActive: boolean): PetWindowLayoutContext | undefined {
  const [layoutContext, setLayoutContext] = useState<PetWindowLayoutContext | undefined>(undefined);

  useEffect(() => {
    let isCancelled = false;
    let pollTimer: number | undefined;

    const refreshLayout = () => {
      void window.billu
        .getPetWindowLayout()
        .then((nextLayoutContext) => {
          if (!isCancelled) {
            setLayoutContext(nextLayoutContext);
          }
        })
        .catch(() => undefined);
    };

    refreshLayout();

    if (isActive) {
      pollTimer = window.setInterval(refreshLayout, LAYOUT_POLL_INTERVAL_MS);
    }

    return () => {
      isCancelled = true;

      if (pollTimer) {
        window.clearInterval(pollTimer);
      }
    };
  }, [isActive]);

  return layoutContext;
}
