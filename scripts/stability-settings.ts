import assert from 'node:assert/strict';
import { Menu, nativeTheme } from 'electron';
import type { AppSettings } from '../src/shared/settingsTypes';
import type { PersistedTimerState } from '../src/shared/timerTypes';
import type { StabilityContext } from './stability-context';

export async function verifySettingsUi(ctx: StabilityContext) {
  const { pet, settings, evaluate, until, pause, inject, passed, capture } = ctx;
  const prefs = () => evaluate<AppSettings>(pet, 'window.billu.loadSettings()');
  const timer = () => evaluate<PersistedTimerState>(pet, 'window.billu.loadTimerState()');
  const tab = (name: string) => evaluate(settings, `document.querySelector('#tab-${name}').click()`);
  const control = (label: string) => `Array.from(document.querySelectorAll('label')).find(el=>el.querySelector('span')?.textContent.trim().startsWith(${JSON.stringify(label)}))?.querySelector('input,select')`;
  const set = async (label: string, value: string | boolean, blur = false) => {
    await evaluate(settings, `(()=>{const el=${control(label)};if(!el)throw new Error('Missing control: '+${JSON.stringify(label)});
      el.focus();if(el.type==='checkbox'){if(el.checked!==${JSON.stringify(value)})el.click();}
      else{const proto=el instanceof HTMLSelectElement?HTMLSelectElement.prototype:HTMLInputElement.prototype;
      Object.getOwnPropertyDescriptor(proto,'value').set.call(el,${JSON.stringify(String(value))});
      el.dispatchEvent(new Event(el instanceof HTMLSelectElement?'change':'input',{bubbles:true}));}return true})()`);
    if (blur) {
      await pause(30);
      await evaluate(settings, `(()=>{const el=${control(label)};
        if(document.activeElement===el)el.blur();
        else el.dispatchEvent(new FocusEvent('focusout',{bubbles:true}));})()`);
    }
  };

  await evaluate(pet, '(async()=>window.billu.saveSettings({...await window.billu.loadSettings(),petSize:288}))()');
  inject('settings:load', { failures: 1 }, settings);
  settings.webContents.reload();
  await until(async () => !settings.webContents.isLoadingMainFrame() && await evaluate<boolean>(settings,
    'document.querySelector(".settings-load-message")?.textContent.includes("Could not load")'), 'settings load failure UI');
  assert.equal(await evaluate(settings, 'document.querySelector(".settings-fields").matches(":disabled")'), true);
  await evaluate(settings, 'document.querySelector(".settings-load-message button").click()');
  await until(async () => await evaluate<boolean>(settings, '!document.querySelector(".settings-fields").matches(":disabled")'), 'settings reload retry');
  assert.equal((await prefs()).petSize, 288);
  passed('Failed settings loading disables edits and Retry restores saved preferences');

  inject('settings:save', { failures: 1 }, settings);
  await evaluate(settings, 'document.querySelector(\'input[name="companion-cat"][value="billy"]\').click()');
  await until(async () => await evaluate<boolean>(settings, 'Boolean(document.querySelector(".cat-picker-error"))'), 'cat save error');
  assert.equal((await prefs()).petId, 'billu');
  assert.equal(await evaluate(settings, 'document.querySelector(\'input[name="companion-cat"]:checked\').value'), 'billu');
  await evaluate(settings, 'document.querySelector(\'input[name="companion-cat"][value="billy"]\').click()');
  await until(async () => (await prefs()).petId === 'billy', 'cat save retry');
  passed('Cat selection rolls back a failed save and succeeds on retry');

  for (const size of ['160', '320', '256']) { await set('Pet size', size); await until(async () => (await prefs()).petSize === Number(size), `pet size ${size}`); }
  for (const speed of ['0.5', '1.5', '1']) { await set('Animation speed', speed); await until(async () => (await prefs()).animationSpeed === Number(speed), `animation speed ${speed}`); }
  for (const value of ['low', 'normal', 'high', 'off'] as const) { await set('Idle behavior', value); await until(async () => (await prefs()).idleFrequency === value, `idle ${value}`); }
  await set('Reduce motion', true); await until(async () => (await prefs()).reducedMotion, 'reduced motion on');
  await set('Reduce motion', false); await until(async () => !(await prefs()).reducedMotion, 'reduced motion off');
  passed('Look controls persist all idle modes, size and speed limits, and reduced motion');

  await tab('companion');
  for (const value of ['brief', 'continuous', 'off'] as const) { await set('When you hover', value); await until(async () => (await prefs()).hoverBehavior === value, `hover ${value}`); }
  const toggles = [['Pet with gentle pointer strokes','pettingEnabled'], ['A hello each day','greetingsEnabled'],
    ['Little speech bubbles','speechEnabled'], ['A happy hop after moving','settleAfterDrag']] as const;
  for (const [label,key] of toggles) for (const value of [true,false]) { await set(label,value); await until(async () => (await prefs())[key] === value, `${label} ${value}`); }
  for (const value of ['jump','spin','wave'] as const) { await set('Favorite trick',value); await until(async () => (await prefs()).favoriteTrick === value, `favorite ${value}`); }
  await set('Your name for greetings', 'QA <friend>', true);
  await until(async () => (await prefs()).greetingName === 'QA <friend>', 'greeting name persisted');
  await set('Bedtime schedule',true); await until(async () => (await prefs()).bedtimeEnabled, 'bedtime enabled');
  await set('Sleep at','22:15'); await set('Wake at','06:45');
  await until(async () => (await prefs()).bedtimeStart === '22:15' && (await prefs()).bedtimeEnd === '06:45', 'bedtime controls');
  await set('Bedtime schedule',false);
  await evaluate(settings, 'Array.from(document.querySelectorAll("button")).find(el=>el.textContent==="Reset personal touches").click()');
  await until(async () => (await prefs()).greetingName === '', 'personal touches reset');
  assert.equal((await prefs()).petId, 'billy');
  passed('Companion controls, bedtime times, greeting name and reset persist without clearing selected cat');

  inject('timer:load-state', { failures: 1 }, settings);
  settings.webContents.reload();
  await until(async () => !settings.webContents.isLoadingMainFrame() && await evaluate<boolean>(settings,'Boolean(document.querySelector("#tab-focus"))'), 'settings reload');
  await tab('focus');
  await until(async () => await evaluate<boolean>(settings,'document.querySelector("#settings-content .settings-load-message")?.textContent.includes("Could not load")'), 'timer init error');
  assert.equal(await evaluate(settings,'document.querySelector("input[type=number]").matches(":disabled")'),true);
  await evaluate(settings,'document.querySelector("#settings-content .settings-load-message button").click()');
  await until(async () => await evaluate<boolean>(settings,'!document.querySelector("input[type=number]").matches(":disabled")'), 'timer load retry');
  await evaluate(pet,'window.billu.performTimerCommand("startFocus")');
  const active = (await timer()).runtime!;
  inject('timer:save-state', { failures: 1 }, settings);
  await set('Focus duration','35',true);
  await until(async () => await evaluate<boolean>(settings,'document.querySelector(".settings-save-error")?.textContent.includes("timer")'), 'timer save error');
  await until(async () => await evaluate<string>(settings,`(${control('Focus duration')}).value`) === '25', 'timer input restored');
  assert.equal((await timer()).settings.focusDurationSeconds,1500);
  await set('Focus duration','35',true); await until(async () => (await timer()).settings.focusDurationSeconds===2100,'timer duration retry');
  await set('Rest duration','9',true); await until(async () => (await timer()).settings.shortBreakDurationSeconds===540,'rest duration save');
  assert.equal((await timer()).runtime?.deadlineMs,active.deadlineMs);
  assert.equal((await timer()).runtime?.totalSeconds,active.totalSeconds);
  await evaluate(pet,'window.billu.performTimerCommand("stop")');
  passed('Timer preference loading/save failures recover; editing durations preserves active session deadline');

  await tab('app');
  for (const value of [false,true]) { await set('Always on top',value); await until(()=>pet.isAlwaysOnTop()===value,`native always-on-top ${value}`); }
  for (const [label,key] of [['Launch at login','launchAtLogin'],['Notifications','notificationsEnabled'],['Sound','soundEnabled']] as const) {
    await set(label,true); await until(async () => (await prefs())[key],`${key} on`);
    await set(label,false); await until(async () => !(await prefs())[key],`${key} off`);
  }
  for (const theme of ['dark','light','system'] as const) {
    await set('Theme',theme); await until(async () => (await prefs()).theme===theme,`theme ${theme}`);
    if(theme!=='system') await until(async () => await evaluate(settings,'document.documentElement.dataset.theme')===theme,'theme painted');
  }
  nativeTheme.themeSource='dark'; await until(async () => await evaluate(settings,'document.documentElement.dataset.theme')==='dark','system dark follows');
  nativeTheme.themeSource='light'; await until(async () => await evaluate(settings,'document.documentElement.dataset.theme')==='light','system light follows');
  nativeTheme.themeSource='system';
  await set('Theme','light');
  await capture(settings,'settings-app');
  passed('App toggles persist, always-on-top changes natively, and system/light/dark theme follows correctly');
  const chooseCat = Menu.getApplicationMenu()?.items.find((item) => item.label === 'Companion')?.submenu?.items.find((item) => item.label === 'Choose cat…');
  assert.ok(chooseCat);
  chooseCat.click(chooseCat, settings, {} as Electron.KeyboardEvent);
  await until(async () => await evaluate<boolean>(settings,'document.querySelector("#tab-appearance").getAttribute("aria-selected")==="true"'), 'Choose cat opens Look');
  assert.equal(await evaluate(settings,'Boolean(document.querySelector(".cat-picker"))'),true);
  passed('Choose cat opens the picker even when the existing Settings window was on another tab');

  for(const invalid of [{petSize:999},{petId:'unknown'},{animationSpeed:NaN},{theme:'invalid'}]) {
    const accepted=await evaluate<boolean>(pet,`(async()=>{try{await window.billu.saveSettings({...await window.billu.loadSettings(),...${JSON.stringify(invalid)}});return true}catch{return false}})()`);
    assert.equal(accepted,false);
  }
  for(const asset of ['billu-asset://sprite-pack/%ZZ','billu-asset://unknown/anything.png']) {
    assert.equal(await evaluate(pet,`fetch(${JSON.stringify(asset)}).then(response=>response.status)`),400);
  }
  passed('Live IPC rejects invalid preferences and malformed/custom-scheme asset requests fail safely');
  const saved=await prefs(); settings.webContents.reload();
  await until(async()=>!settings.webContents.isLoadingMainFrame() && await evaluate<boolean>(settings,'Boolean(document.querySelector(".cat-picker:not(:disabled)"))'),'settings final reload');
  assert.deepEqual(await prefs(),saved);
  passed('Settings survive a fresh renderer reload with the saved cat and preferences intact');
}
