import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import {
  computeOverlayPlacement,
  type OverlayPlacement,
  type OverlaySize,
  type PetWindowLayoutContext
} from '../../shared/overlayPlacement';
import type { PetStageMetrics } from '../../shared/petStage';

type PetOverlayProps = {
  children: ReactNode;
  className: string;
  isVisible: boolean;
  layoutContext?: PetWindowLayoutContext;
  preferredPlacement?: OverlayPlacement;
  stageMetrics: PetStageMetrics;
  onClick?: () => void;
  role?: string;
  ariaLive?: 'off' | 'polite' | 'assertive';
};

export function PetOverlay({
  children,
  className,
  isVisible,
  layoutContext,
  preferredPlacement = 'above',
  stageMetrics,
  onClick,
  role,
  ariaLive
}: PetOverlayProps) {
  const overlayRef = useRef<HTMLDivElement>(null);
  const [overlaySize, setOverlaySize] = useState<OverlaySize | undefined>(undefined);
  const placement = useMemo(() => {
    if (!layoutContext || !overlaySize) {
      return undefined;
    }

    return computeOverlayPlacement({
      petWindowBounds: layoutContext.petWindowBounds,
      petStageMetrics: stageMetrics,
      screenWorkArea: layoutContext.screenWorkArea,
      overlaySize,
      preferredPlacement
    });
  }, [layoutContext, overlaySize, preferredPlacement, stageMetrics]);
  const style = {
    left: placement ? `${placement.x}px` : 0,
    top: placement ? `${placement.y}px` : 0,
    visibility: placement ? undefined : 'hidden'
  } satisfies CSSProperties;

  useEffect(() => {
    if (!overlayRef.current) {
      return undefined;
    }

    const updateSize = () => {
      if (!overlayRef.current) {
        return;
      }

      const bounds = overlayRef.current.getBoundingClientRect();
      setOverlaySize({
        width: Math.ceil(bounds.width),
        height: Math.ceil(bounds.height)
      });
    };
    const resizeObserver = new ResizeObserver(updateSize);

    updateSize();
    resizeObserver.observe(overlayRef.current);

    return () => resizeObserver.disconnect();
  }, []);

  return (
    <div
      ref={overlayRef}
      className={`pet-overlay ${className}`}
      data-visible={isVisible}
      data-placement={placement?.placement ?? preferredPlacement}
      style={style}
      onClick={onClick}
      role={role}
      aria-live={ariaLive}
    >
      {children}
    </div>
  );
}
