export type TimerCompletionMessage = {
  id: number;
  text: string;
};

type TimerCompletionAlertProps = {
  alert?: TimerCompletionMessage;
};

export function TimerCompletionAlert({ alert }: TimerCompletionAlertProps) {
  if (!alert) {
    return null;
  }

  return (
    <div className="timer-completion-alert" aria-live="assertive">
      {alert.text}
    </div>
  );
}
