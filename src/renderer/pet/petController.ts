import { useCallback, useEffect, useMemo, useRef, useState, type MutableRefObject } from 'react';
import {
  CLICK_TRICK_STATES,
  type AppAnimationState,
  type ClickTrickAnimationState,
  getPreloadAnimations
} from '../animation/animationRegistry';
import { AnimationStateMachine, type AnimationMachineSnapshot } from '../animation/animationStateMachine';
import { preloadSpriteSheets } from '../animation/spriteSheetLoader';
import { audioService, type AudioHandle } from '../services/audioService';
import { reminderService } from '../services/reminderService';
import { settingsService } from '../services/settingsService';
import { speechBubbleService, type SpeechBubbleMessage } from '../services/speechBubbleService';
import { timerService, type TimerSnapshot } from '../services/timerService';
import { usePetInteractionHandlers } from './interactionHandlers';
import type { Reminder } from '../../shared/reminderTypes';
import type { AppSettings, IdleFrequency } from '../../shared/settingsTypes';

const REMINDER_ANIMATION_DURATION_MS = 5_600;
const REMINDER_ALERT_DURATION_MS = 60_000;
const REMINDER_SNOOZE_DURATION_MS = 60_000;
const SLEEPY_IDLE_DURATION_MS = 15_000;
const TIMER_COMPLETION_ALERT_DURATION_MS = 10_000;
const IDLE_FREQUENCY_DELAYS_MS = {
  high: 20_000,
  normal: 40_000,
  low: 60_000
} as const satisfies Record<Exclude<IdleFrequency, 'off'>, number>;

type TimerCompletionAlert = {
  id: number;
  text: string;
};

export function usePetController() {
  const machine = useRef(new AnimationStateMachine());
  const activeReminderAlert = useRef<Reminder | undefined>(undefined);
  const idleBehaviorTimer = useRef<number | undefined>(undefined);
  const idleReleaseTimer = useRef<number | undefined>(undefined);
  const isHovering = useRef(false);
  const reminderAlertQueue = useRef<Reminder[]>([]);
  const reminderAlertTimer = useRef<number | undefined>(undefined);
  const reminderReleaseTimer = useRef<number | undefined>(undefined);
  const reminderSound = useRef<AudioHandle | undefined>(undefined);
  const timerAlertId = useRef(0);
  const timerAlertTimer = useRef<number | undefined>(undefined);
  const timerSound = useRef<AudioHandle | undefined>(undefined);
  const [reminderAlert, setReminderAlert] = useState<Reminder | undefined>(undefined);
  const [snapshot, setSnapshot] = useState<AnimationMachineSnapshot>(() => machine.current.getSnapshot());
  const [speechMessage, setSpeechMessage] = useState<SpeechBubbleMessage | undefined>(() =>
    speechBubbleService.getSnapshot()
  );
  const [timerCompletionAlert, setTimerCompletionAlert] = useState<TimerCompletionAlert | undefined>(undefined);
  const [timerSnapshot, setTimerSnapshot] = useState<TimerSnapshot>(() => timerService.getSnapshot());
  const [settingsSnapshot, setSettingsSnapshot] = useState<AppSettings>(() => settingsService.getSnapshot());

  const commitSnapshot = useCallback((nextSnapshot: AnimationMachineSnapshot) => {
    setSnapshot((currentSnapshot) =>
      currentSnapshot.revision === nextSnapshot.revision ? currentSnapshot : nextSnapshot
    );
  }, []);

  const setHovering = useCallback(
    (nextIsHovering: boolean) => {
      isHovering.current = nextIsHovering;
      commitSnapshot(machine.current.setBaseState(nextIsHovering ? 'dance' : 'idle'));
    },
    [commitSnapshot]
  );

  const playRandomClickTrick = useCallback(() => {
    commitSnapshot(machine.current.playClickTrick(pickRandomClickTrick()));
  }, [commitSnapshot]);

  const openSettings = useCallback(() => {
    void window.billu.openSettings().catch(() => undefined);
  }, []);

  const playCelebrate = useCallback(() => {
    commitSnapshot(machine.current.playPriorityAnimation('celebrate'));
  }, [commitSnapshot]);

  const playReminder = useCallback(() => {
    if (reminderReleaseTimer.current) {
      window.clearTimeout(reminderReleaseTimer.current);
    }

    commitSnapshot(machine.current.playPriorityAnimation('reminder'));
    reminderReleaseTimer.current = window.setTimeout(() => {
      reminderReleaseTimer.current = undefined;
      releaseReminderAnimation();
    }, REMINDER_ANIMATION_DURATION_MS);
  }, [commitSnapshot]);

  function releaseReminderAnimation(): void {
    if (reminderReleaseTimer.current) {
      window.clearTimeout(reminderReleaseTimer.current);
      reminderReleaseTimer.current = undefined;
    }

    machine.current.setBaseState(isHovering.current ? 'dance' : 'idle');
    commitSnapshot(machine.current.releasePriorityAnimation('reminder'));
  }

  const queueReminderAlert = useCallback(
    (reminder: Reminder) => {
      if (activeReminderAlert.current) {
        reminderAlertQueue.current.push(reminder);
        return;
      }

      showReminderAlert(reminder);
    },
    [playReminder]
  );

  const dismissReminderAlert = useCallback(() => {
    const reminder = activeReminderAlert.current;

    if (!reminder) {
      return;
    }

    clearReminderAlert();
    void reminderService.dismissReminder(reminder.id).then(showNextReminderAlert);
  }, []);

  const dismissTimerCompletionAlert = useCallback(() => {
    clearTimerCompletionAlert();
  }, []);

  function showReminderAlert(reminder: Reminder): void {
    activeReminderAlert.current = reminder;
    setReminderAlert(reminder);
    showNotification('Billu Reminder', reminder.title);
    playReminder();
    reminderSound.current?.stop();
    reminderSound.current = audioService.play('reminder', { loop: true });

    if (reminderAlertTimer.current) {
      window.clearTimeout(reminderAlertTimer.current);
    }

    reminderAlertTimer.current = window.setTimeout(() => {
      const activeReminder = activeReminderAlert.current;

      if (!activeReminder || activeReminder.id !== reminder.id) {
        return;
      }

      clearReminderAlert();
      void reminderService.snoozeReminder(reminder.id, REMINDER_SNOOZE_DURATION_MS).then(showNextReminderAlert);
    }, REMINDER_ALERT_DURATION_MS);
  }

  function showNextReminderAlert(): void {
    const nextReminder = reminderAlertQueue.current.shift();

    if (nextReminder) {
      showReminderAlert(nextReminder);
    }
  }

  function clearReminderAlert(): void {
    if (reminderAlertTimer.current) {
      window.clearTimeout(reminderAlertTimer.current);
      reminderAlertTimer.current = undefined;
    }

    reminderSound.current?.stop();
    reminderSound.current = undefined;
    activeReminderAlert.current = undefined;
    setReminderAlert(undefined);
    releaseReminderAnimation();
  }

  function showTimerCompletionAlert(text: string): void {
    timerAlertId.current += 1;

    clearTimerCompletionAlert();
    timerSound.current = audioService.play('timer', { durationMs: TIMER_COMPLETION_ALERT_DURATION_MS });
    setTimerCompletionAlert({ id: timerAlertId.current, text: text.trim() });
    timerAlertTimer.current = window.setTimeout(clearTimerCompletionAlert, TIMER_COMPLETION_ALERT_DURATION_MS);
  }

  function clearTimerCompletionAlert(): void {
    if (timerAlertTimer.current) {
      window.clearTimeout(timerAlertTimer.current);
      timerAlertTimer.current = undefined;
    }

    timerSound.current?.stop();
    timerSound.current = undefined;
    setTimerCompletionAlert(undefined);
  }

  const handleAnimationComplete = useCallback(
    (_state: AppAnimationState) => {
      commitSnapshot(machine.current.completeActiveAnimation());
    },
    [commitSnapshot]
  );

  const handleAnimationMissing = useCallback(
    (state: AppAnimationState) => {
      commitSnapshot(machine.current.markAnimationMissing(state));
    },
    [commitSnapshot]
  );

  useEffect(() => {
    let isMounted = true;

    void preloadSpriteSheets(getPreloadAnimations()).then((results) => {
      if (!isMounted) {
        return;
      }

      for (const result of results) {
        if (result.status === 'missing') {
          commitSnapshot(machine.current.markAnimationMissing(result.animation.appState));
        }
      }
    });

    return () => {
      isMounted = false;
    };
  }, [commitSnapshot]);

  useEffect(() => {
    void timerService.initialize();

    return timerService.subscribe(() => {
      setTimerSnapshot(timerService.getSnapshot());
    });
  }, []);

  useEffect(() => {
    return speechBubbleService.subscribe(() => {
      setSpeechMessage(speechBubbleService.getSnapshot());
    });
  }, []);

  useEffect(() => {
    void settingsService.initialize();

    return settingsService.subscribe(() => {
      setSettingsSnapshot(settingsService.getSnapshot());
    });
  }, []);

  useEffect(() => {
    return window.billu.onTimerCommand((command) => timerService.handleCommand(command));
  }, []);

  useEffect(() => {
    return timerService.subscribeEvents((event) => {
      if (event.type === 'focusStarted') {
        speechBubbleService.enqueue('Time to Focus');
      } else if (event.type === 'focusCompleted') {
        showTimerCompletionAlert(
          event.nextBreakMode === 'longBreak' ? 'Focus complete. Long break time!' : 'Focus complete. Break time!'
        );
        showNotification('Billu', 'Focus session complete.');
        playCelebrate();
      } else if (event.type === 'breakCompleted') {
        showTimerCompletionAlert('Break complete. Ready for one more?');
        showNotification('Billu', 'Break complete.');
        playCelebrate();
      }
    });
  }, [playCelebrate]);

  useEffect(() => {
    void reminderService.initialize();

    return reminderService.subscribeEvents((event) => {
      if (event.type === 'reminderDue') {
        queueReminderAlert(event.reminder);
      }
    });
  }, [queueReminderAlert]);

  useEffect(() => {
    return () => {
      if (reminderReleaseTimer.current) {
        window.clearTimeout(reminderReleaseTimer.current);
        reminderReleaseTimer.current = undefined;
      }

      if (reminderAlertTimer.current) {
        window.clearTimeout(reminderAlertTimer.current);
        reminderAlertTimer.current = undefined;
      }

      reminderSound.current?.stop();
      reminderSound.current = undefined;
      activeReminderAlert.current = undefined;
      reminderAlertQueue.current = [];

      if (timerAlertTimer.current) {
        window.clearTimeout(timerAlertTimer.current);
        timerAlertTimer.current = undefined;
      }

      timerSound.current?.stop();
      timerSound.current = undefined;
    };
  }, []);

  useEffect(() => {
    let isCancelled = false;
    const delay = getIdleFrequencyDelay(settingsSnapshot.idleFrequency);
    clearIdleBehaviorTimers(idleBehaviorTimer, idleReleaseTimer);

    if (!delay) {
      return () => {
        isCancelled = true;
      };
    }

    const scheduleIdleBehavior = () => {
      idleBehaviorTimer.current = window.setTimeout(() => {
        if (isCancelled) {
          return;
        }

        if (!isHovering.current) {
          commitSnapshot(machine.current.setBaseState('sleepy'));
          idleReleaseTimer.current = window.setTimeout(() => {
            if (!isCancelled && !isHovering.current) {
              commitSnapshot(machine.current.setBaseState('idle'));
            }

            if (!isCancelled) {
              scheduleIdleBehavior();
            }
          }, SLEEPY_IDLE_DURATION_MS);
          return;
        }

        scheduleIdleBehavior();
      }, delay);
    };

    scheduleIdleBehavior();

    return () => {
      isCancelled = true;
      clearIdleBehaviorTimers(idleBehaviorTimer, idleReleaseTimer);
    };
  }, [commitSnapshot, settingsSnapshot.idleFrequency]);

  const interactionHandlers = usePetInteractionHandlers(
    useMemo(
      () => ({
        onHoverChange: setHovering,
        onSingleClick: playRandomClickTrick,
        onDoubleClick: openSettings
      }),
      [openSettings, playRandomClickTrick, setHovering]
    )
  );

  return {
    activeState: snapshot.activeState,
    activeAnimation: snapshot.activeAnimation,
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
  };
}

function pickRandomClickTrick(): ClickTrickAnimationState {
  return CLICK_TRICK_STATES[Math.floor(Math.random() * CLICK_TRICK_STATES.length)];
}

function showNotification(title: string, body: string): void {
  if (!settingsService.getSnapshot().notificationsEnabled) {
    return;
  }

  notificationQueue.push({ title, body });
  flushNotificationQueue();
}

const NOTIFICATION_GAP_MS = 1_200;
const notificationQueue: Array<{ title: string; body: string }> = [];
let notificationTimer: number | undefined;
let lastNotificationAt = 0;

function flushNotificationQueue(): void {
  if (notificationTimer || notificationQueue.length === 0) {
    return;
  }

  const delay = Math.max(0, NOTIFICATION_GAP_MS - (Date.now() - lastNotificationAt));
  notificationTimer = window.setTimeout(() => {
    notificationTimer = undefined;
    const notification = notificationQueue.shift();

    if (notification) {
      lastNotificationAt = Date.now();
      void window.billu.showNotification(notification).catch(() => undefined);
    }

    flushNotificationQueue();
  }, delay);
}

function getIdleFrequencyDelay(frequency: IdleFrequency): number | undefined {
  return frequency === 'off' ? undefined : IDLE_FREQUENCY_DELAYS_MS[frequency];
}

function clearIdleBehaviorTimers(
  idleBehaviorTimer: MutableRefObject<number | undefined>,
  idleReleaseTimer: MutableRefObject<number | undefined>
): void {
  if (idleBehaviorTimer.current) {
    window.clearTimeout(idleBehaviorTimer.current);
    idleBehaviorTimer.current = undefined;
  }

  if (idleReleaseTimer.current) {
    window.clearTimeout(idleReleaseTimer.current);
    idleReleaseTimer.current = undefined;
  }
}
