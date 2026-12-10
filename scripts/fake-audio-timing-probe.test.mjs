// Nodevision/scripts/fake-audio-timing-probe.test.mjs
// Verify bounded batch and concurrent-zero summaries without retaining samples.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

test('timing probe preserves delivery and measures frame order and simultaneous zeros', async () => {
  class Port { set onmessage(fn) { this.callback = fn; } get onmessage() { return this.callback; } }
  let now = 100, delivered = 0;
  const window = { __nvCaptureRate: 1000 }, performance = { now: () => now };
  vm.runInNewContext(await readFile(new URL('./fake-audio-timing-probe.mjs', import.meta.url), 'utf8'), { window, performance, MessagePort: Port });
  const port = new Port(); port.onmessage = () => { delivered++; };
  port.onmessage({ currentTarget: port, data: { type: 'batch', sequence: 0, startFrame: 0, channels: [[1, 0, 0], [1, 0, 0]] } });
  now = 110;
  port.onmessage({ currentTarget: port, data: { type: 'batch', sequence: 1, startFrame: 3, channels: [[0, 2], [0, 0]] } });
  assert.equal(delivered, 2); const state = window.__nvTimingProbe;
  assert.equal(state.frames, 5); assert.equal(state.sequenceErrors, 0); assert.equal(state.frameErrors, 0);
  assert.equal(state.simultaneousZeroFrames, 3); assert.equal(state.longestSimultaneousZeroRun, 3);
  assert.equal(state.rightOnlyZeroFrames, 1); assert.equal(state.maxArrivalGapMs, 10); assert.equal(state.maxGapBeyondAudioMs, 7);
  port.onmessage({ currentTarget: port, data: { type: 'batch', sequence: 4, startFrame: 8, channels: [[1], [1]] } });
  assert.equal(state.sequenceErrors, 1); assert.equal(state.frameErrors, 1);
});
