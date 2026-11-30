import { useCallback, useEffect, useRef, useState } from 'react';
import type { Reminder } from '../../shared/reminderTypes';
import { REMINDER_SNOOZE_MS } from '../../shared/reminderState';
import type { TimerCompletionMessage } from '../components/TimerCompletionAlert';
import { audioService, type AudioHandle } from '../services/audioService';
import { reminderService } from '../services/reminderService';
import { speechBubbleService, type SpeechBubbleMessage } from '../services/speechBubbleService';
import { updateReadyMessage } from '../../shared/updateTypes';
import { timerService } from '../services/timerService';
import { settingsService } from '../services/settingsService';

const ALERT_DURATION_MS = 12_000;
const SOUND_DURATION_MS = 1_500;
const REMINDER_ANIMATION_MS = 5_600;

type PetAlertActions = {
  playReminder: () => void;
  releaseReminder: () => void;
  playCelebrate: () => void;
};

type AlertControls = { done: () => void; snooze: () => void; dismissTimer: () => void; setVisible: (visible: boolean) => void };

export function usePetAlerts(actions: PetAlertActions, isVisible: boolean) {
  const callbacks = useRef(actions);
  callbacks.current = actions;
  const controls = useRef<AlertControls | undefined>(undefined);
  const [reminderAlert, setReminderAlert] = useState<Reminder>();
  const [reminderActionBusy, setReminderActionBusy] = useState(false);
  const [reminderActionError, setReminderActionError] = useState('');
  const [timerCompletionAlert, setTimerCompletionAlert] = useState<TimerCompletionMessage>();
  const [speechMessage, setSpeechMessage] = useState<SpeechBubbleMessage | undefined>(() => speechBubbleService.getSnapshot());

  useEffect(() => {
    let activeReminder: Reminder | undefined;
    let reminderTimer: number | undefined;
    let releaseTimer: number | undefined;
    let timerAlertTimer: number | undefined;
    let sound: AudioHandle | undefined;
    let timerId = 0;
    let lastCueAt = -Infinity;
    let visible = false;
    let mounted = true;
    let resolvingReminder = false;
    let queuedReminder: Reminder | undefined;
    let queuedTimerText: string | undefined;

    const stopSound = () => { sound?.stop(); sound = undefined; };
    const cue = (type: 'reminder' | 'timer') => {
      if (!settingsService.getSnapshot().soundEnabled) return;
      if (Date.now() - lastCueAt < 30_000) return;
      lastCueAt = Date.now();
      stopSound();
      sound = audioService.play(type, { durationMs: SOUND_DURATION_MS });
    };
    const clearReminder = () => {
      window.clearTimeout(reminderTimer);
      window.clearTimeout(releaseTimer);
      reminderTimer = undefined;
      releaseTimer = undefined;
      activeReminder = undefined;
      setReminderAlert(undefined);
      setReminderActionError('');
      callbacks.current.releaseReminder();
      stopSound();
      if (visible && queuedTimerText) showTimerCompletion(queuedTimerText);
    };
    const clearTimer = () => {
      window.clearTimeout(timerAlertTimer);
      timerAlertTimer = undefined;
      setTimerCompletionAlert(undefined);
      stopSound();
    };
    const resolveReminder = async (action: 'done' | 'snooze') => {
      const reminder = activeReminder;
      if (!reminder || resolvingReminder) return;
      resolvingReminder = true;
      setReminderActionBusy(true);
      setReminderActionError('');
      window.clearTimeout(reminderTimer);
      const saved = await (action === 'done' ? reminderService.dismissReminder(reminder.id) :
        reminderService.snoozeReminder(reminder.id, REMINDER_SNOOZE_MS)).catch(() => false);
      resolvingReminder = false;
      if (!mounted) return;
      setReminderActionBusy(false);
      if (activeReminder?.id !== reminder.id || activeReminder.triggerAt !== reminder.triggerAt) return;
      if (saved) clearReminder();
      else {
        setReminderActionError('Could not save. Please try again.');
        reminderTimer = window.setTimeout(clearReminder, ALERT_DURATION_MS);
      }
    };

    const showQueuedReminder = () => {
      if (!visible || activeReminder || !queuedReminder) return;
      const reminder = queuedReminder;
      queuedReminder = undefined;
      clearTimer();
      speechBubbleService.clear();
      activeReminder = reminder;
      setReminderActionError('');
      setReminderAlert(reminder);
      callbacks.current.playReminder();
      cue('reminder');
      releaseTimer = window.setTimeout(() => callbacks.current.releaseReminder(), REMINDER_ANIMATION_MS);
      // Passive expiry only hides the bubble. The occurrence stays pending until Done or Snooze.
      reminderTimer = window.setTimeout(clearReminder, ALERT_DURATION_MS);
    };
    const showTimerCompletion = (text: string) => {
      if (!visible || activeReminder) { queuedTimerText = text; return; }
      queuedTimerText = undefined;
      clearTimer();
      setTimerCompletionAlert({ id: ++timerId, text });
      callbacks.current.playCelebrate();
      cue('timer');
      timerAlertTimer = window.setTimeout(clearTimer, ALERT_DURATION_MS);
    };
    const setVisible = (next: boolean) => {
      visible = next;
      if (visible) {
        showQueuedReminder();
        if (queuedTimerText) showTimerCompletion(queuedTimerText);
      }
      else { if (activeReminder) clearReminder(); clearTimer(); }
    };
    controls.current = { done: () => { void resolveReminder('done'); }, snooze: () => { void resolveReminder('snooze'); },
      dismissTimer: clearTimer, setVisible };

    const unsubscribers = [
      speechBubbleService.subscribe(() => setSpeechMessage(speechBubbleService.getSnapshot())),
      reminderService.subscribe(() => {
        if (queuedReminder) {
          const queued = queuedReminder;
          queuedReminder = reminderService.getSnapshot().find((item) => item.id === queued.id && item.triggerAt === queued.triggerAt && !item.completedAt && item.presentedAt);
        }
        if (!activeReminder) return;
        const updated = reminderService.getSnapshot().find((item) => item.id === activeReminder?.id);
        if (!updated || updated.completedAt || !updated.presentedAt || updated.triggerAt !== activeReminder.triggerAt) clearReminder();
        else { activeReminder = updated; setReminderAlert(updated); }
      }),
      reminderService.subscribeEvents(({ reminder }) => {
        // An overlapping batch is available in Reminders; it must not create a noisy queue.
        if (activeReminder) return;
        queuedReminder = reminder;
        showQueuedReminder();
      }),
      timerService.subscribeEvents((event) => {
        if (event.type === 'focusStarted') {
          if (visible && !activeReminder) speechBubbleService.enqueue('Time to focus. I’m right here.');
          return;
        }
        if (event.type !== 'focusCompleted' && event.type !== 'breakCompleted') return;
        speechBubbleService.clear();
        showTimerCompletion(event.type === 'focusCompleted' ? 'Focus complete. Break time!' : 'Break complete. Ready for one more?');
      }),
      window.billu.onTimerCommand((command) => timerService.handleCommand(command)),
      window.billu.onUpdateReady((notice) => {
        if (visible && !activeReminder) speechBubbleService.enqueue(updateReadyMessage(notice), 6_500);
      })
    ];
    // Register event listeners before load can reconcile a pending completion.
    void reminderService.initialize().catch(() => undefined);
    void timerService.initialize().catch(() => undefined);

    return () => {
      mounted = false;
      for (const unsubscribe of unsubscribers) unsubscribe();
      window.clearTimeout(reminderTimer);
      window.clearTimeout(releaseTimer);
      window.clearTimeout(timerAlertTimer);
      stopSound();
      controls.current = undefined;
    };
  }, []);

  useEffect(() => controls.current?.setVisible(isVisible), [isVisible]);

  const dismissReminderAlert = useCallback(() => controls.current?.done(), []);
  const snoozeReminderAlert = useCallback(() => controls.current?.snooze(), []);
  const dismissTimerCompletionAlert = useCallback(() => controls.current?.dismissTimer(), []);
  return { reminderAlert, reminderActionBusy, reminderActionError, dismissReminderAlert, snoozeReminderAlert,
    timerCompletionAlert, dismissTimerCompletionAlert, speechMessage };
}
