import { useRef, useState } from 'react';
import type { Reminder } from '../../shared/reminderTypes';
import { dismissReminder, snoozeReminder } from '../../shared/reminderState';
import { updateStoredReminder } from '../store/appStore';

type ReminderListProps = {
  reminders: Reminder[];
};

export function ReminderList({ reminders }: ReminderListProps) {
  const pendingReminders = reminders.filter((reminder) => !reminder.completedAt && reminder.presentedAt);
  const activeReminders = reminders.filter((reminder) => !reminder.completedAt && !reminder.presentedAt);
  const completedReminders = reminders.filter((reminder) => reminder.completedAt).slice(-3);

  return (
    <section className="reminder-list" aria-label="Reminders">
      {pendingReminders.length > 0 && (
        <>
          <h2>Pending</h2>
          <p className="reminder-empty">Ready when you are. Your cat will keep these here quietly.</p>
          {pendingReminders.map((reminder) => <ReminderRow key={reminder.id} reminder={reminder} />)}
        </>
      )}
      <h2>Upcoming</h2>
      {activeReminders.length === 0 ? (
        <p className="reminder-empty">No upcoming reminders.</p>
      ) : (
        activeReminders.map((reminder) => <ReminderRow key={reminder.id} reminder={reminder} />)
      )}

      {completedReminders.length > 0 && (
        <>
          <h2>Completed</h2>
          {completedReminders.map((reminder) => (
            <ReminderRow key={reminder.id} reminder={reminder} />
          ))}
        </>
      )}
    </section>
  );
}

function ReminderRow({ reminder }: { reminder: Reminder }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const pending = useRef(false);
  const isPending = Boolean(reminder.presentedAt && !reminder.completedAt);
  const resolve = async (action: 'done' | 'snooze') => {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setError('');
    try {
      const updated = await updateStoredReminder(action === 'done' ? dismissReminder(reminder) : snoozeReminder(reminder));
      if (!updated) setError('Could not save. Please try again.');
    } catch { setError('Could not save. Please try again.'); }
    finally { pending.current = false; setBusy(false); }
  };
  return (
    <article className="reminder-row" data-completed={Boolean(reminder.completedAt)} data-pending={isPending}>
      <div>
        <strong>{reminder.title}</strong>
        <span>{formatReminderTime(reminder.triggerAt)}</span>
      </div>
      <span className="reminder-repeat">{getRepeatLabel(reminder.repeat)}</span>
      {isPending && (
        <div className="reminder-row-actions">
          <button type="button" aria-disabled={busy} onClick={() => { void resolve('done'); }}>{busy ? 'Saving…' : 'Done'}</button>
          <button type="button" aria-disabled={busy} onClick={() => { void resolve('snooze'); }}>Snooze 5 min</button>
          {error && <small role="status">{error}</small>}
        </div>
      )}
    </article>
  );
}

function formatReminderTime(triggerAt: string): string {
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short'
  }).format(new Date(triggerAt));
}

function getRepeatLabel(repeat: Reminder['repeat']): string {
  if (repeat === 'daily') {
    return 'Daily';
  }

  if (repeat === 'weekly') {
    return 'Weekly';
  }

  return 'Once';
}
