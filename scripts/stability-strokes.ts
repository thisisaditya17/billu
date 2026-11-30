import assert from 'node:assert/strict';
import type { StabilityContext } from './stability-context';

export async function verifyPointerStrokes(ctx: StabilityContext): Promise<void> {
  const { pet, evaluate, until, pause, passed } = ctx;
  const read = <T = unknown>(script: string) => evaluate<T>(pet, script);
  const save = async (petId: 'billu' | 'billy', pettingEnabled: boolean) => {
    await read(`(async()=>window.billu.saveSettings({...await window.billu.loadSettings(),petId:${JSON.stringify(petId)},
      pettingEnabled:${pettingEnabled},hoverBehavior:'off',idleFrequency:'off',animationSpeed:1.5}))()`);
    await until(async () => await read<boolean>(`document.querySelector('main')?.dataset.pet===${JSON.stringify(petId)}`), 'stroke cat selected');
    await read('new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))');
  };
  const active = () => read<string>('document.querySelector("main")?.dataset.animation');
  const move = (x: number, y: number) => pet.webContents.sendInputEvent({ type: 'mouseMove', x, y });
  const inputEvents = ['pointermove', 'pointerdown', 'pointerup', 'pointercancel', 'lostpointercapture',
    'mouseenter', 'mouseleave', 'mouseover', 'mouseout', 'mousemove', 'mousedown', 'mouseup', 'click', 'dblclick', 'blur'];
  await save('billy', false);
  // A new document isolates Electron's pointer injection from the preceding CDP drag stream.
  pet.webContents.reload();
  await until(async () => !pet.webContents.isLoadingMainFrame() && await read<boolean>(
    'document.querySelector("main")?.dataset.pet==="billy"&&document.querySelector("main")?.dataset.paused==="false"'), 'fresh Billy document for pointer strokes');
  await until(async () => await active() === 'idle', 'strokes start settled');
  // React derives enter/leave from mouseover/out, so guard both native event streams during this short fixture.
  await read(`window.__qaStrokeEvents=[];window.__qaBlockedStrokeInputs={};window.__qaStrokeInputGuard=e=>{
    const blocked=e.type==='blur'||e.screenX!==0||e.screenY!==0;
    if(blocked){window.__qaBlockedStrokeInputs[e.type]=(window.__qaBlockedStrokeInputs[e.type]??0)+1;e.stopImmediatePropagation();return;}
    window.__qaStrokeEvents.push({type:e.type,time:performance.now(),screenX:e.screenX,screenY:e.screenY,
      x:e.clientX,y:e.clientY,buttons:e.buttons,pointerId:e.pointerId,blocked,
      captured:document.querySelector('.pet-interaction-target').hasPointerCapture(e.pointerId??1),
      target:e.target?.className,state:document.querySelector('main')?.dataset.animation});};
    for(const type of ${JSON.stringify(inputEvents)})
      window.addEventListener(type,window.__qaStrokeInputGuard,true);true`);
  const stroke = async () => {
    await read('window.billu.setPetPointerInteractive(true)');
    const point = await read<{ x: number; y: number }>(`(()=>{const r=document.querySelector('.pet-interaction-target').getBoundingClientRect();
      return{x:Math.round(r.x+r.width/2),y:Math.round(r.y+r.height/2)}})()`);
    move(point.x - 32, point.y - 12); await pause(380);
    for (const offset of [-32, 32, -32, 32]) { move(point.x + offset, point.y - 12); await pause(120); }
  };
  try {
    await stroke(); assert.equal(await active(), 'idle');
    await save('billu', true); move(2, 2); await pause(50); await stroke();
    await until(async () => await active() === 'happy', 'enabled pointer strokes', 2500);
    await until(async () => await active() === 'idle', 'pointer reaction settles');
    passed('pointer strokes are inert when disabled and trigger affection immediately after enabling');
  } catch (error) {
    throw new Error(`${String(error)} ${JSON.stringify({ bounds: pet.getBounds(),
      diagnostics: await read(`(async()=>({settings:await window.billu.loadSettings(),lifecycle:await window.billu.getPetLifecycle(),
        main:document.querySelector('main')?.dataset,events:window.__qaStrokeEvents,blocked:window.__qaBlockedStrokeInputs,
        captures:[1,2,3].map(id=>[id,document.querySelector('.pet-interaction-target').hasPointerCapture(id)])}))()`) })}`);
  } finally {
    await read(`for(const type of ${JSON.stringify(inputEvents)})
      window.removeEventListener(type,window.__qaStrokeInputGuard,true);delete window.__qaStrokeInputGuard;
      delete window.__qaStrokeEvents;delete window.__qaBlockedStrokeInputs;true`);
  }
}
