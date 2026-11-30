import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { PetId } from '../../shared/petTypes';
import { getPetDefinition } from '../../shared/petTypes';
import type { PetCommand } from '../../shared/companionTypes';
import { type AppAnimationState, type ReactionAnimationState, getPreloadAnimations } from '../animation/animationRegistry';
import { AnimationStateMachine, type AnimationMachineSnapshot } from '../animation/animationStateMachine';
import { preloadSpriteSheets } from '../animation/spriteSheetLoader';
import { companionService } from '../services/companionService';
import { speechBubbleService } from '../services/speechBubbleService';
import { choosePlayReaction, HOVER_INTENT_MS, isBedtime, isNapping, localDateKey, nextBedtimeBoundary, nextNapBoundary, PETTING_COOLDOWN_MS, restingState } from './behaviorPolicy';
import { usePetEnvironment } from './usePetEnvironment';
import { startRetryingTask } from './retryTask';
import { useSpecialDays } from './useSpecialDays';

export function usePetBehavior() {
  const environment = usePetEnvironment();
  const [machine] = useState(() => new AnimationStateMachine(environment.settings.petId));
  const [snapshot, setSnapshot] = useState(() => machine.getSnapshot());
  const [assetsReady, setAssetsReady] = useState(false);
  const [clockRevision, setClockRevision] = useState(0);
  const [commandRevision, setCommandRevision] = useState(0);
  const pendingCommand = useRef<PetCommand | undefined>(undefined);
  const hovering = useRef(false);
  const hoverIntentMet = useRef(false);
  const dragging = useRef(false);
  const idleSleep = useRef(false);
  const hoverTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const greetingChecked = useRef(false);
  const lastPetAt = useRef(-Infinity);
  const petCount = useRef(0);
  const lastSettleAt = useRef(-Infinity);
  const lastTrick = useRef<string | undefined>(undefined);
  const lastInteractionAt = useRef(Date.now());
  const latest = useRef(environment);
  latest.current = environment;
  const napping = isNapping(environment.settings, environment.companion, new Date());
  const isPaused = !environment.lifecycle.visible || environment.lifecycle.suspended;

  const commit = useCallback((next: AnimationMachineSnapshot) => {
    setSnapshot((current) => current.revision === next.revision ? current : next);
  }, []);
  useLayoutEffect(() => {
    clearTimeout(hoverTimer.current);
    hovering.current = false;
    hoverIntentMet.current = false;
    idleSleep.current = false;
    lastTrick.current = undefined;
    lastPetAt.current = -Infinity;
    petCount.current = 0;
    lastSettleAt.current = -Infinity;
    setAssetsReady(false);
    commit(machine.switchPet(environment.settings.petId));
  }, [environment.settings.petId, commit, machine]);
  const updateBase = useCallback(() => {
    const { settings, focusing, lifecycle } = latest.current;
    const nap = isNapping(settings, companionService.getSnapshot(), new Date());
    const continuousHover = hovering.current && hoverIntentMet.current && !dragging.current && lifecycle.visible && !lifecycle.suspended;
    const state = restingState(focusing, nap, settings, continuousHover);
    commit(machine.setBaseState(state === 'idle' && idleSleep.current ? 'sleepy' : state));
  }, [commit, machine]);
  const cancelHover = useCallback(() => {
    clearTimeout(hoverTimer.current);
    hoverTimer.current = undefined;
    hoverIntentMet.current = false;
    commit(machine.cancelHoverDance());
    updateBase();
  }, [commit, machine, updateBase]);

  const react = useCallback((state: ReactionAnimationState) => {
    const { lifecycle } = latest.current;
    if (!lifecycle.visible || lifecycle.suspended || dragging.current) return;
    lastInteractionAt.current = Date.now();
    idleSleep.current = false;
    updateBase();
    commit(machine.playReaction(state));
  }, [commit, machine, updateBase]);
  const pet = useCallback(() => {
    if (Date.now() - lastPetAt.current < PETTING_COOLDOWN_MS) return;
    const before = machine.getSnapshot().playbackId;
    react(petCount.current % 2 === 0 ? 'happy' : 'nuzzle');
    if (machine.getSnapshot().playbackId !== before) { lastPetAt.current = Date.now(); petCount.current += 1; }
  }, [machine, react]);
  const surprise = useCallback(() => {
    const { petId, favoriteTrick } = latest.current.settings;
    const available: [ReactionAnimationState, ...ReactionAnimationState[]] = ['wave', 'jump', 'spin', ...getPetDefinition(petId).interactions.map((item) => item.command)];
    const state = choosePlayReaction(lastTrick.current, favoriteTrick, available);
    const before = machine.getSnapshot().playbackId;
    react(state);
    if (machine.getSnapshot().playbackId !== before) lastTrick.current = state;
  }, [machine, react]);
  const playCelebrate = useCallback(() => {
    if (latest.current.lifecycle.visible && !latest.current.lifecycle.suspended) commit(machine.playPriorityAnimation('celebrate'));
  }, [commit, machine]);
  const { celebrateToday } = useSpecialDays({
    settings: environment.settings,
    companion: environment.companion,
    available: environment.ready && assetsReady && !isPaused && !napping && !environment.focusing &&
      snapshot.activeState !== 'reminder' && snapshot.activeState !== 'celebrate',
    celebrate: useCallback(() => {
      const before = machine.getSnapshot().playbackId;
      playCelebrate();
      if (machine.getSnapshot().playbackId !== before) return;
      // A cat without a celebrate clip shows Happy instead; a special day outranks an ordinary trick.
      commit(machine.cancelReactions());
      react('happy');
    }, [commit, machine, playCelebrate, react]),
    headsUp: useCallback(() => react('wave'), [react])
  });
  const handleCommand = useCallback((command: PetCommand) => {
    if (command === 'pet') pet();
    else if (command === 'specialDay') celebrateToday();
    else if (command === 'surprise') surprise();
    else if (command === 'routine') {
      if (!latest.current.lifecycle.visible || latest.current.lifecycle.suspended || dragging.current) return;
      lastInteractionAt.current = Date.now();
      commit(machine.playSequence(['wave', 'happy']));
    } else if (command === 'nap') {
      cancelHover();
      void companionService.update({ manualNap: true, awakeUntil: undefined }).then(() => {
        updateBase();
        react('wave');
      }).catch(() => undefined);
    } else if (command === 'wake') {
      const { settings } = latest.current;
      const now = new Date();
      void companionService.update({
        manualNap: false,
        awakeUntil: isBedtime(settings, now) ? nextBedtimeBoundary(settings, now) : undefined
      }).then(updateBase).catch(() => undefined);
    } else react(command);
  }, [cancelHover, celebrateToday, commit, machine, pet, react, surprise, updateBase]);

  const setHovering = useCallback((next: boolean) => {
    hovering.current = next;
    cancelHover();
    if (!next) return;
    hoverTimer.current = setTimeout(() => {
      hoverTimer.current = undefined;
      const { settings, focusing, companion, lifecycle } = latest.current;
      if (!hovering.current || dragging.current || focusing || isNapping(settings, companion, new Date()) ||
          !lifecycle.visible || lifecycle.suspended || settings.hoverBehavior === 'off') return;
      idleSleep.current = false;
      hoverIntentMet.current = true;
      updateBase();
      if (settings.hoverBehavior !== 'continuous') commit(machine.playHoverDance(2));
    }, HOVER_INTENT_MS);
  }, [cancelHover, commit, machine, updateBase]);

  useEffect(() => {
    const petId = environment.settings.petId;
    const stopRetrying = startRetryingTask(() => preloadSpriteSheets(getPreloadAnimations(petId)), (results) => {
      for (const result of results) {
        if (result.status === 'missing') commit(machine.markAnimationMissing(result.animation.appState, petId));
        else commit(machine.markAnimationAvailable(result.animation.appState, petId));
      }
      setAssetsReady(true);
      return results.every((result) => result.status === 'loaded');
    });
    return () => { stopRetrying(); clearTimeout(hoverTimer.current); };
  }, [environment.settings.petId, commit, machine]);

  useEffect(() => window.billu.onPetCommand((command) => {
    pendingCommand.current = command;
    greetingChecked.current = true;
    setCommandRevision((value) => value + 1);
  }), []);

  useEffect(() => {
    if (!environment.ready || !assetsReady || isPaused || !pendingCommand.current) return;
    const command = pendingCommand.current;
    pendingCommand.current = undefined;
    handleCommand(command);
  }, [commandRevision, environment.ready, assetsReady, isPaused, handleCommand]);

  useEffect(() => {
    idleSleep.current = false;
    cancelHover();
    updateBase();
    if (hovering.current && environment.settings.hoverBehavior === 'continuous' && !isPaused) setHovering(true);
    const boundary = nextNapBoundary(environment.settings, environment.companion, new Date());
    if (boundary === undefined || isPaused) return;
    const timer = setTimeout(() => setClockRevision((value) => value + 1), Math.max(1, boundary - Date.now()));
    return () => clearTimeout(timer);
  }, [environment.focusing, environment.settings, environment.companion, isPaused, clockRevision, cancelHover, setHovering, updateBase]);

  useEffect(() => {
    if (!environment.ready || !assetsReady || isPaused || greetingChecked.current) return;
    greetingChecked.current = true;
    const { settings, companion, focusing } = latest.current;
    const today = localDateKey(new Date());
    if (!settings.greetingsEnabled || companion.lastGreetingDate === today || focusing || napping ||
        machine.getSnapshot().activeState === 'reminder' || machine.getSnapshot().activeState === 'celebrate') return;
    const before = machine.getSnapshot().playbackId;
    react('wave');
    if (machine.getSnapshot().playbackId === before) return;
    void companionService.update({ lastGreetingDate: today }).catch(() => undefined);
    if (settings.speechEnabled) speechBubbleService.enqueue(settings.greetingName ? `Hello, ${settings.greetingName}!` : 'Lovely to see you.');
  }, [environment.ready, assetsReady, isPaused, napping, machine, react]);

  useEffect(() => {
    const frequency = environment.settings.idleFrequency;
    if (frequency === 'off' || environment.focusing || napping || isPaused) return;
    const delays = { low: 120_000, normal: 90_000, high: 60_000 };
    let timer: ReturnType<typeof setTimeout>;
    const schedule = () => {
      timer = setTimeout(() => {
        if (!hovering.current && !dragging.current && Date.now() - lastInteractionAt.current >= delays[frequency] * 0.8) {
          idleSleep.current = true;
          updateBase();
          timer = setTimeout(() => { idleSleep.current = false; updateBase(); schedule(); }, 15_000);
        } else schedule();
      }, delays[frequency] * (0.85 + Math.random() * 0.3));
    };
    schedule();
    return () => { clearTimeout(timer); idleSleep.current = false; };
  }, [environment.settings.idleFrequency, environment.focusing, napping, isPaused, updateBase]);

  const playReminder = useCallback(() => commit(machine.playPriorityAnimation('reminder')), [commit, machine]);
  const releaseReminder = useCallback(() => { updateBase(); commit(machine.releasePriorityAnimation('reminder')); }, [commit, machine, updateBase]);
  const handleAnimationComplete = useCallback((_state: AppAnimationState, playbackId?: number) => {
    commit(machine.completeActiveAnimation(playbackId));
  }, [commit, machine]);
  const handleAnimationMissing = useCallback((state: AppAnimationState, petId?: PetId) => commit(machine.markAnimationMissing(state, petId)), [commit, machine]);

  return {
    snapshot, settingsSnapshot: environment.settings, reducedMotion: environment.reducedMotion, isPaused, napping,
    playReminder, releaseReminder, playCelebrate, handleAnimationComplete, handleAnimationMissing,
    setHovering, playRandomClickTrick: surprise, pet, handleCommand,
    onPetStroke: environment.settings.pettingEnabled ? pet : undefined,
    onDragStart: () => { dragging.current = true; cancelHover(); commit(machine.cancelReactions()); },
    onDragEnd: (cancelled = false) => {
      dragging.current = false;
      if (cancelled) return;
      if (hovering.current && latest.current.settings.hoverBehavior === 'continuous') setHovering(true);
      if (latest.current.settings.settleAfterDrag && Date.now() - lastSettleAt.current >= PETTING_COOLDOWN_MS) {
        const before = machine.getSnapshot().playbackId;
        react('jump');
        if (machine.getSnapshot().playbackId !== before) lastSettleAt.current = Date.now();
      }
    }
  };
}
