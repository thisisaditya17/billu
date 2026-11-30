import type { CSSProperties } from 'react';
import { getPetDefinition } from '../../shared/petTypes';
import { getPetStageMetrics } from '../../shared/petStage';
import { usePetWindowLayout } from '../pet/usePetWindowLayout';
import { usePetController } from '../pet/petController';
import { usePetHitTesting } from '../pet/usePetHitTesting';
import { OverlayStack } from './OverlayStack';
import { ReminderAlert } from './ReminderAlert';
import { SpeechBubble } from './SpeechBubble';
import { SpriteRenderer } from './SpriteRenderer';
import { TimerCompletionAlert } from './TimerCompletionAlert';
import { TimerBubble, useTimerBubbleVisible } from './TimerBubble';

export function BilluPet() {
  const {
    activeAnimation,
    activeState,
    dismissReminderAlert,
    snoozeReminderAlert,
    dismissTimerCompletionAlert,
    reminderAlert,
    reminderActionBusy,
    reminderActionError,
    speechMessage,
    settingsSnapshot,
    timerCompletionAlert,
    playbackId,
    maxCycles,
    isPaused,
    reducedMotion,
    napping,
    interactionHandlers,
    handleAnimationComplete,
    handleAnimationMissing,
    handleCommand
  } = usePetController();
  usePetHitTesting();
  const timerVisible = useTimerBubbleVisible();
  const stageMetrics = getPetStageMetrics(settingsSnapshot.petSize);
  const pet = getPetDefinition(settingsSnapshot.petId);
  const playShortcuts = pet.interactions.map((item) => `${item.key} for ${item.label.toLowerCase()}`).join(', ');
  const hasVisibleOverlay =
    Boolean(speechMessage) ||
    Boolean(reminderAlert) ||
    Boolean(timerCompletionAlert) ||
    timerVisible;
  const layoutContext = usePetWindowLayout(hasVisibleOverlay);

  return (
    <main
      className="pet-window"
      aria-label={pet.name}
      data-pet={pet.id}
      data-animation={activeState}
      data-reduced-motion={reducedMotion}
      data-napping={napping}
      data-paused={isPaused}
      style={
        {
          '--pet-size': `${stageMetrics.spriteSize}px`,
          '--pet-scale': stageMetrics.spriteScale,
          '--stage-padding-x': `${stageMetrics.paddingX}px`,
          '--stage-padding-top': `${stageMetrics.paddingTop}px`,
          '--stage-padding-bottom': `${stageMetrics.paddingBottom}px`
        } as CSSProperties
      }
    >
      <OverlayStack isVisible={hasVisibleOverlay} layoutContext={layoutContext} stageMetrics={stageMetrics}>
        <ReminderAlert reminder={reminderAlert} busy={reminderActionBusy} error={reminderActionError}
          onDismiss={dismissReminderAlert} onSnooze={snoozeReminderAlert} />
        <TimerCompletionAlert alert={timerCompletionAlert} onDismiss={dismissTimerCompletionAlert} />
        <SpeechBubble message={speechMessage} />
        <TimerBubble />
      </OverlayStack>
      <div
        className="pet-interaction-target"
        data-pet-interactive
        role="button"
        tabIndex={0}
        aria-label={napping ? `${pet.name} is napping. Press Enter to pet ${pet.name}, or W to wake.` : `${pet.name}. Enter to pet, Space for a trick. ${playShortcuts}. N to nap.`}
        aria-keyshortcuts="Enter Space B C S H N W"
        {...interactionHandlers}
        onKeyDown={(event) => {
          if (event.repeat || event.metaKey || event.ctrlKey || event.altKey) return;
          const command = event.key === 'Enter' ? 'pet' : event.key === ' ' ? 'surprise' :
            event.key.toLowerCase() === 'n' ? 'nap' : event.key.toLowerCase() === 'w' ? 'wake' :
            pet.interactions.find((item) => item.key.toLowerCase() === event.key.toLowerCase())?.command;
          if (command) { event.preventDefault(); handleCommand(command); }
        }}
      >
        <SpriteRenderer
          animation={activeAnimation}
          className="billu-sprite"
          speedMultiplier={settingsSnapshot.animationSpeed}
          playbackId={playbackId}
          maxCycles={maxCycles}
          isPaused={isPaused}
          reducedMotion={reducedMotion}
          onComplete={handleAnimationComplete}
          onMissing={handleAnimationMissing}
        />
      </div>
    </main>
  );
}
