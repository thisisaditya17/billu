import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import type { Reminder, ReminderRepeat } from '../../shared/reminderTypes';
import { createStoredReminder } from '../store/appStore';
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
  const [saving, setSaving] = useState(false);
  const [loadError, setLoadError] = useState('');
  const pending = useRef(false);
  const mounted = useRef(false);
  const loadRevision = useRef(0);
  const reloadReminders = useCallback(async () => {
    const revision = ++loadRevision.current;
    try {
      const loaded = await window.billu.listReminders();
      if (!mounted.current || revision !== loadRevision.current) return;
      setReminders(loaded);
      setLoadError('');
    } catch {
      if (mounted.current && revision === loadRevision.current) setLoadError('Could not load reminders. Your saved reminders have not been changed.');
    }
  }, []);

  useEffect(() => {
    mounted.current = true;
    const unsubscribe = window.billu.onRemindersChanged(() => { void reloadReminders(); });
    void reloadReminders();
    return () => { mounted.current = false; loadRevision.current++; unsubscribe(); };
  }, [reloadReminders]);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (pending.current) return;
    const triggerAt = getTriggerDate(date, time);

    if (!title.trim() || !triggerAt) {
      setStatus('Add a title and time.');
      return;
    }

    pending.current = true;
    setSaving(true);
    try {
      const reminder = await createStoredReminder({ title: title.trim(), triggerAt: triggerAt.toISOString(), repeat });
      if (!mounted.current) return;
      if (!reminder) { setStatus('Could not save reminder. Please try again.'); return; }
      setTitle('');
      setStatus('Reminder saved.');
      await reloadReminders();
    } finally {
      pending.current = false;
      if (mounted.current) setSaving(false);
    }
  };

  return (
    <main className="reminder-window">
      <header className="reminder-header">
        <h1>Reminders</h1>
        <p>Your cat will nudge you when it is time.</p>
      </header>

      <form className="reminder-form" onSubmit={handleSubmit} aria-busy={saving}>
        <label>
          <span>Title</span>
          <input
            maxLength={80}
            disabled={saving}
            placeholder="Stretch a little"
            value={title}
            onChange={(event) => setTitle(event.target.value)}
          />
        </label>

        <div className="reminder-form-grid">
          <label>
            <span>Date</span>
            <input type="date" value={date} disabled={saving} onChange={(event) => setDate(event.target.value)} />
          </label>
          <label>
            <span>Time</span>
            <input type="time" value={time} disabled={saving} onChange={(event) => setTime(event.target.value)} />
          </label>
        </div>

        <label>
          <span>Repeat</span>
          <select value={repeat} disabled={saving} onChange={(event) => setRepeat(event.target.value as ReminderRepeat)}>
            <option value="none">None</option>
            <option value="daily">Daily</option>
            <option value="weekly">Weekly</option>
          </select>
        </label>

        <button type="submit" aria-disabled={saving}>{saving ? 'Saving…' : 'Create Reminder'}</button>
        <p className="reminder-status" aria-live="polite">
          {status}
        </p>
      </form>

      {loadError && <div className="settings-load-message" role="alert"><p>{loadError}</p>
        <button type="button" className="quiet-button" onClick={() => { void reloadReminders(); }}>Try again</button></div>}
      <ReminderList reminders={reminders} />
    </main>
  );
}

function getTriggerDate(date: string, time: string): Date | undefined {
  const triggerAt = new Date(`${date}T${time}:00`);
  return Number.isFinite(triggerAt.getTime()) && toDateInputValue(triggerAt) === date &&
    toTimeInputValue(triggerAt) === time ? triggerAt : undefined;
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
