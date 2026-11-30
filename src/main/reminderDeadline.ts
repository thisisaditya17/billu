import { BrowserWindow, Notification, powerMonitor } from 'electron';
import { REMINDERS_CHANGED_CHANNEL, REMINDERS_DUE_CHANNEL } from '../shared/ipcChannels.js';
import { presentDueReminders } from '../shared/reminderState.js';
import { getAppSettings, getStoredReminders, setStoredReminders } from './store.js';
import { ReminderPresentations } from './reminderPresentations.js';

let dueTimer: ReturnType<typeof setTimeout> | undefined;
const presentations = new ReminderPresentations();

export function takePendingReminderPresentation() {
  return presentations.take(getStoredReminders());
}

export function initializeReminderDeadline(): void {
  powerMonitor.on('resume', reconcileInBackground);
  reconcileInBackground();
}

export function reconcileReminderDeadlines(): void {
  const result = presentDueReminders(getStoredReminders(), Date.now());
  if (result.due.length) {
    // Persist all occurrences first; window reloads cannot produce repeat cues.
    setStoredReminders(result.reminders);
    presentations.enqueue(result.due);
    for (const window of BrowserWindow.getAllWindows()) {
      if (window.isDestroyed()) continue;
      try {
        window.webContents.send(REMINDERS_CHANGED_CHANNEL);
        window.webContents.send(REMINDERS_DUE_CHANNEL, result.due);
      } catch { /* A closing renderer must not interrupt the remaining windows. */ }
    }
    if (getAppSettings().notificationsEnabled && Notification.isSupported()) {
      const body = result.due.length === 1 ? result.due[0].title : `${result.due.length} reminders are ready. Open Reminders to see them.`;
      try { new Notification({ title: 'Billu Reminder', body, silent: true }).show(); } catch { /* In-app pending reminders remain available. */ }
    }
  }
  scheduleReminderDeadline();
}

export function scheduleReminderDeadline(): void {
  if (dueTimer) clearTimeout(dueTimer);
  dueTimer = undefined;
  const next = getStoredReminders().find((reminder) => !reminder.completedAt && !reminder.presentedAt);
  if (!next) return;
  dueTimer = setTimeout(reconcileInBackground, Math.max(0, Math.min(Date.parse(next.triggerAt) - Date.now(), 2_147_483_647)));
}

function reconcileInBackground(): void {
  try { reconcileReminderDeadlines(); }
  catch {
    if (dueTimer) clearTimeout(dueTimer);
    dueTimer = setTimeout(reconcileInBackground, 5000);
  }
}
