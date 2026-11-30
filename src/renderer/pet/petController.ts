import { useCallback, useMemo } from 'react';
import { usePetAlerts } from './usePetAlerts';
import { usePetBehavior } from './usePetBehavior';
import { usePetInteractionHandlers } from './interactionHandlers';

export function usePetController() {
  const behavior = usePetBehavior();
  const alerts = usePetAlerts({
    playReminder: behavior.playReminder,
    releaseReminder: behavior.releaseReminder,
    playCelebrate: behavior.playCelebrate
  }, !behavior.isPaused);
  const openSettings = useCallback(() => {
    void window.billu.openSettings().catch(() => undefined);
  }, []);
  const interactionHandlers = usePetInteractionHandlers(useMemo(() => ({
    onHoverChange: behavior.setHovering,
    onSingleClick: behavior.playRandomClickTrick,
    onDoubleClick: openSettings,
    onPetStroke: behavior.onPetStroke,
    onDragStart: behavior.onDragStart,
    onDragEnd: behavior.onDragEnd
  }), [behavior.setHovering, behavior.playRandomClickTrick, behavior.onPetStroke, behavior.onDragStart, behavior.onDragEnd, openSettings]));

  return {
    ...alerts,
    activeState: behavior.snapshot.activeState,
    activeAnimation: behavior.snapshot.activeAnimation,
    playbackId: behavior.snapshot.playbackId,
    maxCycles: behavior.snapshot.maxCycles,
    settingsSnapshot: behavior.settingsSnapshot,
    reducedMotion: behavior.reducedMotion,
    isPaused: behavior.isPaused,
    napping: behavior.napping,
    interactionHandlers,
    handleCommand: behavior.handleCommand,
    handleAnimationComplete: behavior.handleAnimationComplete,
    handleAnimationMissing: behavior.handleAnimationMissing
  };
}
