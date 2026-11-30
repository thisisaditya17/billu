import assert from 'node:assert/strict';
import test from 'node:test';
import { DEFAULT_APP_SETTINGS } from '../src/shared/settingsTypes';
import { chooseTrick, isBedtime, isNapping, localDateKey, nextBedtimeBoundary, nextNapBoundary, restingState } from '../src/renderer/pet/behaviorPolicy';

const bedtime = { ...DEFAULT_APP_SETTINGS, bedtimeEnabled: true, bedtimeStart: '22:00', bedtimeEnd: '07:00' };
const at = (hour: number, minute = 0) => new Date(2026, 8, 10, hour, minute);

test('bedtime crossing midnight starts inclusively and ends exclusively', () => {
  assert.equal(isBedtime(bedtime, at(21, 59)), false);
  assert.equal(isBedtime(bedtime, at(22)), true);
  assert.equal(isBedtime(bedtime, at(0)), true);
  assert.equal(isBedtime(bedtime, at(6, 59)), true);
  assert.equal(isBedtime(bedtime, at(7)), false);
  assert.equal(isBedtime({ ...bedtime, bedtimeEnabled: false }, at(23)), false);
});

test('daytime naps and equal boundaries resolve without an always-on schedule', () => {
  const day = { ...bedtime, bedtimeStart: '13:00', bedtimeEnd: '14:30' };
  assert.equal(isBedtime(day, at(12, 59)), false);
  assert.equal(isBedtime(day, at(13)), true);
  assert.equal(isBedtime(day, at(14, 29)), true);
  assert.equal(isBedtime(day, at(14, 30)), false);
  const equal = { ...day, bedtimeEnd: day.bedtimeStart };
  assert.equal(isBedtime(equal, at(13)), false);
  assert.equal(nextBedtimeBoundary(equal, at(13)), undefined);
});

test('next boundary is strictly future and follows local calendar dates', () => {
  assert.equal(nextBedtimeBoundary(bedtime, at(21, 59)), at(22).getTime());
  assert.equal(nextBedtimeBoundary(bedtime, at(7)), at(22).getTime());
  assert.equal(nextBedtimeBoundary(bedtime, at(22)), new Date(2026, 8, 11, 7).getTime());
  assert.equal(nextBedtimeBoundary(bedtime, at(0)), at(7).getTime());
  assert.equal(nextBedtimeBoundary({ ...bedtime, bedtimeEnabled: false }, at(23)), undefined);
});

test('wake override suppresses bedtime only until its boundary; manual nap always wins', () => {
  const now = at(23);
  assert.equal(isNapping(bedtime, { manualNap: false }, now), true);
  assert.equal(isNapping(bedtime, { manualNap: false, awakeUntil: now.getTime() + 1 }, now), false);
  assert.equal(isNapping(bedtime, { manualNap: false, awakeUntil: now.getTime() }, now), true);
  assert.equal(isNapping(bedtime, { manualNap: true, awakeUntil: now.getTime() + 10_000 }, now), true);
  assert.equal(isNapping(bedtime, { manualNap: false, awakeUntil: now.getTime() - 1 }, at(12)), false);
});

test('changing bedtime preserves the wake override deadline and schedules its expiration', () => {
  const now = at(6);
  const awakeUntil = at(7).getTime();
  const changedBedtime = { ...bedtime, bedtimeEnd: '09:00' };
  assert.equal(isNapping(changedBedtime, { manualNap: false, awakeUntil }, now), false);
  assert.equal(nextNapBoundary(changedBedtime, { manualNap: false, awakeUntil }, now), awakeUntil);
  assert.equal(isNapping(changedBedtime, { manualNap: false, awakeUntil }, at(7)), true);
  assert.equal(nextNapBoundary(changedBedtime, { manualNap: false, awakeUntil }, at(7)), at(9).getTime());
  assert.equal(nextNapBoundary(changedBedtime, { manualNap: true, awakeUntil }, now), at(9).getTime());
  assert.equal(nextNapBoundary({ ...changedBedtime, bedtimeEnabled: false }, { manualNap: false, awakeUntil }, now), undefined);
});

test('nap takes precedence over the focus resting preference', () => {
  assert.equal(restingState(false, false, DEFAULT_APP_SETTINGS), 'idle');
  assert.equal(restingState(true, false, DEFAULT_APP_SETTINGS), 'sleepy');
  assert.equal(restingState(true, false, { ...DEFAULT_APP_SETTINGS, focusRest: 'idle' }), 'idle');
  assert.equal(restingState(true, true, { ...DEFAULT_APP_SETTINGS, focusRest: 'idle' }), 'sleepy');
});

test('continuous hover resumes after a reaction, but focus, nap, brief, and off override it', () => {
  const settings = { ...DEFAULT_APP_SETTINGS, hoverBehavior: 'continuous' as const };
  assert.equal(restingState(false, false, settings, true), 'dance');
  assert.equal(restingState(false, false, settings, false), 'idle', 'The initial hover-intent delay stays settled');
  assert.equal(restingState(true, false, settings, true), 'sleepy');
  assert.equal(restingState(true, false, { ...settings, focusRest: 'idle' }, true), 'idle');
  assert.equal(restingState(false, true, settings, true), 'sleepy');
  assert.equal(restingState(false, false, { ...settings, hoverBehavior: 'brief' }, true), 'idle');
  assert.equal(restingState(false, false, { ...settings, hoverBehavior: 'off' }, true), 'idle');
});

test('surprise never immediately repeats, including a preferred trick at random endpoints', () => {
  for (const previous of ['wave', 'jump', 'spin']) {
    for (const preferred of ['wave', 'jump', 'spin']) {
      for (const value of [0, 0.1, 0.5, 0.999999, 1]) {
        const next = chooseTrick(previous, preferred, () => value);
        assert.notEqual(next, previous);
        assert.ok(['wave', 'jump', 'spin'].includes(next));
      }
    }
  }
});

test('greeting date keys use the local day and preserve leading zeroes', () => {
  assert.equal(localDateKey(new Date(2026, 0, 2, 0, 0)), '2026-01-02');
  assert.equal(localDateKey(new Date(2026, 0, 2, 23, 59)), '2026-01-02');
  assert.equal(localDateKey(new Date(2026, 0, 3, 0, 0)), '2026-01-03');
});

test('a bedtime after a DST gap returns to the configured local clock time the next day', (context) => {
  const previousTimezone = process.env.TZ;
  process.env.TZ = 'America/New_York';
  context.after(() => {
    if (previousTimezone === undefined) delete process.env.TZ;
    else process.env.TZ = previousTimezone;
  });
  const settings = { ...bedtime, bedtimeStart: '02:30', bedtimeEnd: '08:00' };
  assert.equal(nextBedtimeBoundary(settings, new Date(2026, 2, 8, 10)), new Date(2026, 2, 9, 2, 30).getTime());
  assert.equal(nextBedtimeBoundary(settings, new Date(2026, 2, 7, 10)), new Date(2026, 2, 8, 3, 30).getTime(),
    'A nonexistent time on the transition day advances to the first corresponding valid time');
});
