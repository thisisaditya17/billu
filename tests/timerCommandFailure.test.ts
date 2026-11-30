import assert from 'node:assert/strict';
import test from 'node:test';
import { TimerService } from '../src/renderer/services/timerService.ts';
import { DEFAULT_PERSISTED_TIMER_STATE, type PersistedTimerState, type TimerCommand } from '../src/shared/timerTypes.ts';
import { applyTimerCommand } from '../src/shared/timerState.ts';

Object.defineProperty(globalThis, 'window', { value: undefined, configurable: true, writable: true });

test('renderer timer commands return failure without optimistic changes and allow a successful retry', async (t) => {
  let state = DEFAULT_PERSISTED_TIMER_STATE;
  let failCommand = true;
  let onState: ((state: PersistedTimerState) => void) | undefined;
  const commands: TimerCommand[] = [];
  t.mock.property(globalThis, 'window', { location: { hash: '#settings' }, clearTimeout: () => undefined,
    billu: {
      onTimerStateChanged: (listener: typeof onState) => { onState = listener; return () => undefined; },
      loadTimerState: async () => state,
      performTimerCommand: async (command: TimerCommand) => {
        commands.push(command);
        if (failCommand) throw new Error('Could not persist command');
        state = applyTimerCommand(state, command, Date.now());
        onState?.(state);
      }
    }
  });
  const service = new TimerService();
  await service.initialize();
  const confirmed = service.getSnapshot();
  assert.equal(await service.startFocus(), false);
  assert.equal(service.getSnapshot(), confirmed);
  failCommand = false;
  assert.equal(await service.startFocus(), true);
  assert.equal(service.getSnapshot().mode, 'focus');
  assert.deepEqual(commands, ['startFocus', 'startFocus']);
  failCommand = true;
  assert.equal(await service.stop(), false);
  assert.equal(service.getSnapshot().mode, 'focus');
  failCommand = false;
  assert.equal(await service.stop(), true);
  assert.equal(service.getSnapshot().mode, 'idle');
  service.dispose();
});
