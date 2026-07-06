import { useEffect, useRef } from 'react';
import type { AppAnimationState, SpriteAnimation } from '../animation/animationRegistry';
import { startFrameScheduler, type FrameScheduler } from '../animation/frameScheduler';
import { preloadSpriteSheet } from '../animation/spriteSheetLoader';

type SpriteRendererProps = {
  animation?: SpriteAnimation;
  className?: string;
  speedMultiplier: number;
  onComplete: (state: AppAnimationState) => void;
  onMissing: (state: AppAnimationState) => void;
};

export function SpriteRenderer({ animation, className, speedMultiplier, onComplete, onMissing }: SpriteRendererProps) {
  const spriteRef = useRef<HTMLDivElement>(null);
  const scheduler = useRef<FrameScheduler | undefined>(undefined);
  const onCompleteRef = useRef(onComplete);
  const onMissingRef = useRef(onMissing);

  onCompleteRef.current = onComplete;
  onMissingRef.current = onMissing;

  useEffect(() => {
    scheduler.current?.stop();
    scheduler.current = undefined;

    if (!animation || !spriteRef.current) {
      return undefined;
    }

    let isCancelled = false;
    const spriteElement = spriteRef.current;
    spriteElement.style.backgroundPosition = '0px 0px';

    void preloadSpriteSheet(animation).then((status) => {
      if (isCancelled) {
        return;
      }

      if (status === 'missing') {
        onMissingRef.current(animation.appState);
        return;
      }

      scheduler.current = startFrameScheduler({
        frames: animation.frames,
        fps: animation.fps,
        loop: animation.loop,
        speedMultiplier,
        onFrame: (frameIndex) => {
          const sx = (frameIndex % animation.columns) * animation.frameWidth;
          const sy = Math.floor(frameIndex / animation.columns) * animation.frameHeight;
          spriteElement.style.backgroundPosition = `-${sx}px -${sy}px`;
        },
        onComplete: () => onCompleteRef.current(animation.appState)
      });
    });

    return () => {
      isCancelled = true;
      scheduler.current?.stop();
      scheduler.current = undefined;
    };
  }, [animation, speedMultiplier]);

  if (!animation) {
    return <div className={className} aria-hidden="true" />;
  }

  return (
    <div
      ref={spriteRef}
      className={className}
      style={{
        backgroundImage: `url("${animation.spriteUrl}")`,
        backgroundRepeat: 'no-repeat',
        backgroundSize: `${animation.columns * animation.frameWidth}px ${animation.rows * animation.frameHeight}px`,
        height: animation.frameHeight,
        width: animation.frameWidth
      }}
    />
  );
}
