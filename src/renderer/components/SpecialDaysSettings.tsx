import { useState, type FormEvent } from 'react';
import type { AppSettings } from '../../shared/settingsTypes';
import { getPetDefinition } from '../../shared/petTypes';
import {
  countdownText, daysUntil, SPECIAL_DAY_LIMITS, specialDayEmoji, specialDayName,
  type SpecialDay, type SpecialDayKind
} from '../../shared/specialDays';
import { SettingsSelect } from './SettingsControls';

type SpecialDaysSettingsProps = {
  settings: AppSettings;
  onUpdate: (days: SpecialDay[]) => void;
};

const KIND_OPTIONS: [SpecialDayKind, string][] = [['anniversary', 'Anniversary'], ['birthday', 'Birthday'], ['other', 'Something else']];
const TITLE_LABEL: Record<SpecialDayKind, [label: string, placeholder: string]> = {
  anniversary: ['Name', 'Our anniversary'],
  birthday: ['Whose birthday?', 'Their name'],
  other: ['Name', 'Our first date']
};

export function SpecialDaysSettings({ settings, onUpdate }: SpecialDaysSettingsProps) {
  const pet = getPetDefinition(settings.petId);
  const [kind, setKind] = useState<SpecialDayKind>('anniversary');
  const [title, setTitle] = useState('');
  const [date, setDate] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const now = new Date();
  const days = [...settings.specialDays].sort((a, b) => daysUntil(a, now) - daysUntil(b, now));
  const full = settings.specialDays.length >= SPECIAL_DAY_LIMITS.count;

  const add = (event: FormEvent) => {
    event.preventDefault();
    const name = title.trim() || (kind === 'anniversary' ? TITLE_LABEL.anniversary[1] : '');
    if (!name) { setError(kind === 'birthday' ? 'Add whose birthday it is.' : 'Give this day a name.'); return; }
    if (!date) { setError('Choose a date.'); return; }
    const day: SpecialDay = { id: crypto.randomUUID(), kind, title: name, date, message: message.trim() };
    onUpdate([...settings.specialDays, day]);
    setTitle(''); setDate(''); setMessage(''); setError('');
  };

  return (
    <section className="settings-panel" aria-label="Special days">
      <p className="settings-note">{pet.name} celebrates these every year, with a little heads-up a week and a day before. Upcoming days also appear when you right-click {pet.name}.</p>
      {days.length === 0
        ? <p className="reminder-empty">No special days yet. Add an anniversary or a birthday below.</p>
        : <ul className="special-day-list" aria-label="Your special days">
          {days.map((day) => (
            <li key={day.id} className="reminder-row special-day-row">
              <span className="special-day-emoji" aria-hidden="true">{specialDayEmoji(day)}</span>
              <div>
                <strong>{specialDayName(day)}</strong>
                <span>{formatDate(day.date)} · {countdownText(daysUntil(day, now))}</span>
                {day.message && <span className="special-day-message">“{day.message}”</span>}
              </div>
              <button className="quiet-button" type="button" aria-label={`Remove ${specialDayName(day)}`}
                onClick={() => onUpdate(settings.specialDays.filter((item) => item.id !== day.id))}>Remove</button>
            </li>
          ))}
        </ul>}
      <form className="special-day-form" onSubmit={add} aria-label="Add a special day">
        <SettingsSelect label="Kind of day" value={kind} options={KIND_OPTIONS} onChange={setKind} />
        <div className="bedtime-times">
          <label className="settings-control"><span>{TITLE_LABEL[kind][0]}</span>
            <input type="text" maxLength={SPECIAL_DAY_LIMITS.title} placeholder={TITLE_LABEL[kind][1]}
              value={title} onChange={(event) => setTitle(event.target.value)} />
          </label>
          <label className="settings-control"><span>Date</span>
            <input type="date" value={date} min="1900-01-01" max="2200-12-31" onChange={(event) => setDate(event.target.value)} />
          </label>
        </div>
        <label className="settings-control"><span>Message from {pet.name}</span>
          <input type="text" maxLength={SPECIAL_DAY_LIMITS.message} placeholder="Optional — we’ll write a sweet one"
            value={message} onChange={(event) => setMessage(event.target.value)} />
        </label>
        {kind === 'anniversary' && <p className="settings-note">Use the original year and {pet.name} will count the years together.</p>}
        {error && <p className="settings-save-error" role="alert">{error}</p>}
        <button className="quiet-button special-day-add" type="submit" disabled={full}>
          {full ? 'That’s a lot of special days!' : 'Add special day'}
        </button>
      </form>
    </section>
  );
}

function formatDate(value: string): string {
  const [year, month, day] = value.split('-').map(Number);
  return new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(year, month - 1, day));
}
