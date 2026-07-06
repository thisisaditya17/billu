export type TimerCompletionMessage = {
  id: number;
  text: string;
};

type TimerCompletionAlertProps = {
  alert?: TimerCompletionMessage;
  onDismiss: () => void;
};

export function TimerCompletionAlert({ alert, onDismiss }: TimerCompletionAlertProps) {
  if (!alert) {
    return null;
  }

  return (
    <button className="timer-completion-alert" type="button" aria-live="assertive" onClick={onDismiss}>
      {alert.text}
    </button>
  );
}
