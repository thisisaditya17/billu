import type { CompanionState } from '../../shared/companionTypes';

export class CompanionService {
  private state: CompanionState = { manualNap: false };
  private listeners = new Set<() => void>();
  private initialized?: Promise<void>;
  private unsubscribeChanged?: () => void;
  private writes: Promise<void> = Promise.resolve();

  getSnapshot = (): CompanionState => this.state;
  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  initialize(): Promise<void> {
    if (!this.initialized) {
      let receivedEvent = false;
      this.unsubscribeChanged = window.billu.onCompanionStateChanged((state) => {
        receivedEvent = true;
        this.commit(state);
      });
      this.initialized = window.billu.loadCompanionState().then((state) => {
        if (!receivedEvent) this.commit(state);
      }).catch((error: unknown) => {
        this.unsubscribeChanged?.();
        this.unsubscribeChanged = undefined;
        this.initialized = undefined;
        throw error;
      });
    }
    return this.initialized;
  }

  update(patch: Partial<CompanionState>): Promise<void> {
    this.writes = this.writes.catch(() => undefined).then(async () => {
      await this.initialize();
      this.commit(await window.billu.saveCompanionState({ ...this.state, ...patch }));
    });
    return this.writes;
  }

  dispose(): void {
    this.unsubscribeChanged?.();
    this.unsubscribeChanged = undefined;
    this.initialized = undefined;
  }

  private commit(state: CompanionState): void {
    this.state = state;
    for (const listener of this.listeners) listener();
  }
}

export const companionService = new CompanionService();
