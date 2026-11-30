import assert from 'node:assert/strict';
import test from 'node:test';
import { getContentSecurityPolicy } from '../src/shared/contentSecurityPolicy';

function directives(development: boolean): Map<string, string[]> {
  return new Map(getContentSecurityPolicy(development).split('; ').map((directive) => {
    const [name, ...sources] = directive.split(' ');
    return [name, sources];
  }));
}

test('production only executes bundled scripts while sprites, sounds and inline animation styles remain allowed', () => {
  const policy = directives(false);
  assert.deepEqual(policy.get('script-src'), ["'self'"]);
  assert.deepEqual(policy.get('connect-src'), ["'self'", 'billu-asset:']);
  assert.ok(policy.get('style-src')?.includes("'unsafe-inline'"));
  for (const directive of ['img-src', 'media-src']) assert.ok(policy.get(directive)?.includes('billu-asset:'));
  for (const directive of ['object-src', 'frame-src', 'base-uri', 'form-action']) assert.deepEqual(policy.get(directive), ["'none'"]);
  assert.ok(!getContentSecurityPolicy(false).includes("'unsafe-eval'"));
});

test('only development permits the Vite inline preamble and local HMR sockets', () => {
  const policy = directives(true);
  assert.deepEqual(policy.get('script-src'), ["'self'", "'unsafe-inline'"]);
  assert.deepEqual(policy.get('connect-src'), ["'self'", 'billu-asset:', 'ws://127.0.0.1:5173', 'ws://localhost:5173']);
  assert.ok(!getContentSecurityPolicy(true).includes("'unsafe-eval'"));
});
