import assert from 'node:assert/strict';
import test from 'node:test';
import { startRetryingTask } from '../src/renderer/pet/retryTask';

const settle = () => new Promise<void>((resolve) => setImmediate(resolve));

test('startup retries rejected loads and incomplete settings, then stops work after recovery', async (context) => {
  context.mock.timers.enable({ apis: ['setTimeout'] });
  let attempts = 0;
  const applied: number[] = [];
  const stop = startRetryingTask(async () => {
    if (++attempts === 1) throw new Error('temporary IPC failure');
    return attempts;
  }, (value) => { applied.push(value); return value >= 3; });
  await settle();
  context.mock.timers.tick(999);
  await settle();
  assert.equal(attempts, 1);
  context.mock.timers.tick(1);
  await settle();
  assert.deepEqual(applied, [2]);
  context.mock.timers.tick(2000);
  await settle();
  assert.deepEqual(applied, [2, 3]);
  context.mock.timers.tick(60_000);
  await settle();
  assert.equal(attempts, 3, 'Successful startup does not leave an idle polling timer');
  stop();
});

test('unmount or cat switch cancels both pending retries and stale successful results', async (context) => {
  context.mock.timers.enable({ apis: ['setTimeout'] });
  let finish!: (value: string) => void;
  let applied = 0;
  const stop = startRetryingTask(() => new Promise<string>((resolve) => { finish = resolve; }), () => { applied++; return true; });
  stop();
  finish('old cat');
  await settle();
  assert.equal(applied, 0);
  let attempts = 0;
  const cancelRetry = startRetryingTask(async () => { attempts++; throw new Error('offline'); }, () => true);
  await settle();
  cancelRetry();
  context.mock.timers.tick(60_000);
  await settle();
  assert.equal(attempts, 1);
});
