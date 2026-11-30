import assert from 'node:assert/strict';
import { Menu, nativeImage, powerMonitor, type BrowserWindow } from 'electron';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import customMetadata from '../assets/billy_sprite_pack/custom/metadata.json';
import originalMetadata from '../assets/billy_sprite_pack/metadata.json';
import type { PetCommand } from '../src/shared/companionTypes';
import { TIMER_COMMAND_CHANNEL } from '../src/shared/ipcChannels';
import { PETS } from '../src/shared/petTypes';

type SmokeContext = {
  pet: BrowserWindow;
  settings: BrowserWindow;
  until: (predicate: () => boolean | Promise<boolean>, label: string, timeout?: number) => Promise<void>;
  pause: (milliseconds: number) => Promise<void>;
  capture: (window: BrowserWindow, filename: string) => Promise<void>;
  passed: (label: string) => void;
  send: (command: PetCommand) => void;
};

/** Runs against the same isolated Electron profile as the main desktop smoke suite. */
export async function verifyBilly({ pet, settings, until, pause, capture, passed, send }: SmokeContext): Promise<void> {
  const evaluate = <Value>(script: string): Promise<Value> => pet.webContents.executeJavaScript(script);
  const inSettings = <Value>(script: string): Promise<Value> => settings.webContents.executeJavaScript(script);
  const active = () => evaluate<string>('document.querySelector("main")?.dataset.animation');
  const pose = () => evaluate('(()=>{const s=document.querySelector(".billu-sprite");return {frame:s.style.backgroundPosition,transform:getComputedStyle(s).transform}})()');
  const save = (patch: object) => evaluate(`(async()=>window.billu.saveSettings({...await window.billu.loadSettings(),...${JSON.stringify(patch)}}))()`);
  const confirmChoice = async (petId: 'billu' | 'billy') => {
    await until(async () => await evaluate<boolean>(`document.querySelector('main')?.dataset.pet === '${petId}'`) &&
      await evaluate<string>('(async()=>(await window.billu.loadSettings()).petId)()') === petId, `${petId} selected and saved`);
    await until(async () => await evaluate<boolean>(`(()=>{const image=document.querySelector('.billu-sprite')?.style.backgroundImage;return Boolean(image) && image.includes('billy') === ${petId === 'billy'}})()`), `${petId} sheet painted`);
    await until(async () => await inSettings<boolean>(`Boolean(document.querySelector('input[name="companion-cat"][value="${petId}"]:checked:not(:disabled)'))`), `${petId} selection ready`);
  };
  const choose = async (petId: 'billu' | 'billy') => {
    await inSettings('document.querySelector("#tab-appearance")?.click()');
    await until(async () => await inSettings<boolean>(`Boolean(document.querySelector('input[name="companion-cat"][value="${petId}"]:not(:disabled)'))`), `${petId} choice ready`);
    await inSettings(`document.querySelector('input[name="companion-cat"][value="${petId}"]').click()`);
    await confirmChoice(petId);
  };

  await inSettings('document.querySelector("#tab-appearance").click()');
  const bounds = pet.getBounds();
  await until(async () => await active() === 'idle', 'idle before choosing Billy');
  const billuIdle = await evaluate<string>('document.querySelector(".billu-sprite").style.backgroundImage');
  await choose('billy');
  assert.equal(await evaluate('document.querySelector("main").getAttribute("aria-label")'), 'Billy');
  assert.notEqual(await evaluate('document.querySelector(".billu-sprite").style.backgroundImage'), billuIdle);
  assert.deepEqual(pet.getBounds(), bounds);
  await capture(settings, 'settings-cat-picker.png');
  await save({ theme: 'dark' });
  await until(async () => await inSettings<boolean>('document.documentElement.dataset.theme === "dark"'), 'dark cat picker');
  await until(async () => await inSettings<boolean>('getComputedStyle(document.querySelector(\'.cat-card[data-selected="false"]\')).backgroundColor === "rgb(43, 33, 56)"'), 'dark card transition settled');
  await capture(settings, 'settings-cat-picker-dark.png');
  await save({ theme: 'light' });
  await until(async () => await inSettings<boolean>('document.documentElement.dataset.theme === "light"'), 'light cat picker restored');
  await capture(pet, 'billy-idle.png');
  const sheet = await evaluate<{ width: number; height: number; background: string; naturalWidth: number; naturalHeight: number }>(`(async()=>{
    const sprite=document.querySelector('.billu-sprite');
    const image=new Image(); image.src=sprite.style.backgroundImage.slice(5,-2); await image.decode();
    return {width:sprite.offsetWidth,height:sprite.offsetHeight,background:sprite.style.backgroundSize,naturalWidth:image.naturalWidth,naturalHeight:image.naturalHeight};
  })()`);
  assert.equal(sheet.width, 256);
  assert.equal(sheet.height, 256);
  assert.equal(sheet.background, '1536px 1280px');
  assert.equal(sheet.naturalWidth, 3072);
  assert.equal(sheet.naturalHeight, 2560);
  passed('Billy keeps the original resting artwork and Retina sizing alongside custom interaction atlases');
  pet.webContents.reload();
  await until(async () => !pet.webContents.isLoadingMainFrame() && await evaluate<boolean>('document.querySelector("main")?.dataset.pet === "billy"') && await active() === 'idle', 'Billy reload');
  passed('cat picker selects Billy immediately, preserves window position, and persists across reload');
  settings.focus();
  settings.webContents.focus();
  await inSettings('document.querySelector(\'input[name="companion-cat"]:checked\').focus()');
  for (const [keyCode, petId] of [['Left', 'billu'], ['Right', 'billy']] as const) {
    settings.webContents.sendInputEvent({ type: 'keyDown', keyCode });
    settings.webContents.sendInputEvent({ type: 'keyUp', keyCode });
    await confirmChoice(petId);
    assert.equal(await inSettings('document.activeElement?.value'), petId, 'Cat choice retains keyboard focus after saving');
  }
  passed('native arrow keys switch both cats and retain keyboard focus after saving');

  for (const command of ['wave', 'jump', 'spin', 'happy', 'dance'] as const) {
    send(command);
    await until(async () => await active() === command, `Billy ${command}`);
    if (command === 'spin' || command === 'dance') { await pause(160); await capture(pet, `billy-${command}.png`); }
    await until(async () => await active() === 'idle', `Billy ${command} settles`);
  }
  passed('Billy greetings, hop, spin, happy reaction, and original dance each settle after one reaction');
  for (const petId of ['billu', 'billy'] as const) {
    await choose(petId);
    const definition = PETS[petId];
    await until(() => Boolean(Menu.getApplicationMenu()?.items.find((item) => item.label === 'Companion')?.submenu?.items
      .find((item) => item.label === `Show ${definition.name}`)), `${definition.name} native menu updated`);
    const playMenu = Menu.getApplicationMenu()?.items.find((item) => item.label === 'Companion')?.submenu?.items
      .find((item) => item.label === 'Play')?.submenu;
    for (const interaction of definition.interactions) {
      const action = playMenu?.items.find((item) => item.label === interaction.label);
      assert.ok(action, `${definition.name} advertises ${interaction.label}`);
      action.click(action, pet, {} as Electron.KeyboardEvent);
      await until(async () => await active() === interaction.command, `${definition.name} ${interaction.command} starts`);
      if (petId === 'billy') {
        await until(async () => await evaluate<boolean>(`document.querySelector('.billu-sprite').style.backgroundImage.includes('custom/spritesheets/${interaction.command}_grid.png')`), `Billy ${interaction.command} artwork painted`);
        assert.equal(await evaluate('document.querySelector(".billu-sprite").getAnimations().length'), 0,
          'Drawn poses animate without an extra whole-sprite transform');
        const firstPose = await pose();
        await pause(250);
        assert.notDeepEqual(await pose(), firstPose, 'Billy advances through the individually drawn poses');
        await pause(400);
        await capture(pet, `billy-${interaction.command}.png`);
      } else if (interaction.command === 'peek') { await pause(400); await capture(pet, 'billu-peek.png'); }
      await until(async () => await active() === 'idle', `${definition.name} ${interaction.command} settles`);
    }
    pet.focus();
    pet.webContents.focus();
    await evaluate('document.querySelector(".pet-interaction-target").focus()');
    pet.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'B' });
    pet.webContents.sendInputEvent({ type: 'keyUp', keyCode: 'B' });
    await until(async () => await active() === 'boop', `${definition.name} keyboard boop`);
    await until(async () => await active() === 'idle', `${definition.name} keyboard boop settles`);
    passed(`${definition.name} exposes all four new reactions in its native menu and supports keyboard booping`);
  }
  await verifyCustomSheets(evaluate);
  passed('all four Billy atlases contain distinct drawn frames and match source crops without warping');
  send('routine');
  await until(async () => await active() === 'wave', 'Billy routine starts');
  await choose('billu');
  await until(async () => await active() === 'idle', 'switch cancels Billy routine');
  await pause(2200);
  assert.equal(await active(), 'idle');
  assert.equal(await evaluate('document.querySelector(".billu-sprite").style.backgroundImage'), billuIdle);
  await choose('billy');
  passed('switching mid-routine cancels its remaining steps and restores the correct Billu artwork');

  pet.webContents.send(TIMER_COMMAND_CHANNEL, 'startFocus');
  await until(async () => await active() === 'sleepy', 'Billy focus rests');
  await choose('billu');
  assert.equal(await active(), 'sleepy');
  assert.equal(await evaluate('document.querySelector(".timer-bubble span")?.textContent'), 'Focus');
  await choose('billy');
  pet.webContents.send(TIMER_COMMAND_CHANNEL, 'skip');
  await until(async () => await active() === 'celebrate' && await evaluate<boolean>('Boolean(document.querySelector(".timer-completion-alert"))'), 'Billy completion');
  const completion = await evaluate('document.querySelector(".timer-completion-alert").textContent');
  await choose('billu');
  assert.equal(await evaluate('document.querySelector(".timer-completion-alert")?.textContent'), completion);
  await choose('billy');
  assert.equal(await evaluate('document.querySelector(".timer-completion-alert")?.textContent'), completion);
  await evaluate('document.querySelector(".timer-completion-alert").click()');
  pet.webContents.send(TIMER_COMMAND_CHANNEL, 'stop');
  await until(async () => await active() === 'idle', 'Billy timer celebration settles');
  passed('switching cats preserves focus rest, timer progress, and the visible completion alert');

  await evaluate('window.billu.createReminder({title:"Billy switch reminder",triggerAt:new Date(Date.now()+350).toISOString(),repeat:"none"})');
  await until(async () => await evaluate<boolean>('document.querySelector(".reminder-alert strong")?.textContent === "Billy switch reminder"'), 'Billy reminder appears');
  await choose('billu');
  assert.equal(await active(), 'reminder');
  await choose('billy');
  assert.equal(await active(), 'reminder');
  assert.equal(await evaluate('document.querySelector(".reminder-alert strong")?.textContent'), 'Billy switch reminder');
  await capture(pet, 'billy-reminder.png');
  await evaluate('document.querySelector(".reminder-alert-actions button:first-child").click()');
  await until(async () => !await evaluate<boolean>('Boolean(document.querySelector(".reminder-alert"))'), 'Billy reminder done');
  await until(async () => await evaluate<boolean>('(async()=>(await window.billu.listReminders()).some(r=>r.title==="Billy switch reminder" && Boolean(r.completedAt)))()'), 'Billy reminder completion saved');
  passed('active reminders survive both cat switches and Done still completes the original reminder');

  await save({ reducedMotion: true });
  await until(async () => await evaluate<boolean>('document.querySelector("main")?.dataset.reducedMotion === "true"'), 'Billy reduced motion enabled');
  send('dance');
  await until(async () => await active() === 'dance', 'Billy reduced motion dance');
  await pause(80);
  const stillPose = await pose();
  await pause(150);
  assert.deepEqual(await pose(), stillPose);
  await until(async () => await active() === 'idle', 'Billy reduced motion completion');
  send('nuzzle');
  await until(async () => await active() === 'nuzzle', 'Billy reduced motion nuzzle');
  const stillNuzzle = await pose();
  await pause(200);
  assert.deepEqual(await pose(), stillNuzzle);
  assert.equal(await evaluate('document.querySelector(".billu-sprite").getAnimations().length'), 0);
  await until(async () => await active() === 'idle', 'Billy reduced motion nuzzle completion');
  send('jump');
  await until(async () => await active() === 'jump', 'Billy still hop starts');
  await pause(500);
  assert.equal(await evaluate('document.querySelector(".billu-sprite").getAnimations().length'), 0);
  await save({ reducedMotion: false });
  passed('Billy reduced motion holds a still pose and finite reactions continue to complete');
  await until(async () => await evaluate<boolean>('document.querySelector(".billu-sprite").getAnimations().length > 0'), 'Billy motion restored mid-hop');
  assert.equal(await active(), 'jump');
  const restoredTime = await evaluate<number>('Number(document.querySelector(".billu-sprite").getAnimations()[0].currentTime)');
  assert.ok(restoredTime >= 450 && restoredTime < 1400, `Restored hop should continue around 500 ms, got ${restoredTime}`);
  await pause(100);
  const advancedTime = await evaluate<number>('Number(document.querySelector(".billu-sprite").getAnimations()[0].currentTime)');
  assert.ok(advancedTime > restoredTime + 40, 'Restored motion advances from its preserved position');
  await until(async () => await active() === 'idle', 'resumed Billy hop settles');
  passed('turning reduced motion off mid-hop resumes the elapsed transform without replaying it');

  for (const lifecycle of ['hidden', 'suspended'] as const) {
    send('peek');
    await until(async () => await active() === 'peek' && await evaluate<boolean>('document.querySelector(".billu-sprite").style.backgroundImage.includes("custom/spritesheets/peek_grid.png")'), `Billy peek before ${lifecycle}`);
    const firstFrame = await pose();
    await pause(200);
    assert.notDeepEqual(await pose(), firstFrame, 'Custom peek advances before pausing');
    if (lifecycle === 'hidden') await evaluate('window.billu.hidePetForOneHour()');
    else powerMonitor.emit('suspend');
    await until(async () => await evaluate<boolean>('document.querySelector("main")?.dataset.paused === "true"'), `Billy ${lifecycle} paused`);
    await pause(100);
    const frozen = await pose();
    await pause(500);
    assert.deepEqual(await pose(), frozen);
    if (lifecycle === 'hidden') await evaluate('window.billu.showPet()');
    else powerMonitor.emit('resume');
    await until(async () => await evaluate<boolean>('document.querySelector("main")?.dataset.paused === "false"'), `Billy ${lifecycle} resumed`);
    await until(async () => JSON.stringify(await pose()) !== JSON.stringify(frozen), `Billy ${lifecycle} drawn frames resume`);
    await until(async () => await active() === 'idle', `Billy ${lifecycle} peek completes after resume`);
  }
  passed('hidden and suspended Billy freezes custom sprite frames and resumes them before completion');
  await choose('billu');
  await until(async () => await active() === 'idle', 'Billu restored after Billy checks');
  assert.equal(await evaluate('document.querySelector(".billu-sprite").style.backgroundImage'), billuIdle);
}


/** Verify the supplied resting artwork and mechanically prepared generated frame pixels. */
async function verifyCustomSheets(evaluate: <Value>(script: string) => Promise<Value>): Promise<void> {
  const packPath = path.join(process.env.BILLU_QA_ROOT!, 'assets/billy_sprite_pack');
  const original = originalMetadata.animations.dance;
  const originalSheet = nativeImage.createFromPath(path.join(packPath, original.spritesheet));
  const neutralFrame = originalMetadata.preparation.neutralFrameIndex;
  const neutral = originalSheet.crop({
    x: (neutralFrame % original.columns) * original.frameWidth,
    y: Math.floor(neutralFrame / original.columns) * original.frameHeight,
    width: original.frameWidth, height: original.frameHeight
  }).toBitmap();
  const thumbnail = nativeImage.createFromPath(path.join(packPath, originalMetadata.thumbnail)).toBitmap();
  assert.ok(thumbnail.equals(neutral), 'The cat picker keeps the original resting artwork');
  const atlasHashes = new Set<string>();
  for (const { command } of PETS.billy.interactions) {
    const animation = customMetadata.animations[command];
    const filename = path.join(packPath, animation.spritesheet);
    const atlasHash = createHash('sha256').update(readFileSync(filename)).digest('hex');
    assert.equal(atlasHash, animation.preparedSha256, `${command} cache revision covers the prepared atlas`);
    const sheet = nativeImage.createFromPath(filename);
    assert.equal(sheet.isEmpty(), false, `${command} atlas decodes`);
    assert.deepEqual(sheet.getSize(), {
      width: animation.columns * animation.frameWidth, height: animation.rows * animation.frameHeight
    });
    const frames = Array.from({ length: animation.frames }, (_, frame) => sheet.crop({
      x: (frame % animation.columns) * animation.frameWidth,
      y: Math.floor(frame / animation.columns) * animation.frameHeight,
      width: animation.frameWidth, height: animation.frameHeight
    }).toBitmap());
    const frameHashes = frames.map((pixels) => createHash('sha256').update(pixels).digest('hex'));
    const uniquePoseCount = new Set(frameHashes).size;
    assert.ok(uniquePoseCount >= Math.max(12, animation.frames - 2), `${command} contains distinct rendered drawings`);
    const bounds = frames.map((pixels) => visibleBounds(pixels, animation.frameWidth));
    assert.ok(bounds.every((box) => box.left >= 12 && box.top >= 12 &&
      box.right < animation.frameWidth - 12 && box.bottom < animation.frameHeight - 12), `${command} stays unclipped`);
    const source = customMetadata.sources[command];
    const sourceBytes = readFileSync(path.join(packPath, source.fileName));
    assert.equal(createHash('sha256').update(sourceBytes).digest('hex'), source.sha256, `${command} source is unchanged`);
    const sourceSheet = nativeImage.createFromBuffer(sourceBytes);
    const sourceHashes = source.sourceRects.map((rect) => createHash('sha256').update(sourceSheet.crop(rect).toBitmap()).digest('hex'));
    assert.equal(source.sourceFrameIndices.length, animation.frames);
    assert.equal(new Set(source.sourceFrameIndices).size, animation.frames, `${command} plays each selected drawing once`);
    assert.ok(new Set(sourceHashes).size >= Math.max(12, animation.frames - 2), `${command} source PNG contains distinct drawings`);
    const spec = { source, animation, sourceBase64: sourceBytes.toString('base64'), atlasBase64: readFileSync(filename).toString('base64') };
    assert.equal(await evaluate<number>(`(${comparePreparedPixels.toString()})(${JSON.stringify(spec)})`), 0,
      `${command} pixels match only the declared crop, translation, and uniform sequence scaling`);
    atlasHashes.add(atlasHash);
  }
  assert.equal(atlasHashes.size, PETS.billy.interactions.length, 'Each custom action uses different artwork');
}

/** Reconstruct directly from source rectangles, independently of the asset importer's implementation. */
async function comparePreparedPixels(spec: {
  source: { sourceRects: { x: number; y: number; width: number; height: number }[]; scale: number;
    registration: string; sourceAnchor?: { x: number; y: number }; targetAnchor?: { x: number; y: number } };
  animation: { columns: number; rows: number; frameWidth: number; frameHeight: number };
  sourceBase64: string; atlasBase64: string;
}): Promise<number> {
  const images = await Promise.all([spec.sourceBase64, spec.atlasBase64].map(async (base64) => {
    const image = new Image(); image.src = `data:image/png;base64,${base64}`; await image.decode(); return image;
  }));
  const { source, animation } = spec;
  const sourceCanvas = document.createElement('canvas');
  sourceCanvas.width = images[0].naturalWidth; sourceCanvas.height = images[0].naturalHeight;
  sourceCanvas.getContext('2d', { willReadFrequently: true })!.drawImage(images[0], 0, 0);
  const canvases = [0, 1].map(() => {
    const canvas = document.createElement('canvas');
    canvas.width = animation.columns * animation.frameWidth; canvas.height = animation.rows * animation.frameHeight;
    return canvas.getContext('2d', { willReadFrequently: true })!;
  });
  const [actual, expected] = canvases;
  actual.drawImage(images[1], 0, 0); expected.imageSmoothingQuality = 'high';
  source.sourceRects.forEach((rect, index) => {
    const anchor = source.registration === 'fixed' ? source.sourceAnchor! : { x: rect.width / 2, y: rect.height / 2 };
    const target = source.targetAnchor ?? { x: animation.frameWidth / 2, y: animation.frameHeight / 2 };
    const x = (index % animation.columns) * animation.frameWidth + target.x - anchor.x * source.scale;
    const y = Math.floor(index / animation.columns) * animation.frameHeight + target.y - anchor.y * source.scale;
    expected.save(); expected.beginPath();
    expected.rect((index % animation.columns) * animation.frameWidth, Math.floor(index / animation.columns) * animation.frameHeight,
      animation.frameWidth, animation.frameHeight); expected.clip();
    expected.drawImage(sourceCanvas, rect.x, rect.y, rect.width, rect.height, x, y, rect.width * source.scale, rect.height * source.scale);
    expected.restore();
  });
  const pixels = canvases.map((context) => context.getImageData(0, 0, context.canvas.width, context.canvas.height).data);
  let mismatches = 0;
  for (let index = 0; index < pixels[0].length; index++) if (pixels[0][index] !== pixels[1][index]) mismatches++;
  return mismatches;
}

function visibleBounds(pixels: Buffer, width: number) {
  let left = width, top = pixels.length / 4 / width, right = -1, bottom = -1;
  for (let pixel = 0; pixel < pixels.length / 4; pixel++) {
    if (pixels[pixel * 4 + 3] < 8) continue;
    const x = pixel % width, y = Math.floor(pixel / width);
    left = Math.min(left, x); top = Math.min(top, y);
    right = Math.max(right, x); bottom = Math.max(bottom, y);
  }
  assert.ok(right >= 0, 'Prepared pose contains visible artwork');
  return { left, top, right, bottom };
}
