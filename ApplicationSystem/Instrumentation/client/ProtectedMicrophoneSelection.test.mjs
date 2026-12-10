// Nodevision/ApplicationSystem/Instrumentation/client/ProtectedMicrophoneSelection.test.mjs
// Verify selection ownership and cleanup ordering on duplicate endpoint/catalog invalidations.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createProtectedMicrophoneSelection, invalidateProtectedMicrophone } from './ProtectedMicrophoneSelection.mjs';

test('endpoint and catalog invalidation coalesce and cannot cancel a replacement owner', async () => {
  let source = [{ id: 'mic', instanceId: 'one', availability: 'available', channels: ['left', 'right'] }], notify, changed, calls = 0, current = true;
  const catalog = { list: () => source, subscribe(fn) { notify = fn; return () => {}; } };
  const binding = { subscribeInvalidation(fn) { changed = fn; } };
  const selection = createProtectedMicrophoneSelection({ catalog, binding, runtimeId: 'mic', channelIds: ['left', 'right'], isCurrent: () => current, invalidate: () => { calls++; } });
  source = []; notify({ type: 'changed' }); changed(); await Promise.resolve(); assert.equal(calls, 1); selection.dispose();
  source = [{ id: 'mic', instanceId: 'two', availability: 'available', channels: ['left'] }];
  const replacement = createProtectedMicrophoneSelection({ catalog, binding, runtimeId: 'mic', channelIds: ['left'], isCurrent: () => current, invalidate: () => { calls++; } });
  changed(); current = false; await Promise.resolve(); assert.equal(calls, 1); replacement.dispose();
});

test('invalidated recording remains closed until asynchronous cancellation finishes', async () => {
  const steps = []; let finish;
  const pending = invalidateProtectedMicrophone({ document: { getElementById: () => ({ open: true, close: () => steps.push('close') }) },
    controller: { cancel: () => new Promise(resolve => { steps.push('cancel'); finish = resolve; }) }, livePreview: { clear: () => steps.push('preview') },
    clearPlayback: () => steps.push('playback'), status: text => steps.push(text), revoke: () => steps.push('revoke'),
    setClosing: value => steps.push(`closing:${value}`), release: () => steps.push('release') });
  assert.deepEqual(steps, ['closing:true', 'revoke', 'close', 'playback', 'preview', 'cancel']);
  finish(); await pending; assert.equal(steps.at(-3), 'release'); assert.equal(steps.at(-1), 'closing:false');
});

test('unconfirmed cleanup remains visible and keeps acquisition closed', async () => {
  const steps = [];
  await invalidateProtectedMicrophone({ document: { getElementById: () => ({ open: false }) }, controller: { cancel: async () => {} },
    livePreview: { clear() {} }, clearPlayback() {}, status: value => steps.push(value), revoke() {},
    setClosing: value => steps.push(`closing:${value}`), release() {}, getCleanupStatus: () => 'timed-out' });
  assert.deepEqual(steps, ['closing:true', 'Microphone changed or disconnected; cleanup is unconfirmed.']);
});
