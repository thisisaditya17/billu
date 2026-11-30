import assert from 'node:assert/strict';
import test from 'node:test';
import type { PointerEvent as ReactPointerEvent } from 'react';
import { DragRecognizer, PetStrokeRecognizer } from '../src/renderer/pet/gestureRecognition';
import { ClickRecognizer } from '../src/renderer/pet/clickRecognition';
import { createMovementBatcher } from '../src/renderer/pet/movementBatcher';
import { createPetInteractionHandlers } from '../src/renderer/pet/interactionHandlers';
import { fakeClock } from './animationClock';

test('small repeated jitter never moves the window; threshold crossing retains the grabbed point', () => {
  const drag = new DragRecognizer();
  drag.start({ x: 100, y: 100 });
  for (let index = 0; index < 20; index++) {
    assert.equal(drag.move({ x: 100 + (index % 2 ? 2 : -2), y: 100 }), undefined);
  }
  assert.equal(drag.isDragging, false);
  assert.deepEqual(drag.move({ x: 110, y: 101 }), { deltaX: 10, deltaY: 1 });
  assert.deepEqual(drag.move({ x: 115, y: 103 }), { deltaX: 5, deltaY: 2 });
  assert.equal(drag.finish(), true);
  assert.equal(drag.move({ x: 120, y: 103 }), undefined);
});

test('movement is coalesced and the final flush respects IPC bounds without dropping distance', () => {
  const timer = fakeClock();
  const calls: Array<{ deltaX: number; deltaY: number }> = [];
  const batch = createMovementBatcher({ move: (movement) => calls.push(movement),
    schedule: (callback) => timer.clock.schedule(callback, 16), cancel: timer.clock.cancel });
  batch.add({ deltaX: 3, deltaY: 1 });
  batch.add({ deltaX: 2, deltaY: 1 });
  assert.equal(calls.length, 0);
  timer.advance(16);
  assert.deepEqual(calls, [{ deltaX: 5, deltaY: 2 }]);
  batch.add({ deltaX: 600, deltaY: -490 });
  batch.flush();
  assert.equal(timer.pending(), 0);
  assert.ok(calls.every((call) => Math.abs(call.deltaX) <= 240 && Math.abs(call.deltaY) <= 240));
  assert.equal(calls.reduce((sum, call) => sum + call.deltaX, 0), 605);
  assert.equal(calls.reduce((sum, call) => sum + call.deltaY, 0), -488);
});

test('a slower double click cancels the delayed single; drag/cancel suppress click and double click', () => {
  const timer = fakeClock();
  const actions: string[] = [];
  const click = new ClickRecognizer({ schedule: timer.clock.schedule, cancel: timer.clock.cancel,
    onSingleClick: () => actions.push('single'), onDoubleClick: () => actions.push('double') });
  click.press(); click.click(0, 1);
  timer.advance(400);
  click.press(); click.click(0, 2); click.doubleClick(0);
  timer.advance(1000);
  assert.deepEqual(actions, ['double']);
  click.press(); click.click(0, 1); click.suppress();
  click.click(0, 1); click.doubleClick(0);
  timer.advance(1000);
  assert.deepEqual(actions, ['double']);
  click.press(); click.click(0, 1);
  timer.advance(450);
  assert.deepEqual(actions, ['double', 'single']);
});

test('right click and interrupted presses cannot produce an action', () => {
  const timer = fakeClock();
  let count = 0;
  const click = new ClickRecognizer({ schedule: timer.clock.schedule, cancel: timer.clock.cancel,
    onSingleClick: () => count++, onDoubleClick: () => count++ });
  click.press(); click.click(0, 1);
  click.suppress(); click.click(2, 1); click.doubleClick(2);
  timer.advance(1000);
  assert.equal(count, 0);
});

test('a suppressed drag-click cannot become the first half of a native double-click', () => {
  const timer = fakeClock();
  let doubleClicks = 0;
  const click = new ClickRecognizer({ schedule: timer.clock.schedule, cancel: timer.clock.cancel,
    onSingleClick: () => undefined, onDoubleClick: () => doubleClicks++ });
  click.press(); click.suppress(); click.click(0, 1);
  click.press(); click.click(0, 2); click.doubleClick(0);
  assert.equal(doubleClicks, 0);
});

test('pointer cancellation flushes movement, resets dragging once, and suppresses resulting clicks', () => {
  const timer = fakeClock();
  const callbacks: string[] = [];
  const movements: number[] = [];
  let captured = false;
  const target = {
    setPointerCapture: () => { captured = true; },
    hasPointerCapture: () => captured,
    releasePointerCapture: () => { captured = false; }
  };
  const pointer = (screenX: number) => ({
    screenX, screenY: 100, pointerId: 1, isPrimary: true, button: 0, buttons: 1,
    currentTarget: target, detail: 1
  }) as unknown as ReactPointerEvent<HTMLElement>;
  const { handlers } = createPetInteractionHandlers(() => ({
    onHoverChange: () => undefined,
    onSingleClick: () => callbacks.push('single'),
    onDoubleClick: () => callbacks.push('double'),
    onDragStart: () => callbacks.push('start'),
    onDragEnd: (cancelled) => callbacks.push(`end:${cancelled}`)
  }), {
    now: timer.clock.now, timeout: timer.clock.schedule, cancelTimeout: timer.clock.cancel,
    frame: (callback) => timer.clock.schedule(callback, 16), cancelFrame: timer.clock.cancel,
    move: ({ deltaX }) => movements.push(deltaX)
  });
  handlers.onPointerDown(pointer(100));
  handlers.onPointerMove(pointer(110));
  handlers.onPointerCancel(pointer(0));
  handlers.onLostPointerCapture(pointer(0));
  handlers.onPointerUp(pointer(150));
  handlers.onClick(pointer(150));
  handlers.onDoubleClick(pointer(150));
  timer.advance(1000);
  assert.deepEqual(callbacks, ['start', 'end:true']);
  assert.deepEqual(movements, [10]);
  assert.equal(captured, false);
  assert.equal(timer.pending(), 0);
  handlers.onPointerDown(pointer(100));
  handlers.onPointerMove(pointer(110));
  handlers.onPointerUp(pointer(120));
  handlers.onLostPointerCapture(pointer(120));
  assert.deepEqual(callbacks, ['start', 'end:true', 'start', 'end:false']);
  assert.deepEqual(movements, [10, 20]);
});

test('petting requires dwell, two substantial reversals, central region, and a 10 second cooldown', () => {
  const stroke = new PetStrokeRecognizer();
  const sample = (x: number, now: number, buttons = 0, y = 90) => stroke.sample({ x, y, now, buttons, width: 200, height: 200 });
  assert.equal(sample(80, 0), false);
  assert.equal(sample(110, 100), false);
  assert.equal(sample(80, 350), false);
  assert.equal(sample(110, 450), false);
  assert.equal(sample(80, 550), false);
  assert.equal(sample(110, 650), true);
  assert.equal(sample(80, 1000), false);
  assert.equal(sample(110, 1400), false);
  assert.equal(sample(80, 1500), false);
  assert.equal(sample(110, 1600), false);
  stroke.reset();
  assert.equal(sample(80, 10_700), false);
  assert.equal(sample(80, 11_050), false);
  assert.equal(sample(110, 11_150, 1), false);
  assert.equal(sample(80, 11_250), false);
  assert.equal(sample(110, 11_650, 0, 190), false);
});

test('disabling pointer petting clears a partial stroke so re-enabling starts with fresh intent', () => {
  const timer = fakeClock();
  let enabled = true;
  let strokes = 0;
  const { handlers } = createPetInteractionHandlers(() => ({
    onHoverChange: () => undefined, onSingleClick: () => undefined, onDoubleClick: () => undefined,
    onPetStroke: enabled ? () => strokes++ : undefined
  }), {
    now: timer.clock.now, timeout: timer.clock.schedule, cancelTimeout: timer.clock.cancel,
    frame: (callback) => timer.clock.schedule(callback, 16), cancelFrame: timer.clock.cancel, move: () => undefined
  });
  const move = (x: number, elapsed: number) => {
    timer.advance(elapsed);
    handlers.onPointerMove({ clientX: x, clientY: 90, buttons: 0,
      currentTarget: { getBoundingClientRect: () => ({ left: 0, top: 0, width: 200, height: 200 }) }
    } as unknown as ReactPointerEvent<HTMLElement>);
  };
  move(80, 0); move(80, 350); move(110, 100); move(80, 100);
  enabled = false;
  move(110, 100);
  enabled = true;
  move(80, 100); move(110, 100);
  assert.equal(strokes, 0);
  move(80, 250); move(110, 100); move(80, 100); move(110, 100);
  assert.equal(strokes, 1);
});

test('an unrelated pointer cannot move or finish the captured drag, and cancellation stops later movement', () => {
  const timer = fakeClock();
  const events: string[] = [];
  const movement: number[] = [];
  const target = { setPointerCapture: () => undefined, hasPointerCapture: () => true, releasePointerCapture: () => undefined };
  const pointer = (pointerId: number, screenX: number) => ({ pointerId, screenX, screenY: 10,
    currentTarget: target, button: 0, isPrimary: true
  }) as unknown as ReactPointerEvent<HTMLElement>;
  const { handlers, cancel } = createPetInteractionHandlers(() => ({
    onHoverChange: () => undefined, onSingleClick: () => events.push('click'), onDoubleClick: () => events.push('double'),
    onDragStart: () => events.push('start'), onDragEnd: (cancelled) => events.push(`end:${cancelled}`)
  }), {
    now: timer.clock.now, timeout: timer.clock.schedule, cancelTimeout: timer.clock.cancel,
    frame: (callback) => timer.clock.schedule(callback, 16), cancelFrame: timer.clock.cancel,
    move: ({ deltaX }) => movement.push(deltaX)
  });
  handlers.onPointerDown(pointer(1, 100));
  handlers.onPointerMove(pointer(2, 300));
  handlers.onPointerUp(pointer(2, 300));
  handlers.onPointerMove(pointer(1, 109));
  cancel();
  handlers.onPointerMove(pointer(1, 200));
  handlers.onPointerUp(pointer(1, 200));
  timer.advance(1000);
  assert.deepEqual(events, ['start', 'end:true']);
  assert.deepEqual(movement, [9]);
  assert.equal(timer.pending(), 0);
});
