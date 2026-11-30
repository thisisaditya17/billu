import type { PetId } from '../../shared/petTypes';
import {
  type AppAnimationState,
  type BaseAnimationState,
  type ClickTrickAnimationState,
  type PriorityAnimationState,
  type ReactionAnimationState,
  type SpriteAnimation,
  CLICK_TRICK_STATES,
  animationPriority,
  getAnimationDefinition,
  getFallbackAnimation,
  isOneShotAnimation
} from './animationRegistry';

type PlaybackKind = 'base' | 'hover' | 'reaction' | 'priority';

export type AnimationMachineSnapshot = {
  petId: PetId;
  activeState: AppAnimationState;
  desiredBaseState: BaseAnimationState;
  activeAnimation?: SpriteAnimation;
  revision: number;
  playbackId: number;
  maxCycles?: number;
};

export class AnimationStateMachine {
  constructor(private petId: PetId = 'billu') {}

  private activeState: AppAnimationState = 'idle';
  private desiredBaseState: BaseAnimationState = 'idle';
  private kind: PlaybackKind = 'base';
  private maxCycles?: number;
  private sequence: ReactionAnimationState[] = [];
  private revision = 0;
  private playbackId = 0;
  private missingStates = new Set<AppAnimationState>();

  getSnapshot(): AnimationMachineSnapshot {
    return {
      petId: this.petId,
      activeState: this.activeState,
      desiredBaseState: this.desiredBaseState,
      activeAnimation: this.getAvailableAnimation(this.activeState) ?? (this.kind === 'priority' && this.activeState === 'reminder'
        ? this.getAvailableAnimation(this.desiredBaseState === 'sleepy' ? 'sleepy' : 'idle') ?? this.getAvailableAnimation(this.getAvailableFallback())
        : undefined),
      revision: this.revision,
      playbackId: this.playbackId,
      maxCycles: this.maxCycles
    };
  }

  switchPet(petId: PetId): AnimationMachineSnapshot {
    if (this.petId === petId) return this.getSnapshot();
    this.petId = petId;
    this.missingStates.clear();
    this.sequence = [];
    // Keep claimed alerts mounted and active, but leave the previous cat's tricks behind.
    if (this.kind === 'priority') this.transitionTo(this.activeState, 'priority', this.maxCycles, true);
    else this.transitionTo(this.desiredBaseState, 'base', undefined, true);
    return this.getSnapshot();
  }

  setBaseState(nextBaseState: BaseAnimationState): AnimationMachineSnapshot {
    if (this.desiredBaseState !== nextBaseState) this.revision += 1;
    this.desiredBaseState = nextBaseState;
    if (this.kind === 'base') this.returnToBase();
    return this.getSnapshot();
  }

  playHoverDance(cycles = 2): AnimationMachineSnapshot {
    if (this.kind === 'base' && this.getAvailableAnimation('dance')) {
      this.transitionTo('dance', 'hover', boundedCycles(cycles));
    }
    return this.getSnapshot();
  }

  playClickTrick(nextState: ClickTrickAnimationState): AnimationMachineSnapshot {
    const available = this.getAvailableAnimation(nextState)
      ? nextState
      : CLICK_TRICK_STATES.find((state) => this.getAvailableAnimation(state));
    return available ? this.playReaction(available) : this.getSnapshot();
  }

  playReaction(nextState: ReactionAnimationState, cycles = 1): AnimationMachineSnapshot {
    if (this.canPlayReaction() && this.getAvailableAnimation(nextState)) {
      this.sequence = [];
      this.transitionTo(nextState, 'reaction', boundedCycles(cycles));
    }
    return this.getSnapshot();
  }

  playSequence(states: readonly ReactionAnimationState[]): AnimationMachineSnapshot {
    if (!this.canPlayReaction()) return this.getSnapshot();
    const available = states.filter((state) => this.getAvailableAnimation(state)).slice(0, 6);
    const first = available.shift();
    if (first) {
      this.sequence = available;
      this.transitionTo(first, 'reaction', 1);
    }
    return this.getSnapshot();
  }

  cancelReactions(): AnimationMachineSnapshot {
    this.sequence = [];
    if (this.kind === 'reaction' || this.kind === 'hover') this.returnToBase();
    return this.getSnapshot();
  }

  cancelHoverDance(): AnimationMachineSnapshot {
    if (this.kind === 'hover') this.returnToBase();
    return this.getSnapshot();
  }

  playPriorityAnimation(nextState: PriorityAnimationState): AnimationMachineSnapshot {
    // A claimed reminder remains authoritative even if its decorative sheet is unavailable.
    if (!this.getAvailableAnimation(nextState) && nextState !== 'reminder') return this.getSnapshot();
    if (this.kind === 'priority' && animationPriority[nextState] <= animationPriority[this.activeState]) {
      return this.getSnapshot();
    }
    this.sequence = [];
    this.transitionTo(nextState, 'priority');
    return this.getSnapshot();
  }

  releasePriorityAnimation(state: PriorityAnimationState): AnimationMachineSnapshot {
    if (this.kind === 'priority' && this.activeState === state) this.returnToBase();
    return this.getSnapshot();
  }

  completeActiveAnimation(playbackId = this.playbackId): AnimationMachineSnapshot {
    if (playbackId !== this.playbackId) return this.getSnapshot();
    const animation = this.getAvailableAnimation(this.activeState);
    if (!animation || (!this.maxCycles && !isOneShotAnimation(animation))) return this.getSnapshot();
    const next = this.sequence.shift();
    if (this.kind === 'reaction' && next) this.transitionTo(next, 'reaction', 1, true);
    else this.returnToBase();
    return this.getSnapshot();
  }

  markAnimationMissing(state: AppAnimationState, petId: PetId = this.petId): AnimationMachineSnapshot {
    if (petId !== this.petId) return this.getSnapshot();
    if (this.missingStates.has(state)) return this.getSnapshot();
    this.missingStates.add(state);
    this.revision += 1;
    this.sequence = this.sequence.filter((step) => step !== state);
    if (this.activeState === state) {
      this.sequence = [];
      if (this.kind !== 'priority' || this.activeState !== 'reminder') this.returnToBase();
    }
    return this.getSnapshot();
  }

  markAnimationAvailable(state: AppAnimationState, petId: PetId = this.petId): AnimationMachineSnapshot {
    if (petId !== this.petId || !this.missingStates.delete(state)) return this.getSnapshot();
    this.revision += 1;
    if (this.kind === 'base') this.returnToBase();
    return this.getSnapshot();
  }

  private canPlayReaction(): boolean {
    return this.kind === 'base' || this.kind === 'hover';
  }

  private returnToBase(): void {
    const state = this.getAvailableAnimation(this.desiredBaseState)
      ? this.desiredBaseState
      : this.getAvailableAnimation('idle') ? 'idle' : this.getAvailableFallback();
    this.transitionTo(state, 'base');
  }

  private getAvailableFallback(): AppAnimationState {
    for (const state of ['idle', 'sleepy'] as const) if (this.getAvailableAnimation(state)) return state;
    const fallback = getFallbackAnimation(this.petId)?.appState;
    return fallback && this.getAvailableAnimation(fallback) ? fallback : this.desiredBaseState;
  }

  private getAvailableAnimation(state: AppAnimationState): SpriteAnimation | undefined {
    return this.missingStates.has(state) ? undefined : getAnimationDefinition(state, this.petId);
  }

  private transitionTo(state: AppAnimationState, kind: PlaybackKind, cycles?: number, restart = false): void {
    if (!restart && state === this.activeState && kind === this.kind && cycles === this.maxCycles) return;
    this.activeState = state;
    this.kind = kind;
    this.maxCycles = cycles;
    this.playbackId += 1;
    this.revision += 1;
  }
}

function boundedCycles(cycles: number): number {
  return Number.isFinite(cycles) ? Math.max(1, Math.min(Math.floor(cycles), 6)) : 1;
}
