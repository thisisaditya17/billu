import { useSyncExternalStore } from 'react';
import { timerService, type TimerSnapshot } from '../services/timerService';

const subscribe = (listener: () => void) => timerService.subscribe(listener);
const getSnapshot = () => timerService.getSnapshot();
const getVisible = () => timerService.getSnapshot().showTimerBubble && timerService.getSnapshot().mode !== 'idle';

export function useTimerBubbleVisible(): boolean {
  return useSyncExternalStore(subscribe, getVisible);
}

export function TimerBubble() {
  const timer = useSyncExternalStore(subscribe, getSnapshot);
  if (!timer.showTimerBubble || timer.mode === 'idle') {
    return null;
  }

  return (
    <div className="timer-bubble" aria-label={`${getTimerLabel(timer)} timer`}>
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
