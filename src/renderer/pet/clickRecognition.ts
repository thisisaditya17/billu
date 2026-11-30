import { SINGLE_CLICK_DELAY_MS } from './gestureRecognition';

type ClickRecognitionOptions = {
  schedule: (callback: () => void, delayMs: number) => number;
  cancel: (id: number) => void;
  onSingleClick: () => void;
  onDoubleClick: () => void;
};

/** Native double-clicks win while drag, cancellation and context menus cancel both. */
export class ClickRecognizer {
  private pending?: number;
  private suppressed = false;
  private firstClickEligible = false;
  private doubleClickEligible = false;
  constructor(private readonly options: ClickRecognitionOptions) {}

  get hasPending(): boolean { return this.pending !== undefined; }

  press(): void {
    this.cancel();
    this.suppressed = false;
  }

  suppress(): void {
    this.cancel();
    this.suppressed = true;
    this.firstClickEligible = false;
    this.doubleClickEligible = false;
  }

  cancel(): void {
    if (this.pending !== undefined) this.options.cancel(this.pending);
    this.pending = undefined;
  }

  click(button: number, detail: number): void {
    this.cancel();
    if (button !== 0 || this.suppressed) return;
    if (detail > 1) {
      this.doubleClickEligible = this.firstClickEligible;
      this.firstClickEligible = false;
      return;
    }
    this.firstClickEligible = true;
    this.doubleClickEligible = false;
    this.pending = this.options.schedule(() => {
      this.pending = undefined;
      this.firstClickEligible = false;
      this.options.onSingleClick();
    }, SINGLE_CLICK_DELAY_MS);
  }

  doubleClick(button: number): void {
    this.cancel();
    if (button === 0 && !this.suppressed && this.doubleClickEligible) this.options.onDoubleClick();
    this.doubleClickEligible = false;
  }
}
