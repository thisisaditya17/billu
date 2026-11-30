import assert from 'node:assert/strict';
import { app, powerMonitor, type KeyboardInputEvent } from 'electron';
import type { PetCommand } from '../src/shared/companionTypes';
import type { AppSettings } from '../src/shared/settingsTypes';
import { PET_COMMAND_CHANNEL } from '../src/shared/ipcChannels';
import { verifyNativeDrag } from './stability-drag';
import { verifyPointerStrokes } from './stability-strokes';
import type { StabilityContext } from './stability-context';

type Pose = { state: string; pet: string; paused: string; napping: string; reduced: string; frame: number;
  image: string; x: number; y: number; right: number; bottom: number; width: number; height: number;
  viewportWidth: number; viewportHeight: number; targetX: number; targetY: number; targetSize: number };

/** Exercise real renderer inputs and native lifecycle changes in the isolated production fixture. */
export async function verifyPetStability(context: StabilityContext): Promise<void> {
  const { pet, evaluate, until, pause, passed, capture } = context;
  const read = <T = unknown>(script: string) => evaluate<T>(pet, script);
  const pose = () => read<Pose>(`(()=>{const main=document.querySelector('main'),s=document.querySelector('.billu-sprite');
    const b=s.getBoundingClientRect(),t=document.querySelector('.pet-interaction-target').getBoundingClientRect();
    const p=s.style.backgroundPosition.split(' ').map(parseFloat);return {state:main.dataset.animation,pet:main.dataset.pet,
      paused:main.dataset.paused,napping:main.dataset.napping,reduced:main.dataset.reducedMotion,
      frame:-(p[0]||0)/256-4*(p[1]||0)/256,image:s.style.backgroundImage,
      x:b.x,y:b.y,right:b.right,bottom:b.bottom,width:b.width,height:b.height,
      viewportWidth:innerWidth,viewportHeight:innerHeight,targetX:Math.round(t.x+t.width/2),
      targetY:Math.round(t.y+t.height/2),targetSize:t.width};})()`);
  const active = async () => (await pose()).state;
  const save = async (patch: Partial<AppSettings>) => {
    await read(`(async()=>window.billu.saveSettings({...await window.billu.loadSettings(),...${JSON.stringify(patch)}}))()`);
    await read('new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))');
    await until(async () => {
      const current = await pose();
      return (!patch.petId || current.pet === patch.petId) && (!patch.petSize || current.targetSize === patch.petSize) &&
        (patch.reducedMotion === undefined || current.reduced === String(patch.reducedMotion));
    }, 'pet preferences rendered');
  };
  const send = (command: PetCommand) => pet.webContents.send(PET_COMMAND_CHANNEL, command);
  const settle = async () => {
    try { await until(async () => await active() === 'idle', 'pet settles'); }
    catch (error) { throw new Error(`${String(error)} ${JSON.stringify({ pose: await pose(), bounds: pet.getBounds(),
      visible: pet.isVisible(), hidden: app.isHidden(), lifecycle: await read('window.billu.getPetLifecycle()') })}`); }
  };
  const play = async (command: PetCommand) => { send(command); await until(async () => await active() === command, `${command} starts`); };
  const move = (x: number, y: number) => pet.webContents.sendInputEvent({ type: 'mouseMove', x, y });
  const leave = async () => { move(2, 2); await pause(50); };
  const enter = async () => {
    await read('window.billu.setPetPointerInteractive(true)');
    const current = await pose(); move(current.targetX, current.targetY);
  };
  const key = async (keyCode: string, modifiers: KeyboardInputEvent['modifiers'] = []) => {
    pet.focus(); pet.webContents.focus();
    await read('document.querySelector(".pet-interaction-target").focus()');
    await context.key(pet, keyCode, modifiers);
  };
  await read('window.billu.performTimerCommand("stop")');
  await read('window.billu.saveCompanionState({manualNap:false})');
  await save({ hoverBehavior: 'off', idleFrequency: 'off', greetingsEnabled: false, speechEnabled: false,
    reducedMotion: false, settleAfterDrag: false, pettingEnabled: false, bedtimeEnabled: false, focusRest: 'sleepy' });
  await leave(); await settle();

  // Unit tests cover every frame/state at both speed extremes; these six clips inspect native rendering.
  for (const [petId, clips] of [['billu', ['nuzzle', 'spin', 'boop']], ['billy', ['peek', 'jump', 'scoot']]] as const) {
    for (let index = 0; index < clips.length; index++) {
      const petSize = index === 0 ? 160 : 320, animationSpeed = index === 0 ? 0.5 : 1.5;
      await save({ petId, petSize, animationSpeed });
      await settle(); await play(clips[index]);
      for (let sample = 0; sample < 3; sample++) {
        await pause(120);
        const current = await pose();
        assert.equal(current.targetSize, petSize);
        assert.ok(current.image.includes(petId === 'billy' ? '://billy-pack/' : '://sprite-pack/'));
        assert.ok([current.x, current.y, current.right, current.bottom].every(Number.isFinite));
        assert.ok(current.x >= -1 && current.y >= -1 && current.right <= current.viewportWidth + 1 &&
          current.bottom <= current.viewportHeight + 1, `${petId} ${clips[index]} remains inside its native canvas`);
      }
      if (index === 2) await capture(pet, `${petId}-large-interaction`);
      await settle();
    }
  }
  passed('both cats render new and existing moves at 160/320px and 0.5×/1.5× without canvas clipping');

  await save({ petId: 'billy', petSize: 256, animationSpeed: 0.5 });
  for (const lifecycle of ['hidden', 'suspended'] as const) {
    await play('peek');
    await until(async () => (await pose()).frame >= 2, 'custom clip advances before pausing');
    await read(`window.__qaFrames=[];window.__qaFrameObserver=new MutationObserver(()=>{
      const p=document.querySelector('.billu-sprite').style.backgroundPosition.split(' ').map(parseFloat);
      window.__qaFrames.push(-(p[0]||0)/256-4*(p[1]||0)/256)});
      window.__qaFrameObserver.observe(document.querySelector('.billu-sprite'),{attributes:true,attributeFilter:['style']});true`);
    if (lifecycle === 'hidden') await read('window.billu.hidePetForOneHour()');
    else powerMonitor.emit('suspend');
    await until(async () => (await pose()).paused === 'true', `${lifecycle} pauses renderer`);
    const frozen = await pose();
    await pause(350);
    const held = await pose();
    assert.equal(held.state, 'peek'); assert.equal(held.frame, frozen.frame); assert.equal(held.image, frozen.image);
    await read('window.__qaFrames=[];true');
    if (lifecycle === 'hidden') await read('window.billu.showPet()');
    else powerMonitor.emit('resume');
    await until(async () => (await pose()).paused === 'false' && (await pose()).frame > frozen.frame, `${lifecycle} resumes remaining frames`);
    const resumed = await read<number[]>('window.__qaFrameObserver.disconnect();window.__qaFrames');
    assert.ok(resumed.length > 0 && resumed.every((frame) => frame >= frozen.frame), 'Resuming never restarts the custom clip at frame zero');
    assert.equal(await active(), 'peek');
    await settle();
  }
  passed('hiding and system suspension freeze the same custom clip and resume its remaining frames');
  if (process.platform === 'darwin') {
    app.hide();
    await until(() => app.isHidden(), 'native app Hide');
    await until(async () => (await pose()).paused === 'true', 'native app Hide pauses pet');
    await read('window.billu.showPet()');
    await until(async () => !app.isHidden() && (await pose()).paused === 'false', 'Show recovers app Hide');
    passed('macOS app Hide and Show recover pet visibility and animation lifecycle');
  }
  pet.webContents.debugger.attach('1.3');
  await pet.webContents.debugger.sendCommand('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  await until(async () => (await pose()).reduced === 'true', 'system reduced-motion media query');
  await pet.webContents.debugger.sendCommand('Emulation.setEmulatedMedia', { features: [] });
  pet.webContents.debugger.detach();
  await until(async () => (await pose()).reduced === 'false', 'system reduced-motion reset');
  passed('system reduced-motion media-query changes reach the pet without changing OS preferences');
  await play('peek');
  await until(async () => (await pose()).frame >= 2, 'custom motion before reduction');
  const beforeReduction = await pose();
  await save({ reducedMotion: true });
  await pause(180); const reduced = await pose(); await pause(180);
  assert.equal(reduced.state, 'peek'); assert.equal(reduced.frame, (await pose()).frame);
  assert.equal(await read('document.querySelector(".billu-sprite").getAnimations().length'), 0);
  await save({ reducedMotion: false });
  await until(async () => (await pose()).frame > beforeReduction.frame, 'restored motion seeks forward');
  await settle();
  passed('reduced motion toggles during a custom clip without replaying elapsed frames or leaving transforms');

  await save({ animationSpeed: 1.5, hoverBehavior: 'brief' });
  await leave(); await enter(); await pause(60); await leave(); await pause(230);
  assert.equal(await active(), 'idle', 'A quick traversal does not invite a dance');
  await enter(); await until(async () => await active() === 'dance', 'intentional brief hover'); await settle();
  await pause(300); assert.equal(await active(), 'idle', 'A stationary pointer does not retrigger brief dancing');
  await leave(); await save({ hoverBehavior: 'off' }); await enter(); await pause(260);
  assert.equal(await active(), 'idle');
  await save({ hoverBehavior: 'continuous' });
  await until(async () => await active() === 'dance', 'continuous hover');
  await play('boop'); await until(async () => await active() === 'dance', 'continuous dance resumes after boop');
  await leave(); await settle();
  passed('brief hover requires intent, off stays settled, and continuous hover resumes after play until leave');

  await read('window.billu.performTimerCommand("startFocus")');
  await until(async () => await active() === 'sleepy', 'focus resting');
  await enter(); await pause(260); assert.equal(await active(), 'sleepy');
  await save({ focusRest: 'idle' }); await until(async () => await active() === 'idle', 'focus idle preference');
  await leave(); await enter(); await pause(260); assert.equal(await active(), 'idle');
  await leave(); await read('window.billu.performTimerCommand("stop")'); await settle();
  for (const modifiers of [['control'], ['alt'], ['meta'], ['isautorepeat']] as KeyboardInputEvent['modifiers'][]) {
    await key('N', modifiers); await pause(70); assert.equal((await pose()).napping, 'false');
  }
  await key('N'); await until(async () => (await pose()).napping === 'true' && await active() === 'sleepy', 'keyboard nap');
  await enter(); await pause(260); assert.equal(await active(), 'sleepy');
  await leave(); await key('W'); await settle();
  await save({ hoverBehavior: 'off' });
  await key('Enter'); await until(async () => await active() === 'happy', 'keyboard pet'); await settle();
  await key('Space'); await until(async () => !['idle', 'sleepy'].includes(await active()), 'keyboard surprise'); await settle();
  passed('focus preferences and naps suppress hover; N/W/Enter/Space work and modifiers or repeats do not trigger nap');

  await verifyNativeDrag(context);

  await verifyPointerStrokes(context);

  await read('window.billu.createReminder({title:"Pet stability priority",triggerAt:new Date(Date.now()+250).toISOString(),repeat:"none"})');
  await until(async () => await active() === 'reminder', 'priority reminder claimed');
  await read(`(async()=>{const settings=await window.billu.loadSettings();
    await Promise.all(['billy','billu','billy'].map(petId=>window.billu.saveSettings({...settings,petId})));})()`);
  await until(async () => (await pose()).pet === 'billy', 'rapid cat switches settle');
  send('routine'); await pause(300); assert.equal(await active(), 'reminder');
  assert.equal(await read('document.querySelector(".reminder-alert strong")?.textContent'), 'Pet stability priority');
  await read('document.querySelector(".reminder-alert-actions button:first-child").click()'); await settle();
  await pause(1500); assert.equal(await active(), 'idle', 'Old routine callbacks never leak after switching');
  passed('rapid cat switches preserve reminder priority and discard old reaction sequences');
  await save({ petId: 'billu', petSize: 256, animationSpeed: 1, pettingEnabled: false, focusRest: 'sleepy' });
  await leave();
}
