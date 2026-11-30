import { BrowserWindow } from 'electron';
import assert from 'node:assert/strict';
import type { Reminder, ReminderRepeat } from '../src/shared/reminderTypes';
import { REMINDERS_CHANGED_CHANNEL, REMINDERS_CREATE_CHANNEL, REMINDERS_LIST_CHANNEL, REMINDERS_UPDATE_CHANNEL } from '../src/shared/ipcChannels';
import { inputScript, type StabilityContext } from './stability-context';

const titleInput = '.reminder-form input[placeholder="Stretch a little"]';
const submit = 'document.querySelector(".reminder-form button[type=submit]").click()';

export async function verifyReminderUi(ctx: StabilityContext): Promise<void> {
  const { pet, evaluate, until, inject, count, passed, capture } = ctx;
  await evaluate(pet, 'window.billu.performTimerCommand("stop")');
  await evaluate(pet, 'document.querySelector(".timer-completion-alert")?.click()');
  await evaluate(pet, 'window.billu.openReminders()');
  await until(() => BrowserWindow.getAllWindows().some((window) => window.webContents.getURL().endsWith('#/reminders')), 'reminders window opens');
  const reminders = BrowserWindow.getAllWindows().find((window) => window.webContents.getURL().endsWith('#/reminders'))!;
  await until(async () => !reminders.webContents.isLoadingMainFrame() &&
    await evaluate<boolean>(reminders, 'Boolean(document.querySelector(".reminder-form"))'), 'reminders form ready');
  const records = () => evaluate<Reminder[]>(pet, 'window.billu.listReminders()');
  const find = async (title: string) => (await records()).find((item) => item.title === title);
  const rowScript = (title: string) => `Array.from(document.querySelectorAll('.reminder-row')).find(row=>row.querySelector('strong')?.textContent===${JSON.stringify(title)})`;
  const clickRow = (title: string, action: string) => evaluate(reminders,
    `(()=>{const row=${rowScript(title)};const button=Array.from(row?.querySelectorAll('button')??[]).find(el=>el.textContent===${JSON.stringify(action)});if(!button)throw new Error('Missing pending action');button.click()})()`);
  const fill = async (title: string, repeat: ReminderRepeat = 'none') => {
    const schedule = await evaluate<{ date: string; time: string }>(reminders, `(()=>{const d=new Date(Date.now()+86400000);
      return {date:[d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-'),
        time:[String(d.getHours()).padStart(2,'0'),String(d.getMinutes()).padStart(2,'0')].join(':')}})()`);
    await evaluate(reminders, inputScript(titleInput, title));
    await evaluate(reminders, inputScript('.reminder-form input[type=date]', schedule.date));
    await evaluate(reminders, inputScript('.reminder-form input[type=time]', schedule.time));
    await evaluate(reminders, inputScript('.reminder-form select', repeat, 'change'));
  };
  const createUi = async (title: string, repeat: ReminderRepeat = 'none') => {
    await fill(title, repeat);
    await evaluate(reminders, submit);
    await until(async () => Boolean(await find(title)), `saved reminder ${title}`);
    await until(async () => await evaluate<boolean>(reminders, 'document.querySelector(".reminder-form").getAttribute("aria-busy")==="false"'), 'reminder form save settles');
  };
  const createDue = async (title: string) => {
    await evaluate(pet, `window.billu.createReminder({title:${JSON.stringify(title)},triggerAt:new Date(Date.now()-1000).toISOString(),repeat:'none'})`);
    await until(async () => await evaluate<boolean>(pet,
      `document.querySelector('.reminder-alert strong')?.textContent===${JSON.stringify(title)}`), `pet presents ${title}`);
    await until(async () => Boolean((await find(title))?.presentedAt), 'occurrence persisted before alert');
  };

  await evaluate(reminders, submit);
  await until(async () => await evaluate<boolean>(reminders, 'document.querySelector(".reminder-status").textContent.includes("Add a title and time")'), 'blank reminder validation');
  assert.equal((await records()).length, 0);
  passed('Reminder UI rejects blank input without creating a record');

  const doubleTitle = 'QA double submit';
  await fill(doubleTitle);
  inject(REMINDERS_CREATE_CHANNEL, { delayMs: 350 }, reminders);
  const before = count(REMINDERS_CREATE_CHANNEL, reminders);
  await evaluate(reminders, `${submit};${submit}`);
  await until(async () => Boolean(await find(doubleTitle)), 'double submit persisted');
  await until(async () => await evaluate<boolean>(reminders, 'document.querySelector(".reminder-form").getAttribute("aria-busy")==="false"'), 'double submit form settled');
  assert.equal(count(REMINDERS_CREATE_CHANNEL, reminders) - before, 1);
  assert.equal((await records()).filter((item) => item.title === doubleTitle).length, 1);
  inject(REMINDERS_CREATE_CHANNEL, {}, reminders);
  passed('Delayed double-click on Create produces exactly one saved reminder');

  const retryTitle = 'QA create retry';
  await fill(retryTitle);
  inject(REMINDERS_CREATE_CHANNEL, { failures: 1 }, reminders);
  await evaluate(reminders, submit);
  await until(async () => await evaluate<boolean>(reminders, 'document.querySelector(".reminder-status").textContent.includes("Could not save")'), 'create error displayed');
  assert.equal(await evaluate(reminders, `document.querySelector(${JSON.stringify(titleInput)}).value`), retryTitle);
  assert.equal(await find(retryTitle), undefined);
  await evaluate(reminders, submit);
  await until(async () => Boolean(await find(retryTitle)), 'failed create retry succeeds');
  await until(async () => await evaluate<boolean>(reminders, 'document.querySelector(".reminder-form").getAttribute("aria-busy")==="false"'), 'retry form settled');
  passed('Failed reminder creation retains the draft and supports retry');

  const unsafeTitle = '<img src=x onerror="window.__qaReminderXss=1">'.padEnd(80, 'x');
  await createUi(unsafeTitle);
  await createUi('QA daily schedule', 'daily');
  await createUi('QA weekly schedule', 'weekly');
  await until(async () => await evaluate<boolean>(reminders, `Boolean(${rowScript(unsafeTitle)})`), 'long literal title rendered');
  assert.equal(await evaluate(reminders, 'document.querySelectorAll(".reminder-list img").length'), 0);
  assert.equal(await evaluate(reminders, 'typeof window.__qaReminderXss'), 'undefined');
  assert.equal((await find('QA daily schedule'))?.repeat, 'daily');
  assert.equal((await find('QA weekly schedule'))?.repeat, 'weekly');
  assert.equal(await evaluate(reminders, `(${rowScript(unsafeTitle)}).querySelector('strong').textContent`), unsafeTitle);
  passed('Long reminder titles render as text and daily/weekly reminders retain their repeat settings');

  const rowsBefore = await evaluate<number>(reminders, 'document.querySelectorAll(".reminder-row").length');
  inject(REMINDERS_LIST_CHANNEL, { failures: 1 }, reminders);
  reminders.webContents.send(REMINDERS_CHANGED_CHANNEL);
  await until(async () => await evaluate<boolean>(reminders, 'Boolean(document.querySelector(".settings-load-message[role=alert]"))'), 'list read error displayed');
  assert.equal(await evaluate(reminders, 'document.querySelectorAll(".reminder-row").length'), rowsBefore);
  await evaluate(reminders, 'document.querySelector(".settings-load-message button").click()');
  await until(async () => await evaluate<boolean>(reminders, '!document.querySelector(".settings-load-message")'), 'reminder read retry recovered');
  passed('Reminder read failure preserves visible records and offers a working retry');

  await createDue('QA pet Done retry');
  await evaluate(pet, 'window.billu.performTimerCommand("startFocus")');
  await evaluate(pet, 'window.billu.performTimerCommand("skip")');
  await until(async () => !(await evaluate<{ pendingCompletion?: unknown }>(pet, 'window.billu.loadTimerState()')).pendingCompletion, 'overlapping timer completion consumed');
  assert.equal(await evaluate(pet, 'Boolean(document.querySelector(".timer-completion-alert"))'), false);
  inject(REMINDERS_UPDATE_CHANNEL, { failures: 1 }, pet);
  await evaluate(pet, 'document.querySelector(".reminder-alert-actions button").click()');
  await until(async () => await evaluate<boolean>(pet, 'document.querySelector(".reminder-alert [role=alert]")?.textContent.includes("Could not save")'), 'pet Done error displayed');
  assert.equal((await find('QA pet Done retry'))?.completedAt, undefined);
  assert.equal(await evaluate(pet, 'document.querySelector(".reminder-alert strong")?.textContent'), 'QA pet Done retry');
  await capture(pet, 'reminder-save-failure');
  await evaluate(pet, 'document.querySelector(".reminder-alert-actions button").click()');
  await until(async () => Boolean((await find('QA pet Done retry'))?.completedAt), 'pet Done retry persisted');
  await until(async () => await evaluate<boolean>(pet, 'document.querySelector(".timer-completion-alert")?.textContent.includes("Focus complete")'), 'queued timer completion shown after reminder resolves');
  await evaluate(pet, 'document.querySelector(".timer-completion-alert").click()');
  await evaluate(pet, 'window.billu.performTimerCommand("stop")');
  passed('Pet Done keeps its alert on save failure, retries, and then shows an overlapping timer completion');

  await createDue('QA pet Snooze retry');
  inject(REMINDERS_UPDATE_CHANNEL, { failures: 1 }, pet);
  await evaluate(pet, 'document.querySelectorAll(".reminder-alert-actions button")[1].click()');
  await until(async () => await evaluate<boolean>(pet, 'document.querySelector(".reminder-alert [role=alert]")?.textContent.includes("Could not save")'), 'pet Snooze error displayed');
  assert.ok((await find('QA pet Snooze retry'))?.presentedAt);
  await evaluate(pet, 'document.querySelectorAll(".reminder-alert-actions button")[1].click()');
  await until(async () => { const item = await find('QA pet Snooze retry'); return Boolean(item && !item.presentedAt && Date.parse(item.triggerAt) > Date.now() + 290_000); }, 'pet Snooze retry schedules five minutes');
  await until(async () => await evaluate<boolean>(pet, '!document.querySelector(".reminder-alert")'), 'snoozed bubble closes');
  passed('Pet Snooze retains the pending alert on failure and schedules five minutes on retry');

  await createDue('QA list Done');
  await until(async () => await evaluate<boolean>(reminders, `(${rowScript('QA list Done')})?.dataset.pending==='true'`), 'list Done pending row ready');
  inject(REMINDERS_UPDATE_CHANNEL, { failures: 1 }, reminders);
  await clickRow('QA list Done', 'Done');
  await until(async () => await evaluate<boolean>(reminders, `(${rowScript('QA list Done')})?.querySelector('[role=status]')?.textContent.includes('Could not save')`), 'pending list save error displayed');
  assert.equal((await find('QA list Done'))?.completedAt, undefined);
  await clickRow('QA list Done', 'Done');
  await until(async () => Boolean((await find('QA list Done'))?.completedAt), 'pending list Done retry persisted');
  await until(async () => await evaluate<boolean>(pet, '!document.querySelector(".reminder-alert")'), 'list Done clears pet alert');
  passed('Pending-list Done reports a save failure and its retry completes the same occurrence');

  await createDue('QA list Snooze');
  await until(async () => await evaluate<boolean>(reminders, `(${rowScript('QA list Snooze')})?.dataset.pending==='true'`), 'list Snooze pending row ready');
  inject(REMINDERS_UPDATE_CHANNEL, { delayMs: 300 }, reminders);
  const snoozeBefore = count(REMINDERS_UPDATE_CHANNEL, reminders);
  await evaluate(reminders, `(()=>{const buttons=(${rowScript('QA list Snooze')}).querySelectorAll('button');buttons[1].click();buttons[0].click()})()`);
  await until(async () => { const item = await find('QA list Snooze'); return Boolean(item && !item.presentedAt && !item.completedAt && Date.parse(item.triggerAt) > Date.now() + 290_000); }, 'pending list Snooze saved');
  assert.equal(count(REMINDERS_UPDATE_CHANNEL, reminders) - snoozeBefore, 1);
  inject(REMINDERS_UPDATE_CHANNEL, {}, reminders);
  await until(async () => await evaluate<boolean>(pet, '!document.querySelector(".reminder-alert")'), 'list Snooze clears pet alert');
  passed('Pending-list Snooze schedules five minutes and rapid conflicting actions produce one update');
  await capture(reminders, 'reminders-complete');

  // Isolated QA records are resolved so later stability cases never receive delayed cues.
  await evaluate(pet, `(async()=>{for(const reminder of await window.billu.listReminders()){
    if(!reminder.completedAt)await window.billu.updateReminder({...reminder,repeat:'none',completedAt:new Date().toISOString()});
  }await window.billu.performTimerCommand('stop')})()`);
  assert.equal((await records()).filter((item) => !item.completedAt).length, 0);
  reminders.close();
}
