import { useEffect, useMemo, useState, type FormEvent } from 'react';
import type { Reminder, ReminderRepeat } from '../../shared/reminderTypes';
import { createStoredReminder, listStoredReminders } from '../store/appStore';
import { ReminderList } from './ReminderList';

const DEFAULT_REMINDER_OFFSET_MS = 5 * 60 * 1000;

export function ReminderPanel() {
  const initialReminderTime = useMemo(() => new Date(Date.now() + DEFAULT_REMINDER_OFFSET_MS), []);
  const [title, setTitle] = useState('');
  const [date, setDate] = useState(toDateInputValue(initialReminderTime));
  const [time, setTime] = useState(toTimeInputValue(initialReminderTime));
  const [repeat, setRepeat] = useState<ReminderRepeat>('none');
  const [reminders, setReminders] = useState<Reminder[]>([]);
  const [status, setStatus] = useState('');

  useEffect(() => {
    void reloadReminders(setReminders);
    return window.billu.onRemindersChanged(() => {
      void reloadReminders(setReminders);
    });
  }, []);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const triggerAt = getTriggerDate(date, time);

    if (!title.trim() || !triggerAt) {
      setStatus('Add a title and time.');
      return;
    }

    const reminder = await createStoredReminder({
      title,
      triggerAt: triggerAt.toISOString(),
      repeat
    });

    if (!reminder) {
      setStatus('Could not save reminder.');
      return;
    }

    setTitle('');
    setStatus('Reminder saved.');
    await reloadReminders(setReminders);
  };

  return (
    <main className="reminder-window">
      <header className="reminder-header">
        <h1>Reminders</h1>
        <p>Billu will nudge you when it is time.</p>
      </header>

      <form className="reminder-form" onSubmit={handleSubmit}>
        <label>
          <span>Title</span>
          <input
            maxLength={80}
            placeholder="Stretch a little"
            value={title}
            onChange={(event) => setTitle(event.target.value)}
          />
        </label>

        <div className="reminder-form-grid">
          <label>
            <span>Date</span>
            <input type="date" value={date} onChange={(event) => setDate(event.target.value)} />
          </label>
          <label>
            <span>Time</span>
            <input type="time" value={time} onChange={(event) => setTime(event.target.value)} />
          </label>
        </div>

        <label>
          <span>Repeat</span>
          <select value={repeat} onChange={(event) => setRepeat(event.target.value as ReminderRepeat)}>
            <option value="none">None</option>
            <option value="daily">Daily</option>
            <option value="weekly">Weekly</option>
          </select>
        </label>

        <button type="submit">Create Reminder</button>
        <p className="reminder-status" aria-live="polite">
          {status}
        </p>
      </form>

      <ReminderList reminders={reminders} />
    </main>
  );
}

async function reloadReminders(setReminders: (reminders: Reminder[]) => void): Promise<void> {
  setReminders(await listStoredReminders());
}

function getTriggerDate(date: string, time: string): Date | undefined {
  const triggerAt = new Date(`${date}T${time}:00`);
  return Number.isFinite(triggerAt.getTime()) ? triggerAt : undefined;
}

function toDateInputValue(date: Date): string {
  const year = date.getFullYear();
  const month = (date.getMonth() + 1).toString().padStart(2, '0');
  const day = date.getDate().toString().padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function toTimeInputValue(date: Date): string {
  return `${date.getHours().toString().padStart(2, '0')}:${date.getMinutes().toString().padStart(2, '0')}`;
}
