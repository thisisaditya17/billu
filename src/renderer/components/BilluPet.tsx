import type { CSSProperties } from 'react';
import { getPetStageMetrics } from '../../shared/petStage';
import { usePetWindowLayout } from '../pet/usePetWindowLayout';
import { usePetController } from '../pet/petController';
import { OverlayStack } from './OverlayStack';
import { ReminderAlert } from './ReminderAlert';
import { SpeechBubble } from './SpeechBubble';
import { SpriteRenderer } from './SpriteRenderer';
import { TimerCompletionAlert } from './TimerCompletionAlert';
import { TimerBubble } from './TimerBubble';

export function BilluPet() {
  const {
    activeAnimation,
    activeState,
    dismissReminderAlert,
    dismissTimerCompletionAlert,
    reminderAlert,
    speechMessage,
    settingsSnapshot,
    timerCompletionAlert,
    timerSnapshot,
    interactionHandlers,
    handleAnimationComplete,
    handleAnimationMissing
  } = usePetController();
  const stageMetrics = getPetStageMetrics(settingsSnapshot.petSize);
  const hasVisibleOverlay =
    Boolean(speechMessage) ||
    Boolean(reminderAlert) ||
    Boolean(timerCompletionAlert) ||
    (timerSnapshot.showTimerBubble && timerSnapshot.mode !== 'idle');
  const layoutContext = usePetWindowLayout(hasVisibleOverlay);

  return (
    <main
      className="pet-window"
      aria-label="Billu"
      data-animation={activeState}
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
        <ReminderAlert reminder={reminderAlert} onDismiss={dismissReminderAlert} />
        <TimerCompletionAlert alert={timerCompletionAlert} onDismiss={dismissTimerCompletionAlert} />
        <SpeechBubble message={speechMessage} />
        <TimerBubble timer={timerSnapshot} />
      </OverlayStack>
      <div className="pet-interaction-target" {...interactionHandlers}>
        <SpriteRenderer
          animation={activeAnimation}
          className="billu-sprite"
          speedMultiplier={settingsSnapshot.animationSpeed}
          onComplete={handleAnimationComplete}
          onMissing={handleAnimationMissing}
        />
      </div>
    </main>
  );
}
