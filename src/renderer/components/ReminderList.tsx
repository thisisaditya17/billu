import type { Reminder } from '../../shared/reminderTypes';

type ReminderListProps = {
  reminders: Reminder[];
};

export function ReminderList({ reminders }: ReminderListProps) {
  const activeReminders = reminders.filter((reminder) => !reminder.completedAt);
  const completedReminders = reminders.filter((reminder) => reminder.completedAt).slice(-3);

  return (
    <section className="reminder-list" aria-label="Reminders">
      <h2>Upcoming</h2>
      {activeReminders.length === 0 ? (
        <p className="reminder-empty">No reminders yet.</p>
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
  return (
    <article className="reminder-row" data-completed={Boolean(reminder.completedAt)}>
      <div>
        <strong>{reminder.title}</strong>
        <span>{formatReminderTime(reminder.triggerAt)}</span>
      </div>
      <span className="reminder-repeat">{getRepeatLabel(reminder.repeat)}</span>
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
