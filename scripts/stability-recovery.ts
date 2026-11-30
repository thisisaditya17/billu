import assert from 'node:assert/strict';
import { PET_COMMAND_CHANNEL } from '../src/shared/ipcChannels';
import type { StabilityContext } from './stability-context';

export async function verifyRecovery(ctx: StabilityContext) {
  const { pet, evaluate, until, inject, passed, pause } = ctx;
  const read = <T = unknown>(script: string) => evaluate<T>(pet, script);
  const active = () => read<string>('document.querySelector("main")?.dataset.animation');
  await read('window.billu.performTimerCommand("stop")');
  await read('window.billu.saveCompanionState({manualNap:false})');
  await read('(async()=>window.billu.saveSettings({...await window.billu.loadSettings(),petId:"billy",hoverBehavior:"off",idleFrequency:"off",greetingsEnabled:false,soundEnabled:false,speechEnabled:false,bedtimeEnabled:false,reducedMotion:false,animationSpeed:1}))()');
  inject('companion:load', { failures: 1 }, pet);
  inject('timer:load-state', { failures: 1 }, pet);
  const source = 'custom/spritesheets/boop_grid.png';
  ctx.failAsset(source, 1);
  pet.webContents.debugger.attach('1.3');
  await pet.webContents.debugger.sendCommand('Network.enable');
  await pet.webContents.debugger.sendCommand('Network.setCacheDisabled', { cacheDisabled: true });
  await pet.webContents.session.clearCache();
  pet.webContents.reloadIgnoringCache();
  await until(async () => !pet.webContents.isLoadingMainFrame() && await read<boolean>('document.querySelector("main")?.dataset.pet==="billy"'), 'recovery renderer loads');
  try { await until(() => ctx.assetCount(source) >= 2, 'failed sprite retried at its same URL', 15000); }
  catch (error) { throw new Error(`${String(error)}; observed asset requests: ${ctx.assetCount(source)}`); }
  await until(async () => await read<boolean>('document.querySelector("main")?.dataset.paused==="false"'), 'startup IPC failures recover automatically', 15000);
  assert.ok(ctx.count('companion:load', pet) >= 2);
  assert.ok(ctx.count('timer:load-state', pet) >= 2);
  await until(async () => await active() === 'idle', 'recovery resting state');
  let lastAttempt = 0;
  await until(async () => {
    const state = await active();
    if (state === 'boop' && await read<boolean>(`document.querySelector('.billu-sprite').style.backgroundImage.includes(${JSON.stringify(source)})`)) return true;
    // A request reaching the protocol is not proof that all atlas decoding has completed.
    // Retry the explicit action while recovery settles; do not queue requests during playback.
    if (state === 'idle' && Date.now() - lastAttempt > 500) {
      lastAttempt = Date.now(); pet.webContents.send(PET_COMMAND_CHANNEL, 'boop');
    }
    return false;
  }, 'recovered sprite plays');
  await until(async () => await active() === 'idle', 'recovered clip settles');
  const settledHits = ctx.assetCount(source);
  await pause(1800);
  assert.equal(ctx.assetCount(source), settledHits, 'Successful recovery does not keep polling the image');
  await pet.webContents.debugger.sendCommand('Network.setCacheDisabled', { cacheDisabled: false });
  pet.webContents.debugger.detach();
  passed('Transient companion/timer IPC and sprite failures recover without relaunch or endless retry polling');
}
