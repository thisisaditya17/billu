import { useLayoutEffect, useRef } from 'react';
import type { AppAnimationState, SpriteAnimation } from '../animation/animationRegistry';
import { startFrameScheduler, type FrameScheduler } from '../animation/frameScheduler';
import { preloadSpriteSheet } from '../animation/spriteSheetLoader';
import { startSpriteMotion } from '../animation/spriteMotion';
import type { PetId } from '../../shared/petTypes';
import { getSpriteFramePosition, getSpriteLayout } from '../animation/spriteLayout';

type SpriteRendererProps = {
  animation?: SpriteAnimation;
  className?: string;
  speedMultiplier: number;
  playbackId?: number;
  maxCycles?: number;
  isPaused?: boolean;
  reducedMotion?: boolean;
  onComplete: (state: AppAnimationState, playbackId?: number) => void;
  onMissing: (state: AppAnimationState, petId?: PetId) => void;
};

export function SpriteRenderer({
  animation, className, speedMultiplier, playbackId, maxCycles, isPaused = false,
  reducedMotion = false, onComplete, onMissing
}: SpriteRendererProps) {
  const spriteRef = useRef<HTMLDivElement>(null);
  const scheduler = useRef<FrameScheduler | undefined>(undefined);
  const motion = useRef<Animation | undefined>(undefined);
  const progress = useRef({ key: '', value: 0, complete: false });
  const onCompleteRef = useRef(onComplete);
  const onMissingRef = useRef(onMissing);
  onCompleteRef.current = onComplete;
  onMissingRef.current = onMissing;
  useLayoutEffect(() => () => motion.current?.cancel(), []);

  // Reset offsets before painting a different sheet; a previous clip can have more rows.
  useLayoutEffect(() => {
    if (!animation || !spriteRef.current) {
      motion.current?.cancel();
      motion.current = undefined;
      return;
    }
    const key = `${animation.petId}:${animation.spriteUrl}:${animation.appState}:${playbackId ?? 0}`;
    const spriteElement = spriteRef.current;
    if (progress.current.key !== key) {
      motion.current?.cancel();
      motion.current = undefined;
      progress.current = { key, value: 0, complete: false };
    }
    if (reducedMotion) { motion.current?.cancel(); motion.current = undefined; }
    if (isPaused || progress.current.complete) return;
    let cancelled = false;
    void preloadSpriteSheet(animation).then((status) => {
      if (cancelled) return;
      if (status === 'missing') {
        onMissingRef.current(animation.appState, animation.petId);
        return;
      }
      // Keep the previous pose visible until the next sheet is decoded, then swap atomically.
      const layout = getSpriteLayout(animation);
      spriteElement.style.backgroundImage = `url("${animation.spriteUrl}")`;
      spriteElement.style.backgroundSize = `${layout.backgroundWidth}px ${layout.backgroundHeight}px`;
      motion.current?.cancel();
      motion.current = reducedMotion ? undefined : startSpriteMotion(spriteElement, animation, progress.current.value, maxCycles, speedMultiplier);
      scheduler.current = startFrameScheduler({
        frames: animation.frames,
        fps: animation.fps,
        frameDurationsMs: animation.frameDurationsMs,
        loop: animation.loop,
        speedMultiplier,
        maxCycles,
        reducedMotion,
        initialProgress: progress.current.value,
        onFrame: (frameIndex) => {
          const { x, y } = getSpriteFramePosition(animation, frameIndex);
          spriteElement.style.backgroundPosition = `-${x}px -${y}px`;
        },
        onComplete: () => {
          progress.current.complete = true;
          onCompleteRef.current(animation.appState, playbackId);
        }
      });
    });
    return () => {
      cancelled = true;
      motion.current?.pause();
      if (scheduler.current) {
        scheduler.current.stop();
        progress.current.value = scheduler.current.getProgress();
        scheduler.current = undefined;
      }
    };
  }, [animation, speedMultiplier, playbackId, maxCycles, isPaused, reducedMotion]);

  if (!animation) return <div className={className} aria-hidden="true" />;
  const layout = getSpriteLayout(animation);

  return (
    <div
      ref={spriteRef}
      className={className}
      aria-hidden="true"
      style={{
        backgroundRepeat: 'no-repeat',
        height: layout.frameHeight,
        width: layout.frameWidth
      }}
    />
  );
}
