import type { Reminder } from '../../shared/reminderTypes';

type ReminderAlertProps = {
  reminder?: Reminder;
  onDismiss: () => void;
  onSnooze: () => void;
  busy?: boolean;
  error?: string;
};

export function ReminderAlert({ reminder, onDismiss, onSnooze, busy = false, error }: ReminderAlertProps) {
  if (!reminder) return null;
  return (
    <div className="reminder-alert" role="status" aria-live="polite" aria-busy={busy} data-pet-interactive>
      <span className="reminder-alert-label">Reminder</span>
      <strong>{reminder.title}</strong>
      <div className="reminder-alert-actions">
        <button type="button" aria-disabled={busy} onClick={() => { if (!busy) onDismiss(); }}>{busy ? 'Saving…' : 'Done'}</button>
        <button type="button" aria-disabled={busy} onClick={() => { if (!busy) onSnooze(); }}>Snooze 5 min</button>
      </div>
      {error && <small role="alert">{error}</small>}
    </div>
  );
}
