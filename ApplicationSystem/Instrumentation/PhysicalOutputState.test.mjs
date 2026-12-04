// Nodevision/ApplicationSystem/Instrumentation/PhysicalOutputState.test.mjs
// Requested or acknowledged physical states do not imply a confirmed device state.

import test from 'node:test';
import assert from 'node:assert/strict';
import { createPhysicalOutputState } from './PhysicalOutputState.mjs';
test('requests and acknowledgments stay distinct from observed physical output', () => {
  const tracker = createPhysicalOutputState(); assert.equal(tracker.snapshot().observed, 'unknown');
  tracker.request('enabled'); assert.equal(tracker.snapshot().observed, 'unknown');
  assert.throws(() => tracker.request('disabled')); assert.throws(() => tracker.acknowledge('disabled'));
  tracker.acknowledge('enabled'); assert.equal(tracker.snapshot().observed, 'unknown'); assert.equal(tracker.snapshot().acknowledged, true);
  tracker.observe('enabled'); tracker.request('disabled'); tracker.acknowledge('disabled'); assert.equal(tracker.snapshot().observed, 'unknown');
  tracker.communicationFailure('Disconnected'); assert.equal(tracker.snapshot().observed, 'unknown');
  tracker.observe('disabled'); tracker.request('enabled'); assert.equal(tracker.snapshot().observed, 'unknown'); tracker.communicationFailure();
  tracker.observe('disabled'); tracker.dispose(); assert.equal(tracker.snapshot().observed, 'unknown'); assert.throws(() => tracker.request('enabled'));
});
