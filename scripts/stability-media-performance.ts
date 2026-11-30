import { app, BrowserWindow } from 'electron';
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { AppSettings } from '../src/shared/settingsTypes';
import type { PetCommand } from '../src/shared/companionTypes';
import { PET_COMMAND_CHANNEL } from '../src/shared/ipcChannels';
import type { StabilityContext } from './stability-context';

type Pose = { pet: string; state: string; paused: string; reduced: string };
type AudioRecord = { source: string; createdAt: number; started: boolean; maxTime: number; paused: boolean; currentTime: number; readyState: number; muted: boolean };

/** Short native observations, with muted real media and no simulated OS clock. */
export async function verifyMediaAndPerformance(ctx: StabilityContext): Promise<void> {
  const { pet, evaluate, until, pause, passed } = ctx;
  const read = <T = unknown>(script: string) => evaluate<T>(pet, script);
  const pose = () => read<Pose>(`(()=>{const d=document.querySelector('main').dataset;
    return {pet:d.pet,state:d.animation,paused:d.paused,reduced:d.reducedMotion}})()`);
  const save = async (patch: Partial<AppSettings>) => {
    await read(`(async()=>window.billu.saveSettings({...await window.billu.loadSettings(),...${JSON.stringify(patch)}}))()`);
    await read('new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))');
  };
  const settle = () => until(async () => (await pose()).state === 'idle', 'media/performance pet settles', 12000);
  const records = () => read<AudioRecord[]>(`window.__qaAudioRecords.map(r=>({source:r.audio.src,createdAt:r.createdAt,
    started:r.started,maxTime:r.maxTime,paused:r.audio.paused,currentTime:r.audio.currentTime,readyState:r.audio.readyState,muted:r.audio.muted}))`);
  const stopTimer = async () => {
    await read('window.billu.performTimerCommand("stop")');
    await read('document.querySelector(".timer-completion-alert")?.click()');
  };
  await stopTimer();
  await read('window.billu.showPet()');
  await read('window.billu.saveCompanionState({manualNap:false})');
  await save({ hoverBehavior: 'off', idleFrequency: 'off', greetingsEnabled: false, bedtimeEnabled: false,
    soundEnabled: false, speechEnabled: false, reducedMotion: false, animationSpeed: 1, petSize: 256 });
  await settle();

  // AudioService still receives genuine HTMLAudioElements and calls native play().
  await read(`(()=>{window.__qaNativeAudio=window.Audio;window.__qaAudioRecords=[];
    const Native=window.Audio;function RecordedAudio(src){const audio=new Native(src);audio.muted=true;
      const record={audio,createdAt:Date.now(),started:false,maxTime:0};window.__qaAudioRecords.push(record);
      audio.addEventListener('playing',()=>{record.started=true});
      for(const event of ['timeupdate','ended','pause'])audio.addEventListener(event,()=>{record.maxTime=Math.max(record.maxTime,audio.currentTime)});
      return audio;}RecordedAudio.prototype=Native.prototype;Object.setPrototypeOf(RecordedAudio,Native);window.Audio=RecordedAudio;return true})()`);
  const decoded = await read<{ asset: string; duration: number; progressed: number; readyState: number; durationReadyMs: number }[]>(`(async()=>{
    const results=[];for(const asset of ['reminder.mp3','timer.mp3']){
      const audio=new window.__qaNativeAudio('billu-asset://sounds/'+asset);audio.muted=true;audio.preload='auto';
      try{await new Promise((resolve,reject)=>{const timeout=setTimeout(()=>reject(new Error('Media decode timed out: '+asset)),5000);
        audio.addEventListener('error',()=>{clearTimeout(timeout);reject(new Error('Media decode failed: '+asset))},{once:true});
        audio.addEventListener('loadedmetadata',()=>{clearTimeout(timeout);resolve()},{once:true});audio.load()});
        await audio.play();await new Promise((resolve,reject)=>{const started=performance.now();const poll=()=>{
          if(audio.currentTime>0||audio.ended)return resolve();if(performance.now()-started>2500)return reject(new Error('Media did not advance: '+asset));setTimeout(poll,25)};poll()});
        // MP3s without a Xing/Info duration header can play correctly before
        // Chromium has demuxed far enough to replace Infinity with a duration.
        const durationStarted=performance.now();
        await new Promise((resolve,reject)=>{
          const cleanup=()=>{clearTimeout(timeout);audio.removeEventListener('durationchange',check);audio.removeEventListener('ended',check);audio.removeEventListener('error',failed)};
          const check=()=>{if(Number.isFinite(audio.duration)&&audio.duration>0){cleanup();resolve()}};
          const failed=()=>{cleanup();reject(new Error('Media decode failed during playback: '+asset))};
          const timeout=setTimeout(()=>{cleanup();reject(new Error('Media duration did not resolve: '+asset))},12000);
          audio.addEventListener('durationchange',check);audio.addEventListener('ended',check);audio.addEventListener('error',failed);check();
        });
        results.push({asset,duration:audio.duration,progressed:audio.currentTime,readyState:audio.readyState,durationReadyMs:performance.now()-durationStarted});
      }finally{audio.pause();audio.removeAttribute('src');audio.load()}}
    return results})()`);
  for (const media of decoded) assert.ok(Number.isFinite(media.duration) && media.duration > 0 && media.progressed > 0, JSON.stringify(media));
  passed('Both bundled MP3s decode and advance through native muted playback');

  await save({ soundEnabled: true });
  await read('window.billu.performTimerCommand("startFocus")');
  await pause(100);
  assert.equal(await read('Boolean(document.querySelector(".speech-bubble"))'), false);
  await read('window.billu.performTimerCommand("skip")');
  await until(async () => (await records()).some((record) => record.started && (record.maxTime > 0 || record.currentTime > 0)), 'timer cue advances');
  const firstAudio = (await records())[0];
  assert.ok(firstAudio.source.endsWith('/timer.mp3') && firstAudio.muted);
  await until(async () => (await records())[0].paused && (await records())[0].currentTime === 0, 'bounded timer cue stops and resets', 4000);
  const firstCount = (await records()).length;
  await read('window.billu.performTimerCommand("skip")');
  await until(async () => await read<boolean>('document.querySelector(".timer-completion-alert")?.textContent.includes("Break complete")'), 'second completion appears');
  await pause(200);
  assert.equal((await records()).length, firstCount, 'Second cue within thirty seconds is suppressed');
  assert.ok(Date.now() - firstAudio.createdAt < 30_000, 'Cooldown is tested without advancing the OS clock');
  passed('A real timer cue starts, stops within its bound, and a second completion respects the sound cooldown');

  await stopTimer();
  await save({ soundEnabled: false, speechEnabled: true });
  await read('window.billu.performTimerCommand("startFocus")');
  await until(async () => await read<boolean>('document.querySelector(".speech-bubble")?.textContent.includes("Time to focus")'), 'enabled focus speech appears');
  assert.equal(await read('document.querySelectorAll(".speech-bubble").length'), 1);
  await save({ speechEnabled: false });
  await until(async () => await read<boolean>('!document.querySelector(".speech-bubble")'), 'disabled speech clears immediately');
  await stopTimer();
  await settle();
  passed('Speech off suppresses focus messages, enabling shows one bubble, and disabling clears it');

  for (const window of BrowserWindow.getAllWindows()) if (window !== pet) window.close();
  await read(`window.__qaIdleInputGuard=event=>event.stopImmediatePropagation();
    for(const type of ['pointerdown','pointerup','pointermove','click','dblclick','mouseenter','mouseleave'])
      window.addEventListener(type,window.__qaIdleInputGuard,true);true`);
  const metrics = () => app.getAppMetrics().map((process) => ({ pid: process.pid, type: process.type, name: process.name,
    cpuPercent: process.cpu.percentCPUUsage, idleWakeupsPerSecond: process.cpu.idleWakeupsPerSecond,
    workingSetSize: process.memory.workingSetSize, peakWorkingSetSize: process.memory.peakWorkingSetSize }));
  const memory = () => ({ at: new Date().toISOString(), mainRssBytes: process.memoryUsage().rss, processes: metrics() });
  const phases: { label: string; pose: Pose; durationMs: number; styleMutations: number; runningAnimations: number;
    samples: { atMs: number; processes: ReturnType<typeof metrics> }[] }[] = [];
  const samplePhase = async (label: string, expectFrozen: boolean) => {
    // Idle measurements must not receive the owner's physical desktop clicks.
    pet.setIgnoreMouseEvents(true);
    await pause(2000);
    const initialPose = await pose();
    assert.equal(initialPose.state, 'idle', `${label} starts in the intended idle state`);
    await read(`window.__qaStyleCount=0;window.__qaStyleChanges=[];window.__qaStyleObserver=new MutationObserver(records=>{
      window.__qaStyleCount+=records.length;window.__qaStyleChanges.push(...records.map(r=>({before:r.oldValue,
        after:r.target.getAttribute('style'),state:document.querySelector('main').dataset.animation,paused:document.querySelector('main').dataset.paused}))) });
      window.__qaStyleObserver.observe(document.querySelector('.billu-sprite'),{attributes:true,attributeFilter:['style'],attributeOldValue:true});true`);
    metrics(); // Prime Electron's interval-based CPU counters before sampling.
    const started = Date.now();
    const samples: { atMs: number; processes: ReturnType<typeof metrics> }[] = [];
    for (let sample = 0; sample < 6; sample++) { await pause(500); samples.push({ atMs: Date.now() - started, processes: metrics() }); }
    const observed = await read<{ styleMutations: number; runningAnimations: number }>(`(()=>{window.__qaStyleObserver.disconnect();
      return {styleMutations:window.__qaStyleCount,runningAnimations:document.querySelector('.billu-sprite').getAnimations().filter(a=>a.playState==='running').length}})()`);
    if (expectFrozen) { assert.equal(observed.styleMutations, 0, `${label} has no sprite writes: ${JSON.stringify(await read('window.__qaStyleChanges'))}`); assert.equal(observed.runningAnimations, 0, `${label} has no running cosmetic animations`); }
    const finalPose = await pose();
    assert.deepEqual(finalPose, initialPose, `${label} remains in its sampled state`);
    phases.push({ label, pose: finalPose, durationMs: Date.now() - started, ...observed, samples });
  };
  await save({ petId: 'billu', reducedMotion: false }); await settle();
  await samplePhase('Billu visible idle', false);
  await save({ petId: 'billy' }); await settle();
  await samplePhase('Billy visible idle', false);
  await read('window.billu.hidePetForOneHour()');
  await until(async () => (await pose()).paused === 'true', 'native hide pauses pet');
  await samplePhase('Billy hidden', true);
  await read('window.billu.showPet()');
  await until(async () => (await pose()).paused === 'false', 'native show resumes pet');
  await save({ reducedMotion: true }); await settle();
  await samplePhase('Billy reduced motion', true);
  pet.setIgnoreMouseEvents(false);
  await read(`for(const type of ['pointerdown','pointerup','pointermove','click','dblclick','mouseenter','mouseleave'])
    window.removeEventListener(type,window.__qaIdleInputGuard,true);delete window.__qaIdleInputGuard;true`);
  passed('Four bounded CPU/memory observations complete; hidden and reduced motion have zero sprite writes or running cosmetic animations');

  await save({ reducedMotion: false, animationSpeed: 1.5 });
  const commands: PetCommand[] = ['wave', 'jump', 'spin', 'happy', 'nuzzle', 'peek', 'scoot', 'boop', 'routine'];
  const soakMemory = [memory()];
  for (let round = 0; round < 2; round++) {
    const title = `Media stability switch round ${round + 1}`;
    await read(`window.billu.createReminder({title:${JSON.stringify(title)},triggerAt:new Date(Date.now()-1000).toISOString(),repeat:'none'})`);
    await until(async () => (await pose()).state === 'reminder', 'soak priority reminder active');
    const base = await read<AppSettings>('window.billu.loadSettings()');
    for (let index = 0; index < 25; index++) {
      const petId = (index + round) % 2 === 0 ? 'billu' : 'billy';
      await read(`window.billu.saveSettings(${JSON.stringify({ ...base, petId })})`);
      pet.webContents.send(PET_COMMAND_CHANNEL, commands[index % commands.length]);
    }
    const expected = round === 0 ? 'billu' : 'billy';
    await until(async () => (await pose()).pet === expected, 'rapid switches settle on latest cat');
    await pause(150);
    assert.equal((await pose()).state, 'reminder', 'Play bursts do not interrupt priority reminders');
    assert.equal(await read('document.querySelector(".reminder-alert strong")?.textContent'), title);
    await read('document.querySelector(".reminder-alert-actions button:first-child").click()');
    await settle();
    await pause(500);
    assert.equal((await pose()).state, 'idle');
    assert.equal((await pose()).pet, expected);
    assert.equal((await read<AppSettings>('window.billu.loadSettings()')).petId, expected);
    soakMemory.push(memory());
  }
  passed('Two rounds of 25 rapid cat switches and old/new play bursts preserve priority, settle correctly and stay responsive');

  // The measurement interval supplies most of the real cooldown; wait only its remainder.
  const cooldownRemaining = Math.max(0, 30_100 - (Date.now() - firstAudio.createdAt));
  if (cooldownRemaining) await pause(cooldownRemaining);
  await save({ soundEnabled: true });
  await read('window.billu.performTimerCommand("startFocus")');
  await read('window.billu.performTimerCommand("skip")');
  await until(async () => { const latest = (await records()).at(-1); return (await records()).length > firstCount && Boolean(latest?.started && (latest.currentTime > 0 || latest.maxTime > 0)); }, 'post-cooldown timer audio starts');
  await save({ soundEnabled: false });
  await until(async () => (await records()).every((record) => record.paused && record.currentTime === 0), 'sound preference stops active native media');
  assert.ok((await records()).every((record) => record.muted));
  passed('Sound off stops and resets an actively playing native cue; all QA playback remains muted');
  const playback = await records();
  await stopTimer();
  await save({ petId: 'billu', animationSpeed: 1, reducedMotion: false, hoverBehavior: 'off', idleFrequency: 'off',
    greetingsEnabled: false, soundEnabled: false, speechEnabled: false });
  await settle();
  await read('window.Audio=window.__qaNativeAudio;delete window.__qaNativeAudio;delete window.__qaAudioRecords;true');
  const output = path.join(ctx.root, '.artifacts/stability-qa');
  mkdirSync(output, { recursive: true });
  writeFileSync(path.join(output, 'performance.json'), JSON.stringify({
    testedAt: new Date().toISOString(), environment: { os: os.type(), release: os.release(), platform: process.platform,
      architecture: os.arch(), cpu: os.cpus()[0]?.model, logicalCpus: os.cpus().length, totalMemoryBytes: os.totalmem(),
      versions: process.versions, petRendererPid: pet.webContents.getOSProcessId() },
    method: { warmupMs: 2000, sampleCount: 6, sampleIntervalMs: 500, source: 'Electron app.getAppMetrics()',
      spriteObservation: 'Style mutations only; compositor motion is separately counted as running animations.',
      caveats: 'One short isolated-profile run on this computer, not a universal CPU or memory guarantee. Working-set sums can double-count shared memory; main RSS covers only the main process. Two switch rounds are a bounded observation, not proof of absence of leaks.' },
    phases, soak: { switchesPerRound: 25, rounds: 2, snapshots: soakMemory,
      warmRoundMainRssDeltaBytes: soakMemory[2].mainRssBytes - soakMemory[1].mainRssBytes }, media: { decoded, playback }
  }, null, 2));
}
