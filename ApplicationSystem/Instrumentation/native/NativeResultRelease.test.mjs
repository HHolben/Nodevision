// Nodevision/ApplicationSystem/Instrumentation/native/NativeResultRelease.test.mjs
// Verify endpoint changes cannot race a protected result-release review.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createNativeResultRelease } from './NativeResultRelease.mjs';

test('a device change during release review prevents result disclosure', async () => {
  let checks = 0, decide, taken = 0;
  const record = { selection: {}, config: {}, review: { description: {} }, provider: { async verify() { if (++checks === 2) throw Error('Device disconnected.'); } },
    session: { state: 'completed', cleanupStatus: 'adapter-stop-completed', authorizationCurrent: true, takeResult() { taken++; return {}; } } };
  const release = createNativeResultRelease({ principal: {}, review: () => new Promise(resolve => { decide = resolve; }), authorizeNow: () => true, isCurrent: value => value === record });
  try {
    const pending = release.release(record, { documentId: 'Notebook/a.wav', revision: 0 });
    while (!decide) await new Promise(resolve => setTimeout(resolve, 0));
    decide(true); await assert.rejects(pending, /disconnected/); assert.equal(taken, 0); assert.equal(checks, 2);
  } finally { release.dispose(); }
});

test('cancellation while endpoint verification is outstanding cannot release data', async () => {
  let complete, taken = 0, started;
  const entered = new Promise(resolve => { started = resolve; });
  const record = { selection: {}, config: {}, review: { description: {} }, provider: { verify: () => new Promise(resolve => { complete = resolve; started(); }) },
    session: { state: 'completed', cleanupStatus: 'adapter-stop-completed', authorizationCurrent: true, takeResult() { taken++; return {}; } } };
  const release = createNativeResultRelease({ principal: {}, review: () => true, authorizeNow: () => true, isCurrent: value => value === record });
  try {
    const pending = release.release(record, { documentId: 'Notebook/a.wav', revision: 0 }); const rejected = assert.rejects(pending, /cancelled/);
    await entered; release.cancel(); complete(); await rejected; assert.equal(taken, 0);
  } finally { complete?.(); release.dispose(); }
});
