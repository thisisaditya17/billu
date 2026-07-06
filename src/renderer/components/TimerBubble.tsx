import type { TimerSnapshot } from '../services/timerService';

type TimerBubbleProps = {
  timer: TimerSnapshot;
};

export function TimerBubble({ timer }: TimerBubbleProps) {
  if (!timer.showTimerBubble || timer.mode === 'idle') {
    return null;
  }

  return (
    <div className="timer-bubble" aria-live="polite">
      <span>{getTimerLabel(timer)}</span>
      <strong>{formatRemainingTime(timer.remainingSeconds)}</strong>
    </div>
  );
}

function getTimerLabel(timer: TimerSnapshot): string {
  if (timer.mode === 'paused') {
    return 'Paused';
  }

  if (timer.mode === 'focus') {
    return 'Focus';
  }

  return 'Break';
}

function formatRemainingTime(totalSeconds: number): string {
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`;
}
