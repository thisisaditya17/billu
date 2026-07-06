import type { KeyboardEvent } from 'react';
import type { Reminder } from '../../shared/reminderTypes';

type ReminderAlertProps = {
  reminder?: Reminder;
  onDismiss: () => void;
};

export function ReminderAlert({ reminder, onDismiss }: ReminderAlertProps) {
  if (!reminder) {
    return null;
  }

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      onDismiss();
    }
  };

  return (
    <div
      className="reminder-alert"
      onClick={onDismiss}
      onKeyDown={handleKeyDown}
      role="button"
      tabIndex={0}
      aria-live="assertive"
    >
      <span className="reminder-alert-label">Reminder</span>
      <strong>{reminder.title}</strong>
      <small>Click to dismiss</small>
    </div>
  );
}
