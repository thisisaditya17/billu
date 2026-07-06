import {
  type AppAnimationState,
  type BaseAnimationState,
  type ClickTrickAnimationState,
  type PriorityAnimationState,
  type SpriteAnimation,
  CLICK_TRICK_STATES,
  getAnimationDefinition,
  getFallbackAnimation,
  isBaseAnimationState,
  isOneShotAnimation
} from './animationRegistry';

export type AnimationMachineSnapshot = {
  activeState: AppAnimationState;
  desiredBaseState: BaseAnimationState;
  activeAnimation?: SpriteAnimation;
  revision: number;
};

export class AnimationStateMachine {
  private activeState: AppAnimationState = 'idle';
  private desiredBaseState: BaseAnimationState = 'idle';
  private revision = 0;
  private missingStates = new Set<AppAnimationState>();

  getSnapshot(): AnimationMachineSnapshot {
    return {
      activeState: this.activeState,
      desiredBaseState: this.desiredBaseState,
      activeAnimation: this.getAvailableAnimation(this.activeState),
      revision: this.revision
    };
  }

  setBaseState(nextBaseState: BaseAnimationState): AnimationMachineSnapshot {
    this.desiredBaseState = nextBaseState;

    if (this.canSwitchBaseImmediately()) {
      this.transitionTo(this.resolveBaseState(nextBaseState));
    }

    return this.getSnapshot();
  }

  playClickTrick(nextState: ClickTrickAnimationState): AnimationMachineSnapshot {
    return this.requestPriorityState(this.resolveClickTrickState(nextState));
  }

  playPriorityAnimation(nextState: PriorityAnimationState): AnimationMachineSnapshot {
    return this.requestPriorityState(nextState);
  }

  releasePriorityAnimation(state: PriorityAnimationState): AnimationMachineSnapshot {
    if (this.activeState === state) {
      this.transitionTo(this.resolveBaseState(this.desiredBaseState));
    }

    return this.getSnapshot();
  }

  completeActiveAnimation(): AnimationMachineSnapshot {
    const activeAnimation = this.getAvailableAnimation(this.activeState);

    if (!activeAnimation || !isOneShotAnimation(activeAnimation)) {
      return this.getSnapshot();
    }

    this.transitionTo(this.resolveBaseState(this.desiredBaseState));
    return this.getSnapshot();
  }

  markAnimationMissing(state: AppAnimationState): AnimationMachineSnapshot {
    const wasMissing = this.missingStates.has(state);
    this.missingStates.add(state);

    if (this.activeState === state) {
      this.transitionTo(this.resolveBaseState(this.desiredBaseState));
    } else if (!wasMissing) {
      this.revision += 1;
    }

    return this.getSnapshot();
  }

  private requestPriorityState(nextState: Exclude<AppAnimationState, BaseAnimationState>): AnimationMachineSnapshot {
    const nextAnimation = this.getAvailableAnimation(nextState);
    const activeAnimation = this.getAvailableAnimation(this.activeState);

    if (!nextAnimation) {
      return this.getSnapshot();
    }

    if (activeAnimation && isOneShotAnimation(activeAnimation) && nextAnimation.priority <= activeAnimation.priority) {
      return this.getSnapshot();
    }

    if (!isBaseAnimationState(this.activeState) && activeAnimation && nextAnimation.priority < activeAnimation.priority) {
      return this.getSnapshot();
    }

    this.transitionTo(nextState);
    return this.getSnapshot();
  }

  private resolveClickTrickState(preferredState: ClickTrickAnimationState): ClickTrickAnimationState {
    if (this.getAvailableAnimation(preferredState)) {
      return preferredState;
    }

    return CLICK_TRICK_STATES.find((state) => this.getAvailableAnimation(state)) ?? preferredState;
  }

  private canSwitchBaseImmediately(): boolean {
    const activeAnimation = this.getAvailableAnimation(this.activeState);

    if (!activeAnimation) {
      return true;
    }

    return isBaseAnimationState(this.activeState);
  }

  private resolveBaseState(preferredState: BaseAnimationState): AppAnimationState {
    if (this.getAvailableAnimation(preferredState)) {
      return preferredState;
    }

    if (this.getAvailableAnimation('idle')) {
      return 'idle';
    }

    return getFallbackAnimation()?.appState ?? preferredState;
  }

  private getAvailableAnimation(state: AppAnimationState): SpriteAnimation | undefined {
    if (this.missingStates.has(state)) {
      return undefined;
    }

    return getAnimationDefinition(state);
  }

  private transitionTo(nextState: AppAnimationState): void {
    if (nextState === this.activeState && this.getAvailableAnimation(nextState)) {
      return;
    }

    this.activeState = nextState;
    this.revision += 1;
  }
}
