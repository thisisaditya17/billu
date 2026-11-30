export type Point = { x: number; y: number };
export type Movement = { deltaX: number; deltaY: number };
export const DRAG_THRESHOLD_PX = 4;
export const SINGLE_CLICK_DELAY_MS = 450;
export const PET_STROKE_COOLDOWN_MS = 10_000;

/** Use displacement, not accumulated jitter, before deciding that a press is a drag. */
export class DragRecognizer {
  private anchor?: Point;
  private previous?: Point;
  isDragging = false;

  get isPressed(): boolean { return this.anchor !== undefined; }

  start(point: Point): void {
    this.anchor = point;
    this.previous = point;
    this.isDragging = false;
  }

  move(point: Point): Movement | undefined {
    if (!this.anchor || !this.previous) return;
    if (!this.isDragging && Math.hypot(point.x - this.anchor.x, point.y - this.anchor.y) <= DRAG_THRESHOLD_PX) return;
    this.isDragging = true;
    const movement = { deltaX: point.x - this.previous.x, deltaY: point.y - this.previous.y };
    this.previous = point;
    return movement;
  }

  finish(): boolean {
    const dragged = this.isDragging;
    this.anchor = undefined;
    this.previous = undefined;
    this.isDragging = false;
    return dragged;
  }
}

type StrokeSample = Point & { now: number; buttons: number; width: number; height: number };

/** Two substantial direction changes in the central sprite region, after dwelling. */
export class PetStrokeRecognizer {
  private enteredAt?: number;
  private startedAt?: number;
  private originX?: number;
  private extremeX = 0;
  private direction = 0;
  private reversals = 0;
  private lastStrokeAt = -Infinity;

  reset(): void {
    this.enteredAt = undefined;
    this.startedAt = undefined;
    this.originX = undefined;
    this.direction = 0;
    this.reversals = 0;
  }

  sample(sample: StrokeSample): boolean {
    const { x, y, now, buttons, width, height } = sample;
    if (buttons || x < width * 0.22 || x > width * 0.78 || y < height * 0.15 || y > height * 0.75) {
      this.reset();
      return false;
    }
    this.enteredAt ??= now;
    if (now - this.enteredAt < 350 || now - this.lastStrokeAt < PET_STROKE_COOLDOWN_MS) return false;
    if (this.startedAt !== undefined && now - this.startedAt > 1800) {
      this.reset();
      this.enteredAt = now;
      return false;
    }
    if (this.originX === undefined) {
      this.originX = this.extremeX = x;
      this.startedAt = now;
      return false;
    }
    const distance = Math.max(12, width * 0.1);
    if (this.direction === 0) {
      if (Math.abs(x - this.originX) < distance) return false;
      this.direction = Math.sign(x - this.originX);
      this.extremeX = x;
      return false;
    }
    if ((x - this.extremeX) * this.direction >= 0) {
      this.extremeX = x;
      return false;
    }
    if (Math.abs(x - this.extremeX) < distance) return false;
    this.direction *= -1;
    this.extremeX = x;
    this.reversals += 1;
    if (this.reversals < 2) return false;
    this.lastStrokeAt = now;
    this.reset();
    return true;
  }
}
