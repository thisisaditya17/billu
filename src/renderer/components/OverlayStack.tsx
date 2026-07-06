import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import {
  computeOverlayPlacement,
  type OverlayPlacement,
  type OverlaySize,
  type PetWindowLayoutContext
} from '../../shared/overlayPlacement';
import type { PetStageMetrics } from '../../shared/petStage';

type OverlayStackProps = {
  children: ReactNode;
  isVisible: boolean;
  layoutContext?: PetWindowLayoutContext;
  preferredPlacement?: OverlayPlacement;
  stageMetrics: PetStageMetrics;
};

export function OverlayStack({
  children,
  isVisible,
  layoutContext,
  preferredPlacement = 'above',
  stageMetrics
}: OverlayStackProps) {
  const stackRef = useRef<HTMLDivElement>(null);
  const [stackSize, setStackSize] = useState<OverlaySize | undefined>(undefined);
  const placement = useMemo(() => {
    if (!layoutContext || !stackSize) {
      return undefined;
    }

    return computeOverlayPlacement({
      petWindowBounds: layoutContext.petWindowBounds,
      petStageMetrics: stageMetrics,
      screenWorkArea: layoutContext.screenWorkArea,
      overlaySize: stackSize,
      preferredPlacement
    });
  }, [layoutContext, preferredPlacement, stackSize, stageMetrics]);
  const style = {
    left: placement ? `${placement.x}px` : 0,
    top: placement ? `${placement.y}px` : 0,
    visibility: placement ? undefined : 'hidden'
  } satisfies CSSProperties;

  useEffect(() => {
    if (!stackRef.current) {
      return undefined;
    }

    const updateSize = () => {
      if (!stackRef.current) {
        return;
      }

      const bounds = stackRef.current.getBoundingClientRect();
      setStackSize({
        width: Math.ceil(bounds.width),
        height: Math.ceil(bounds.height)
      });
    };
    const resizeObserver = new ResizeObserver(updateSize);

    updateSize();
    resizeObserver.observe(stackRef.current);

    return () => resizeObserver.disconnect();
  }, [children]);

  if (!isVisible) {
    return null;
  }

  return (
    <div
      ref={stackRef}
      className="pet-overlay-stack"
      data-placement={placement?.placement ?? preferredPlacement}
      style={style}
    >
      {children}
    </div>
  );
}
