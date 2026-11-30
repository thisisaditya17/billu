import assert from 'node:assert/strict';
import test from 'node:test';
import { applyTimerCommand, isTimerCompletion, isTimerRuntime, reconcileTimer, timerRemainingSeconds } from '../src/shared/timerState.ts';
import { DEFAULT_PERSISTED_TIMER_STATE } from '../src/shared/timerTypes.ts';

const now = Date.parse('2026-09-10T10:00:00Z');

test('focus deadline and paused remainder survive serialization and resume without shortening total duration', () => {
  const started = applyTimerCommand(DEFAULT_PERSISTED_TIMER_STATE, 'startFocus', now);
  assert.equal(started.runtime?.deadlineMs, now + 25 * 60_000);
  const paused = applyTimerCommand(JSON.parse(JSON.stringify(started)), 'pause', now + 42_100);
  assert.equal(paused.runtime?.remainingSeconds, 1458);
  assert.equal(paused.runtime?.deadlineMs, undefined);
  assert.equal(paused.runtime?.totalSeconds, 1500);
  assert.equal(reconcileTimer(paused, now + 20 * 86_400_000), paused);
  const resumed = applyTimerCommand(JSON.parse(JSON.stringify(paused)), 'resume', now + 86_400_000);
  assert.equal(resumed.runtime?.totalSeconds, 1500);
  assert.equal(resumed.runtime?.deadlineMs, now + 86_400_000 + 1458_000);
});

test('long sleep completes exactly one focus and starts a fresh break from wake time', () => {
  const started = applyTimerCommand(DEFAULT_PERSISTED_TIMER_STATE, 'startFocus', now);
  const wakeAt = now + 3 * 86_400_000;
  const recovered = reconcileTimer(JSON.parse(JSON.stringify(started)), wakeAt);
  assert.equal(recovered.completedFocusSessions, 1);
  assert.equal(recovered.pendingCompletion?.completedMode, 'focus');
  assert.equal(recovered.runtime?.mode, 'shortBreak');
  assert.equal(recovered.runtime?.deadlineMs, wakeAt + 5 * 60_000);
  assert.equal(reconcileTimer(recovered, wakeAt), recovered);
  const acknowledged = { ...recovered, pendingCompletion: undefined };
  assert.equal(reconcileTimer(acknowledged, wakeAt + 1000), acknowledged);
});

test('break completion returns idle once, explicit stop removes its pending result', () => {
  const started = applyTimerCommand(DEFAULT_PERSISTED_TIMER_STATE, 'startFocus', now);
  const onBreak = applyTimerCommand(started, 'skip', now + 1000);
  const completed = reconcileTimer(onBreak, now + 301_000);
  assert.equal(completed.runtime, undefined);
  assert.equal(completed.pendingCompletion?.completedMode, 'shortBreak');
  assert.equal(completed.completedFocusSessions, 1);
  assert.equal(reconcileTimer(completed, now + 30 * 86_400_000), completed);
  assert.equal(applyTimerCommand(completed, 'stop', now).pendingCompletion, undefined);
});

test('editing future durations preserves current session and repeated start is ignored', () => {
  const started = applyTimerCommand(DEFAULT_PERSISTED_TIMER_STATE, 'startFocus', now);
  const edited = { ...started, settings: { ...started.settings, focusDurationSeconds: 60 } };
  assert.equal(edited.runtime?.totalSeconds, 1500);
  assert.equal(applyTimerCommand(edited, 'startFocus', now), edited);
  assert.equal(timerRemainingSeconds(edited.runtime!, now + 1234), 1499);
});

test('persisted runtime validators reject corrupt deadlines and impossible pause state', () => {
  assert.equal(isTimerRuntime({ mode: 'focus', remainingSeconds: 30, totalSeconds: 60 }), true);
  assert.equal(isTimerRuntime({ mode: 'focus', deadlineMs: Infinity, remainingSeconds: 30, totalSeconds: 60 }), false);
  assert.equal(isTimerRuntime({ mode: 'focus', remainingSeconds: 90, totalSeconds: 60 }), false);
  assert.equal(isTimerRuntime({ mode: 'paused', remainingSeconds: 30, totalSeconds: 60 }), false);
  assert.equal(isTimerCompletion({ id: 'x', completedMode: 'focus', completedAt: now }), true);
  assert.equal(isTimerCompletion({ id: '', completedMode: 'focus', completedAt: now }), false);
});

test('countdown stays bounded if the system clock moves backwards', () => {
  const started = applyTimerCommand(DEFAULT_PERSISTED_TIMER_STATE, 'startFocus', now);
  assert.equal(timerRemainingSeconds(started.runtime!, now - 3_600_000), 1500);
  const paused = applyTimerCommand(started, 'pause', now - 3_600_000);
  assert.equal(isTimerRuntime(paused.runtime), true, 'pausing after a clock correction remains persistable');
});

test('all idle commands are safe and pause/resume are idempotent', () => {
  for (const command of ['pause', 'resume', 'skip'] as const) assert.equal(applyTimerCommand(DEFAULT_PERSISTED_TIMER_STATE, command, now), DEFAULT_PERSISTED_TIMER_STATE);
  const started = applyTimerCommand(DEFAULT_PERSISTED_TIMER_STATE, 'startFocus', now);
  assert.equal(applyTimerCommand(started, 'resume', now), started);
  const paused = applyTimerCommand(started, 'pause', now + 500);
  assert.equal(applyTimerCommand(paused, 'pause', now + 1000), paused);
  const stopped = applyTimerCommand(paused, 'stop', now);
  assert.equal(stopped.runtime, undefined);
  assert.equal(stopped.completedFocusSessions, 0);
});
