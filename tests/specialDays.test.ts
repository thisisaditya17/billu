import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { loadMainModule } from './helpers/loadMainModule';
import { DEFAULT_APP_SETTINGS } from '../src/shared/settingsTypes';
import { isAppSettings, migrateAppSettings } from '../src/shared/settingsValidation';
import { isCompanionState } from '../src/shared/companionTypes';
import {
  celebrationMessage, countdownText, daysUntil, isSpecialDayList, specialDayNotice, upcomingSpecialDays, yearsAt,
  type SpecialDay
} from '../src/shared/specialDays';

const day = (patch: Partial<SpecialDay>): SpecialDay => ({
  id: patch.title ?? 'id', kind: 'anniversary', title: 'Our anniversary', date: '2023-06-10', message: '', ...patch
});
const at = (year: number, month: number, date: number, hour = 9) => new Date(year, month - 1, date, hour);

test('days until counts local calendar days and wraps into next year', () => {
  const anniversary = day({});
  assert.equal(daysUntil(anniversary, at(2026, 6, 10, 23)), 0);
  assert.equal(daysUntil(anniversary, at(2026, 6, 9, 0)), 1);
  assert.equal(daysUntil(anniversary, at(2026, 6, 3)), 7);
  assert.equal(daysUntil(anniversary, at(2026, 6, 11)), 364);
  assert.equal(daysUntil(day({ date: '2020-01-01' }), at(2026, 12, 31)), 1);
  // Spans the March daylight-saving change in many time zones without drifting.
  assert.equal(daysUntil(day({ date: '2020-04-01' }), at(2026, 3, 1)), 31);
});

test('29 February is celebrated on the 28th in other years', () => {
  const leap = day({ kind: 'birthday', title: 'Mia', date: '2000-02-29' });
  assert.equal(daysUntil(leap, at(2026, 2, 28)), 0);
  assert.equal(daysUntil(leap, at(2028, 2, 28)), 1);
  assert.equal(daysUntil(leap, at(2028, 2, 29)), 0);
});

test('anniversaries count the years together at the next occurrence', () => {
  assert.equal(yearsAt(day({}), at(2026, 6, 10)), 3);
  assert.equal(yearsAt(day({}), at(2026, 7, 1)), 4);
  assert.equal(yearsAt(day({ date: '2026-06-10' }), at(2026, 6, 10)), undefined);
  assert.equal(celebrationMessage(day({}), at(2026, 6, 10)), 'Happy anniversary! 3 years together 💕');
  assert.equal(celebrationMessage(day({ date: '2025-06-10' }), at(2026, 6, 10)), 'Happy anniversary! 1 year together 💕');
  assert.equal(celebrationMessage(day({ kind: 'birthday', title: 'Mia' }), at(2026, 6, 10)), 'Happy birthday, Mia! 🎂');
  assert.equal(celebrationMessage(day({ kind: 'other', title: 'our first date' }), at(2026, 6, 10)), 'Today is our first date! ✨');
  assert.equal(celebrationMessage(day({ message: 'Love you lots' }), at(2026, 6, 10)), 'Love you lots');
});

test('only today, one day before and one week before earn a notice, celebrations first', () => {
  const birthday = day({ id: 'b', kind: 'birthday', title: 'Mia', date: '1998-06-11' });
  const anniversary = day({ id: 'a' });
  assert.equal(specialDayNotice([birthday, anniversary], at(2026, 6, 10))?.text, 'Happy anniversary! 3 years together 💕');
  assert.equal(specialDayNotice([birthday], at(2026, 6, 10))?.text, 'Psst… Mia’s birthday is tomorrow 🎁');
  assert.equal(specialDayNotice([anniversary], at(2026, 6, 3))?.text, 'Psst… Our anniversary is in a week 💕');
  for (const date of [4, 5, 8, 11]) assert.equal(specialDayNotice([anniversary], at(2026, 6, date)), undefined);
  assert.equal(specialDayNotice([], at(2026, 6, 10)), undefined);
});

test('upcoming days are sorted, limited to the window and labelled for menus', () => {
  const days = [day({ id: '1', title: 'Later', date: '2020-07-20' }), day({ id: '2', title: 'Soon', date: '2020-06-12' })];
  assert.deepEqual(upcomingSpecialDays(days, at(2026, 6, 10)).map((item) => [item.day.title, item.inDays]), [['Soon', 2]]);
  assert.deepEqual(upcomingSpecialDays(days, at(2026, 6, 10), 60).map((item) => item.day.title), ['Soon', 'Later']);
  assert.deepEqual([0, 1, 5].map(countdownText), ['today', 'tomorrow', 'in 5 days']);
});

test('special days are validated and old settings migrate to an empty list', () => {
  const valid = day({});
  assert.equal(isSpecialDayList([valid]), true);
  for (const patch of [
    { date: '2023-02-30' }, { date: '10/06/2023' }, { kind: 'wedding' }, { title: '' }, { title: ' padded ' },
    { title: 'x'.repeat(41) }, { message: 'y'.repeat(91) }, { message: 'two\nlines' }, { extra: true }
  ]) assert.equal(isSpecialDayList([{ ...valid, ...patch }]), false, JSON.stringify(patch));
  assert.equal(isSpecialDayList([valid, valid]), false, 'duplicate ids');
  assert.equal(isSpecialDayList(Array.from({ length: 25 }, (_, index) => day({ id: `d${index}` }))), false);

  const legacy: Partial<typeof DEFAULT_APP_SETTINGS> = { ...DEFAULT_APP_SETTINGS };
  delete legacy.specialDays;
  const migrated = migrateAppSettings({ ...legacy, theme: 'dark' });
  assert.deepEqual(migrated.specialDays, []);
  assert.equal(migrated.theme, 'dark');
  assert.equal(isAppSettings({ ...DEFAULT_APP_SETTINGS, specialDays: [valid] }), true);
  assert.equal(isAppSettings({ ...DEFAULT_APP_SETTINGS, specialDays: [{ ...valid, date: 'soon' }] }), false);

  assert.equal(isCompanionState({ manualNap: false, lastSpecialDayNotice: '2026-06-10' }), true);
  assert.equal(isCompanionState({ manualNap: false, lastSpecialDayNotice: 'today' }), false);
});

test('pet menu shows upcoming special days and today can be celebrated again', async () => {
  const directory = mkdtempSync(path.join(tmpdir(), 'billu-days-'));
  try {
    const electron = {
      app: { getPath: () => directory, getVersion: () => '0.1.1' },
      ipcMain: { on: () => undefined }, BrowserWindow: {}, Menu: {}
    };
    const store = await loadMainModule<typeof import('../src/main/store')>('src/main/store.ts', electron);
    const menu = await loadMainModule<typeof import('../src/main/menu/petContextMenu')>('src/main/menu/petContextMenu.ts', electron);
    const commands: string[] = [];
    let settingsOpened = 0;
    const options = { sendPetCommand: (command: string) => commands.push(command), openSettings: () => { settingsOpened++; } };
    assert.deepEqual(menu.createSpecialDayMenuTemplate(options as never, at(2026, 6, 10)), []);

    store.setAppSettings({ ...DEFAULT_APP_SETTINGS, specialDays: [
      day({ id: 'a' }), day({ id: 'b', kind: 'birthday', title: 'Mia', date: '1998-06-15' }),
      day({ id: 'c', kind: 'other', title: 'Far away', date: '2020-12-01' })
    ] });
    const template = menu.createSpecialDayMenuTemplate(options as never, at(2026, 6, 10));
    assert.deepEqual(template.map((item) => item.label ?? item.type),
      ['Special Days', 'Celebrate Our anniversary', 'Mia’s birthday', 'separator']);
    assert.deepEqual(template.map((item) => item.sublabel), [undefined, 'Today!', 'In 5 days', undefined]);
    template[1].click?.({} as never, {} as never, {} as never);
    template[2].click?.({} as never, {} as never, {} as never);
    assert.deepEqual(commands, ['specialDay']);
    assert.equal(settingsOpened, 1);
  } finally { rmSync(directory, { recursive: true, force: true }); }
});
