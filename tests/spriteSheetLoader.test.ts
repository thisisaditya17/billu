import test from 'node:test';
import assert from 'node:assert/strict';
import { preloadSpriteSheet } from '../src/renderer/animation/spriteSheetLoader';
import { getAnimationDefinition } from '../src/renderer/animation/animationRegistry';

test('preload waits for decoding and shares one request for each sheet', async () => {
  let decode!: () => void;
  let created = 0;
  class FakeImage {
    decoding = '';
    onload?: () => void;
    onerror?: () => void;
    constructor() { created += 1; }
    set src(_value: string) { queueMicrotask(() => this.onload?.()); }
    decode() { return new Promise<void>((resolve) => { decode = resolve; }); }
  }
  Object.defineProperty(globalThis, 'Image', { configurable: true, value: FakeImage });
  const animation = { ...getAnimationDefinition('idle')!, spriteUrl: 'test://decoded-idle' };
  const pending = preloadSpriteSheet(animation);
  assert.equal(preloadSpriteSheet(animation), pending);
  let settled = false;
  void pending.then(() => { settled = true; });
  await Promise.resolve();
  assert.equal(settled, false);
  decode();
  assert.equal(await pending, 'loaded');
  assert.equal(created, 1);
  assert.equal(preloadSpriteSheet(animation), pending);
});

test('a decode failure resolves through the existing missing-art fallback', async () => {
  class FakeImage {
    onload?: () => void;
    set src(_value: string) { queueMicrotask(() => this.onload?.()); }
    decode() { return Promise.reject(new Error('invalid image')); }
  }
  Object.defineProperty(globalThis, 'Image', { configurable: true, value: FakeImage });
  const animation = { ...getAnimationDefinition('idle')!, spriteUrl: 'test://invalid-idle' };
  assert.equal(await preloadSpriteSheet(animation), 'missing');
});

test('a transient image error can retry the same URL while successful requests stay cached', async () => {
  let created = 0;
  class FakeImage {
    onload?: () => void;
    onerror?: () => void;
    attempt = ++created;
    set src(_value: string) { queueMicrotask(() => this.attempt === 1 ? this.onerror?.() : this.onload?.()); }
    decode() { return Promise.resolve(); }
  }
  Object.defineProperty(globalThis, 'Image', { configurable: true, value: FakeImage });
  const animation = { ...getAnimationDefinition('idle')!, spriteUrl: 'test://retry-idle' };
  assert.equal(await preloadSpriteSheet(animation), 'missing');
  const retry = preloadSpriteSheet(animation);
  assert.equal(preloadSpriteSheet(animation), retry, 'Concurrent retries share a request');
  assert.equal(await retry, 'loaded');
  assert.equal(preloadSpriteSheet(animation), retry);
  assert.equal(created, 2);
});

test('a stalled decode times out and a late result cannot poison a newer successful request', async (context) => {
  context.mock.timers.enable({ apis: ['setTimeout'] });
  let created = 0;
  let finishOld!: () => void;
  class FakeImage {
    onload?: () => void;
    attempt = ++created;
    set src(_value: string) { queueMicrotask(() => this.onload?.()); }
    decode() { return this.attempt === 1 ? new Promise<void>((resolve) => { finishOld = resolve; }) : Promise.resolve(); }
  }
  Object.defineProperty(globalThis, 'Image', { configurable: true, value: FakeImage });
  const animation = { ...getAnimationDefinition('idle')!, spriteUrl: 'test://stalled-decode' };
  const first = preloadSpriteSheet(animation);
  await Promise.resolve();
  context.mock.timers.tick(10_000);
  assert.equal(await first, 'missing');
  const retry = preloadSpriteSheet(animation);
  assert.equal(await retry, 'loaded');
  finishOld();
  await Promise.resolve();
  assert.equal(preloadSpriteSheet(animation), retry);
  assert.equal(created, 2);
});
