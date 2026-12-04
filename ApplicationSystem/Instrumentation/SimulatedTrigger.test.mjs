// Nodevision/ApplicationSystem/Instrumentation/SimulatedTrigger.test.mjs
// These simulated crossings do not configure or trigger a physical oscilloscope.

import test from 'node:test';
import assert from 'node:assert/strict';
import { captureSimulatedSignal } from './SimulatedTrigger.mjs';
const snapshot = { enabled: true, revision: 3, sample: time => Math.sin(2 * Math.PI * 10 * time) };
test('rising and falling crossings retain pretrigger time and snapshot revision', () => {
  for (const mode of ['rising', 'falling']) {
    const result = captureSimulatedSignal(snapshot, { sampleRate: 1000, frames: 100, trigger: { mode, thresholdVolts: .1, pretriggerFrames: 20, timeoutFrames: 200 } });
    assert.equal(result.origin, -.02); assert.equal(result.triggerIndex, 20); assert.equal(result.revision, 3);
    if (mode === 'rising') assert.ok(result.samples[19] < .1 && result.samples[20] >= .1);
    else assert.ok(result.samples[19] >= .1 && result.samples[20] < .1);
  }
});
test('unreachable thresholds time out', () => {
  assert.throws(() => captureSimulatedSignal(snapshot, { sampleRate: 1000, frames: 100, trigger: { mode: 'rising', thresholdVolts: 2, pretriggerFrames: 20, timeoutFrames: 200 } }), /timed out/);
});
