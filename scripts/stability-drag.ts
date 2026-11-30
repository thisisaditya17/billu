import assert from 'node:assert/strict';
import { screen } from 'electron';
import { getPetStageMetrics } from '../src/shared/petStage';
import type { StabilityContext } from './stability-context';

export async function verifyNativeDrag(ctx: StabilityContext) {
  const { pet, evaluate, until, pause, passed } = ctx;
  const read = <T = unknown>(script: string) => evaluate<T>(pet, script);
  await read(`(async()=>{await window.billu.performTimerCommand('stop');await window.billu.saveCompanionState({manualNap:false});
    await window.billu.saveSettings({...await window.billu.loadSettings(),petSize:256,hoverBehavior:'off',idleFrequency:'off',
      bedtimeEnabled:false,pettingEnabled:false,settleAfterDrag:false,greetingsEnabled:false})})()`);
  await until(async () => await read<boolean>('document.querySelector("main").dataset.animation==="idle"'), 'drag starts settled');
  const metrics = getPetStageMetrics(256), work = screen.getPrimaryDisplay().workArea;
  pet.setPosition(Math.round(work.x + (work.width - metrics.windowWidth) / 2), Math.round(work.y + (work.height - metrics.windowHeight) / 2));
  pet.focus(); pet.webContents.focus();
  await pause(100);
  await read(`window.__qaPointerEvents=[];window.__qaPointerLog=e=>window.__qaPointerEvents.push({type:e.type,x:e.screenX,y:e.screenY,
    clientX:e.clientX,clientY:e.clientY,buttons:e.buttons,primary:e.isPrimary,target:e.target.className});
    for(const type of ['pointerdown','pointermove','pointerup','pointercancel','blur'])window.addEventListener(type,window.__qaPointerLog);true`);
  await read('window.billu.setPetPointerInteractive(true)');
  const point = await read<{ x: number; y: number }>(`(()=>{const b=document.querySelector('.pet-interaction-target').getBoundingClientRect();
    return {x:Math.round(b.x+b.width/2),y:Math.round(b.y+b.height/2)}})()`);
  const start = pet.getBounds();
  // Electron sendInputEvent leaves screenX/Y at zero; CDP populates the coordinates used by dragging.
  pet.webContents.debugger.attach('1.3');
  const pointer = (type: string, x: number, y: number, held = false) => pet.webContents.debugger.sendCommand('Input.dispatchMouseEvent', {
    type, x, y, button: type === 'mouseMoved' ? 'none' : 'left', buttons: held ? 1 : 0, clickCount: type === 'mouseMoved' ? 0 : 1
  });
  await pointer('mouseMoved', point.x, point.y);
  await pointer('mousePressed', point.x, point.y, true);
  await pointer('mouseMoved', point.x + 20, point.y + 18, true);
  try {
    await until(() => pet.getBounds().x === start.x + 20 && pet.getBounds().y === start.y + 18, 'native drag retains grabbed offset');
  } catch (error) {
    throw new Error(`${String(error)} ${JSON.stringify({ start, end: pet.getBounds(), point, work,
      pointerEvents: await read('window.__qaPointerEvents') })}`);
  }
  await pointer('mouseReleased', point.x, point.y);
  assert.equal(await read('document.querySelector(".pet-interaction-target").hasPointerCapture(1)'), false,
    'The first native release clears pointer capture');
  assert.ok(await read<boolean>('window.__qaPointerEvents.some(event=>event.type==="pointerup"&&event.target==="pet-interaction-target"&&event.buttons===0)'),
    'The release reaches the captured pet target');
  pet.webContents.debugger.detach();
  await pause(550);
  assert.equal(await read('document.querySelector("main").dataset.animation'), 'idle', 'Dragging produces no delayed surprise');
  // Exercise the same bounded movement IPC used by dragging, without a second Chromium synthetic pointer stream.
  for (let step = 0; step < Math.ceil(Math.max(work.width, work.height) / 240) + 2; step++) {
    await read('window.billu.movePetWindowBy({deltaX:-240,deltaY:-240})');
  }
  const reachedEdge = () => pet.getBounds().x === work.x - metrics.paddingX &&
    pet.getBounds().y === (process.platform === 'darwin' ? work.y : work.y - metrics.paddingTop);
  assert.ok(reachedEdge(), `Native movement clamps at reachable edge ${JSON.stringify({ bounds: pet.getBounds(), work })}`);
  const edge = pet.getBounds();
  assert.ok(screen.getAllDisplays().some(({ workArea: area }) => edge.x + metrics.paddingX >= area.x &&
    edge.y + metrics.paddingTop >= area.y && edge.x + metrics.paddingX + 256 <= area.x + area.width &&
    edge.y + metrics.paddingTop + 256 <= area.y + area.height), 'Visible pet stays on a screen work area');
  assert.equal(await read('document.querySelector("main").dataset.animation'), 'idle');
  await read(`for(const type of ['pointerdown','pointermove','pointerup','pointercancel','blur'])window.removeEventListener(type,window.__qaPointerLog);
    delete window.__qaPointerLog;delete window.__qaPointerEvents;true`);
  passed('native drag preserves its offset, releases capture and suppresses false clicks; bounded movement IPC clamps screen edges');
}
