import assert from 'node:assert/strict';
import { screen } from 'electron';
import { getPetStageMetrics } from '../src/shared/petStage';
import { REMINDERS_UPDATE_CHANNEL } from '../src/shared/ipcChannels';
import type { AppSettings } from '../src/shared/settingsTypes';
import type { Reminder } from '../src/shared/reminderTypes';
import type { StabilityContext } from './stability-context';

type Rect = { x: number; y: number; width: number; height: number; right: number; bottom: number };
type OverlaySnapshot = { stack: Rect; children: Rect[]; viewport: { width: number; height: number };
  clientHeight: number; scrollHeight: number; scrollTop: number; overflowY: string; visibility: string;
  title: string; error: string; timerVisible: boolean; busy: boolean };

/** Keep the maximum-length actionable reminder visible at actual native screen corners. */
export async function verifyOverlayStability(ctx: StabilityContext): Promise<void> {
  const { pet, evaluate, until, pause, passed, capture, inject, count } = ctx;
  const read = <T = unknown>(script: string) => evaluate<T>(pet, script);
  const saved = await read<AppSettings>('window.billu.loadSettings()');
  const work = screen.getPrimaryDisplay().workArea;
  const createdIds: string[] = [];
  const paint = () => read('new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))');
  const inspect = () => read<OverlaySnapshot>(`(()=>{const s=document.querySelector('.pet-overlay-stack');
    if(!s)throw new Error('Missing overlay stack');const rect=e=>{const r=e.getBoundingClientRect();
    return{x:r.x,y:r.y,width:r.width,height:r.height,right:r.right,bottom:r.bottom}};const style=getComputedStyle(s);
    return{stack:rect(s),children:[...s.children].map(rect),viewport:{width:innerWidth,height:innerHeight},
      clientHeight:s.clientHeight,scrollHeight:s.scrollHeight,scrollTop:s.scrollTop,overflowY:style.overflowY,
      visibility:style.visibility,title:document.querySelector('.reminder-alert strong')?.textContent,
      error:document.querySelector('.reminder-alert [role=alert]')?.textContent??'',
      timerVisible:Boolean(document.querySelector('.timer-bubble')),
      busy:document.querySelector('.reminder-alert')?.getAttribute('aria-busy')==='true'};})()`);
  const diagnostics = async () => ({ bounds: pet.getBounds(), nativeVisible: pet.isVisible(),
    renderer: await read(`(async()=>({visibility:document.visibilityState,lifecycle:await window.billu.getPetLifecycle(),
      animation:document.querySelector('main')?.dataset.animation,paused:document.querySelector('main')?.dataset.paused,
      title:document.querySelector('.reminder-alert strong')?.textContent,busy:document.querySelector('.reminder-alert')?.getAttribute('aria-busy'),
      error:document.querySelector('.reminder-alert [role=alert]')?.textContent,
      overlay:document.querySelector('.pet-overlay-stack')?.getBoundingClientRect().toJSON()}))()`) });
  const clickDone = async (label: string) => {
    try {
      await until(async () => await read<boolean>(`(()=>{const b=document.querySelector('.reminder-alert-actions button');
        return Boolean(b&&b.getAttribute('aria-disabled')!=='true'&&b.getBoundingClientRect().width>0)})()`), `${label}: Done available`, 4000);
    } catch (error) { throw new Error(`${String(error)} ${JSON.stringify(await diagnostics())}`); }
    const target = await read<{ point?: { x: number; y: number }; reason?: string }>(`(()=>{const b=document.querySelector('.reminder-alert-actions button');
      if(!b||b.getAttribute('aria-disabled')==='true')return{reason:'Done became unavailable'};
      b.scrollIntoView({block:'nearest',inline:'nearest'});const r=b.getBoundingClientRect();
      const x=Math.round(r.x+r.width/2),y=Math.round(r.y+r.height/2);
      if(document.elementFromPoint(x,y)?.closest('button')!==b)return{reason:'Done is clipped or covered'};
      return{point:{x,y}}})()`);
    if (!target.point) throw new Error(`${label}: ${target.reason} ${JSON.stringify(await diagnostics())}`);
    await read('window.billu.setPetPointerInteractive(true)');
    pet.focus(); pet.webContents.focus();
    pet.webContents.sendInputEvent({ type: 'mouseMove', ...target.point });
    pet.webContents.sendInputEvent({ type: 'mouseDown', ...target.point, button: 'left', clickCount: 1 });
    pet.webContents.sendInputEvent({ type: 'mouseUp', ...target.point, button: 'left', clickCount: 1 });
  };
  const assertVisible = async (title: string, label: string) => {
    await paint();
    const current = await inspect(), bounds = pet.getBounds();
    const { stack } = current;
    assert.equal(current.title, title, `${label}: the entire 80-character title remains in the alert`);
    assert.ok(current.error.includes('Could not save'), `${label}: failed-save feedback remains visible`);
    assert.equal(current.timerVisible, true, `${label}: the running timer shares the stack`);
    assert.equal(current.visibility, 'visible');
    assert.equal(current.busy, false);
    assert.ok(stack.width <= 280 && stack.width >= 220, `${label}: the card keeps its supported readable width`);
    assert.ok(stack.x >= 7 && stack.y >= 7 && stack.right <= current.viewport.width - 7 &&
      stack.bottom <= current.viewport.height - 7, `${label}: stack stays inside the native viewport`);
    assert.ok(bounds.x + stack.x >= work.x + 7 && bounds.y + stack.y >= work.y + 7 &&
      bounds.x + stack.right <= work.x + work.width - 7 && bounds.y + stack.bottom <= work.y + work.height - 7,
    `${label}: stack stays on the screen work area`);
    assert.ok(current.children.every((child) => child.x >= stack.x - 1 && child.right <= stack.right + 1),
      `${label}: child cards do not overflow the stack horizontally`);
    if (current.scrollHeight > current.clientHeight + 1) {
      assert.ok(['auto', 'scroll'].includes(current.overflowY), `${label}: a constrained stack can scroll`);
      await read('document.querySelector(".pet-overlay-stack").scrollTop=10000');
      assert.ok((await inspect()).scrollTop > 0, `${label}: lower controls can be reached by scrolling`);
    } else {
      assert.ok(current.children.every((child) => child.y >= stack.y - 1 && child.bottom <= stack.bottom + 1),
        `${label}: every normal-height card is fully visible`);
    }
    // Hit-test both actual buttons, scrolling only when the visible viewport requires it.
    assert.equal(await read(`(()=>{const buttons=[...document.querySelectorAll('.reminder-alert-actions button')];
      return buttons.length===2&&buttons.every(b=>{b.scrollIntoView({block:'nearest',inline:'nearest'});
        const r=b.getBoundingClientRect();return document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)?.closest('button')===b})})()`), true,
    `${label}: Done and Snooze are reachable and unobstructed`);
  };

  try {
    await read('window.billu.performTimerCommand("stop")');
    await read('window.billu.saveCompanionState({manualNap:false})');
    await read(`window.billu.saveSettings(${JSON.stringify({ ...saved, hoverBehavior: 'off', idleFrequency: 'off',
      greetingsEnabled: false, speechEnabled: false, reducedMotion: true, pettingEnabled: false,
      settleAfterDrag: false, bedtimeEnabled: false, notificationsEnabled: false, soundEnabled: false })})`);
    for (const petSize of [160, 320]) {
      const metrics = getPetStageMetrics(petSize);
      await read(`(async()=>window.billu.saveSettings({...await window.billu.loadSettings(),petSize:${petSize}}))()`);
      await until(async () => await read<number>('document.querySelector(".pet-interaction-target").getBoundingClientRect().width') === petSize &&
        pet.getBounds().width === metrics.windowWidth, `${petSize}px pet size applied`);
      await read('window.billu.performTimerCommand("startFocus")');
      await until(async () => await read<boolean>('Boolean(document.querySelector(".timer-bubble"))'), 'running timer visible');
      for (const [name, right, bottom] of [['top-left', false, false], ['top-right', true, false],
        ['bottom-left', false, true], ['bottom-right', true, true]] as const) {
        const x = work.x + (right ? work.width - petSize : 0) - metrics.paddingX;
        const y = work.y + (bottom ? work.height - petSize : 0) - metrics.paddingTop;
        // macOS constrains native window origins below its menu bar, even for transparent windows.
        const reachableY = process.platform === 'darwin' ? Math.max(work.y, y) : y;
        pet.setPosition(x, y, false);
        await pause(100);
        console.log('OVERLAY CORNER BOUNDS', { petSize, name, requested: { x, y }, actual: pet.getBounds(), work });
        await until(() => pet.getBounds().x === x && pet.getBounds().y === reachableY, `${name} reachable native corner`);
        await pause(80); await paint();
        // Every corner gets a fresh alert after movement, independent of the previous alert's passive expiry.
        const title = `${petSize} ${name}: `.padEnd(80, 'W');
        const reminder = await read<Reminder>(`window.billu.createReminder({title:${JSON.stringify(title)},
          triggerAt:new Date(Date.now()-1000).toISOString(),repeat:'none'})`);
        createdIds.push(reminder.id);
        await until(async () => await read<string>('document.querySelector(".reminder-alert strong")?.textContent') === title,
          `${petSize}px ${name}: fresh long reminder presented`);
        // The real Done action persists through reminders:update, not a separate dismiss channel.
        inject(REMINDERS_UPDATE_CHANNEL, { failures: 1 }, pet);
        const calls = count(REMINDERS_UPDATE_CHANNEL, pet);
        await clickDone(`${petSize}px ${name} injected failure`);
        await until(() => count(REMINDERS_UPDATE_CHANNEL, pet) > calls, `${name} Done is natively clickable`);
        await until(async () => await read<boolean>('document.querySelector(".reminder-alert [role=alert]")?.textContent.includes("Could not save")'), 'failed Done remains actionable');
        assert.equal(count(REMINDERS_UPDATE_CHANNEL, pet), calls + 1);
        await assertVisible(title, `${petSize}px ${name}`);
        await capture(pet, `overlay-${petSize}-${name}`);
        inject(REMINDERS_UPDATE_CHANNEL, {}, pet);
        await clickDone(`${petSize}px ${name} retry`);
        await until(async () => await read<boolean>(`(async()=>(await window.billu.listReminders()).some(r=>r.id===${JSON.stringify(reminder.id)}&&Boolean(r.completedAt)))()`),
          `${petSize}px ${name}: corner reminder Done persisted`);
        await until(async () => await read<boolean>('!document.querySelector(".reminder-alert")'), `${petSize}px ${name}: corner reminder closed`);
      }
      passed(`${petSize}px pet: long reminder, timer, save error, Done and Snooze fit all four reachable native corners`);
    }
  } finally {
    inject(REMINDERS_UPDATE_CHANNEL, {}, pet);
    await read(`(async()=>{for(const reminder of await window.billu.listReminders()){
      if(${JSON.stringify(createdIds)}.includes(reminder.id)&&!reminder.completedAt)
        await window.billu.updateReminder({...reminder,repeat:'none',completedAt:new Date().toISOString()});
    }await window.billu.performTimerCommand('stop')})()`);
    await read(`window.billu.saveSettings(${JSON.stringify({ ...saved, petSize: 256, reducedMotion: false,
      hoverBehavior: 'off', idleFrequency: 'off', greetingsEnabled: false, speechEnabled: false, pettingEnabled: false })})`);
    const metrics = getPetStageMetrics(256);
    pet.setPosition(Math.round(work.x + work.width / 2 - metrics.windowWidth / 2),
      Math.round(work.y + work.height / 2 - metrics.windowHeight / 2), false);
    pet.webContents.sendInputEvent({ type: 'mouseMove', x: 2, y: 2 });
    await paint();
  }
}
