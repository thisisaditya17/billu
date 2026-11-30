import assert from 'node:assert/strict';
import test from 'node:test';
import { loadMainModule } from './helpers/mainModuleHarness.ts';
import * as channels from '../src/shared/ipcChannels.ts';
import { DEFAULT_PERSISTED_TIMER_STATE, type PersistedTimerState } from '../src/shared/timerTypes.ts';
import { applyTimerCommand } from '../src/shared/timerState.ts';
import type { Reminder } from '../src/shared/reminderTypes.ts';

const now = Date.parse('2026-09-10T10:00:00Z');
const original: Reminder = { id: 'stretch', title: 'Stretch', repeat: 'daily', triggerAt: new Date(now + 60_000).toISOString(),
  createdAt: new Date(now).toISOString(), updatedAt: new Date(now).toISOString() };

function boundaries() {
  const handlers = new Map<string, (event: { sender: object }, ...args: unknown[]) => unknown>();
  const pet = { isDestroyed: () => false, webContents: { send: () => undefined } };
  const settings = { isDestroyed: () => false, webContents: { send: () => undefined } };
  const sender = {};
  const settingsSender = {};
  let reminders = [original];
  let timer: PersistedTimerState = DEFAULT_PERSISTED_TIMER_STATE;
  return {
    pet, settings, sender, settingsSender, handlers,
    get reminders() { return reminders; },
    get timer() { return timer; },
    electron: {
      ipcMain: { handle: (channel: string, handler: (event: { sender: object }, ...args: unknown[]) => unknown) => handlers.set(channel, handler) },
      dialog: { showMessageBox: async () => ({ response: 0 }) },
      BrowserWindow: { fromWebContents: (value: object) => value === sender ? pet : value === settingsSender ? settings : undefined, getAllWindows: () => [pet, settings] },
      powerMonitor: { on: () => undefined }, Notification: { isSupported: () => false }
    },
    store: {
      getStoredReminders: () => structuredClone(reminders), setStoredReminders: (value: Reminder[]) => { reminders = value; },
      getPersistedTimerState: () => timer, setPersistedTimerState: (value: PersistedTimerState) => { timer = value; },
      getAppSettings: () => ({ notificationsEnabled: false })
    },
    globals: { Date: class extends Date { static now() { return now; } }, setTimeout: () => 1, clearTimeout: () => undefined },
    call: (channel: string, ...args: unknown[]) => handlers.get(channel)!({ sender }, ...args)
  };
}

test('reminder IPC rejects malformed inputs, unauthorized senders and extra arguments', async () => {
  const mock = boundaries();
  const ipc = await loadMainModule<typeof import('../src/main/ipc/reminderIpc.ts')>('src/main/ipc/reminderIpc.ts', mock);
  ipc.registerReminderIpc(() => undefined, () => mock.pet as never);
  for (const input of [null, [], {}, { title: ' ', triggerAt: original.triggerAt, repeat: 'none' },
    { title: 'x'.repeat(81), triggerAt: original.triggerAt, repeat: 'none' },
    { title: 'x', triggerAt: 'not a date', repeat: 'none' }, { title: 'x', triggerAt: original.triggerAt, repeat: 'hourly' }]) {
    assert.throws(() => mock.call(channels.REMINDERS_CREATE_CHANNEL, input), /Invalid reminder input/);
  }
  for (const channel of [channels.REMINDERS_LIST_CHANNEL, channels.OPEN_REMINDERS_CHANNEL, channels.REMINDERS_TAKE_PRESENTATION_CHANNEL]) {
    assert.throws(() => mock.call(channel, 'unexpected'));
    assert.throws(() => mock.handlers.get(channel)!({ sender: {} }), /denied/);
  }
  assert.throws(() => mock.call(channels.REMINDERS_UPDATE_CHANNEL, { ...original, recurrenceAnchorAt: 'invalid' }), /Invalid reminder/);
  assert.throws(() => mock.handlers.get(channels.REMINDERS_CREATE_CHANNEL)!({ sender: {} }, { title: 'x', triggerAt: original.triggerAt, repeat: 'none' }), /denied/);
});

test('reminder IPC prevents same-millisecond stale writes and preserves immutable creation time', async () => {
  const mock = boundaries();
  const ipc = await loadMainModule<typeof import('../src/main/ipc/reminderIpc.ts')>('src/main/ipc/reminderIpc.ts', mock);
  ipc.registerReminderIpc(() => undefined, () => mock.pet as never);
  const updated = mock.call(channels.REMINDERS_UPDATE_CHANNEL, { ...original, title: '  Updated  ', createdAt: new Date(now - 86_400_000).toISOString() }) as Reminder;
  assert.equal(updated.updatedAt, new Date(now + 1).toISOString());
  assert.equal(updated.title, 'Updated');
  assert.equal(updated.createdAt, original.createdAt);
  assert.throws(() => mock.call(channels.REMINDERS_UPDATE_CHANNEL, { ...original, title: 'Stale overwrite' }), /changed/);
  assert.equal(mock.reminders[0].title, 'Updated');
});

test('closing renderer cannot reject a committed reminder create or update and other windows still refresh', async () => {
  const mock = boundaries();
  let refreshed = 0;
  mock.pet.webContents.send = () => { throw new Error('WebContents destroyed during send'); };
  mock.settings.webContents.send = () => { refreshed++; };
  const ipc = await loadMainModule<typeof import('../src/main/ipc/reminderIpc.ts')>('src/main/ipc/reminderIpc.ts', mock);
  ipc.registerReminderIpc(() => undefined, () => mock.pet as never);
  const created = mock.call(channels.REMINDERS_CREATE_CHANNEL, { title: 'Saved exactly once', triggerAt: original.triggerAt, repeat: 'none' }) as Reminder;
  assert.equal(mock.reminders.filter((item) => item.id === created.id).length, 1);
  assert.equal(mock.reminders.length, 2);
  assert.equal(refreshed, 1);
  const updated = mock.call(channels.REMINDERS_UPDATE_CHANNEL, { ...created, title: 'Updated successfully' }) as Reminder;
  assert.equal(updated.title, 'Updated successfully');
  assert.equal(mock.reminders.find((item) => item.id === created.id)?.title, updated.title);
  assert.equal(refreshed, 2);
});

test('timer IPC rejects invalid commands and forged runtime settings saves cannot overwrite active state', async () => {
  const mock = boundaries();
  const ipc = await loadMainModule<typeof import('../src/main/ipc/timerIpc.ts')>('src/main/ipc/timerIpc.ts', mock);
  ipc.registerTimerIpc({ getPetWindow: () => mock.pet as never, getSettingsWindow: () => mock.settings as never });
  for (const value of [null, {}, 'run', 1]) assert.throws(() => mock.call(channels.TIMER_PERFORM_COMMAND_CHANNEL, value), /Invalid timer command/);
  assert.throws(() => mock.call(channels.TIMER_PERFORM_COMMAND_CHANNEL, 'startFocus', 'extra'), /Invalid timer command/);
  assert.throws(() => mock.handlers.get(channels.TIMER_PERFORM_COMMAND_CHANNEL)!({ sender: mock.settingsSender }, 'startFocus'), /denied/);
  mock.call(channels.TIMER_PERFORM_COMMAND_CHANNEL, 'startFocus');
  const runtime = mock.timer.runtime;
  const edited = { ...DEFAULT_PERSISTED_TIMER_STATE, settings: { ...DEFAULT_PERSISTED_TIMER_STATE.settings, focusDurationSeconds: 60 } };
  mock.handlers.get(channels.TIMER_SAVE_STATE_CHANNEL)!({ sender: mock.settingsSender }, edited);
  assert.equal(mock.timer.runtime, runtime);
  assert.equal(mock.timer.settings.focusDurationSeconds, 60);
  assert.equal(mock.timer.runtime?.totalSeconds, 1500);
  for (const settings of [{ ...edited.settings, focusDurationSeconds: NaN }, { ...edited.settings, focusDurationSeconds: 1 },
    { ...edited.settings, shortBreakDurationSeconds: 3601 }, { ...edited.settings, longBreakInterval: 0 }]) {
    assert.throws(() => mock.call(channels.TIMER_SAVE_STATE_CHANNEL, { ...edited, settings }), /Invalid persisted timer state/);
  }
  assert.throws(() => mock.call(channels.TIMER_SAVE_STATE_CHANNEL, { ...applyTimerCommand(edited, 'startFocus', now), runtime: { mode: 'focus', deadlineMs: Infinity, totalSeconds: 60, remainingSeconds: 60 } }), /Invalid persisted timer state/);
  assert.throws(() => mock.handlers.get(channels.TIMER_LOAD_STATE_CHANNEL)!({ sender: {} }), /denied/);
  assert.throws(() => mock.call(channels.TIMER_CONSUME_COMPLETION_CHANNEL, 'extra'), /does not accept/);
});

test('all native timer actions contain save failures, show one dialog, preserve state and remain retryable', async () => {
  const mock = boundaries();
  let failSave = false;
  const persist = mock.store.setPersistedTimerState;
  mock.store.setPersistedTimerState = (state) => { if (failSave) throw new Error('Disk unavailable'); persist(state); };
  let dialogs = 0;
  let dismiss!: (value: { response: number }) => void;
  mock.electron.dialog.showMessageBox = () => { dialogs++; return new Promise((resolve) => { dismiss = resolve; }); };
  const ipc = await loadMainModule<typeof import('../src/main/ipc/timerIpc.ts')>('src/main/ipc/timerIpc.ts', mock);
  ipc.registerTimerIpc({ getPetWindow: () => mock.pet as never, getSettingsWindow: () => mock.settings as never });
  for (const command of ['startFocus', 'pause', 'resume', 'skip', 'stop'] as const) {
    const previous = mock.timer;
    failSave = true;
    assert.doesNotThrow(() => ipc.sendTimerCommand(mock.pet as never, command));
    assert.equal(mock.timer, previous, `${command} failure keeps the confirmed persisted state`);
    failSave = false;
    ipc.sendTimerCommand(mock.pet as never, command);
    assert.notEqual(mock.timer, previous, `${command} can be retried after storage recovers`);
  }
  assert.equal(dialogs, 1, 'Rapid failures never stack native modal dialogs');
  assert.equal(mock.timer.runtime, undefined);
  failSave = true;
  assert.throws(() => mock.call(channels.TIMER_PERFORM_COMMAND_CHANNEL, 'startFocus'), /Disk unavailable/, 'IPC callers retain a rejected operation instead of a false success');
  dismiss({ response: 0 });
  await Promise.resolve();
  await Promise.resolve();
  let failedDialogAttempts = 0;
  mock.electron.dialog.showMessageBox = () => { failedDialogAttempts++; throw new Error('Window closed while showing dialog'); };
  assert.doesNotThrow(() => ipc.sendTimerCommand(mock.pet as never, 'startFocus'), 'Even failure to display error UI is contained');
  assert.equal(failedDialogAttempts, 1);
});
