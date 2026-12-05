// Nodevision/ApplicationSystem/public/DeviceManagement/SampledSignalTiming.test.mjs
// Deterministic monotonic timing checks do not depend on browser or hardware clocks.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createSampledSignalTiming } from './SampledSignalTiming.mjs';

test('startup and first delivery have independent bounded time from the capture duration', () => {
  let now = 0; const t = createSampledSignalTiming({ sampleRate: 48000, maxFrames: 1440000, now: () => now });
  now = 59000; t.ready(); assert.equal(t.expired(), null);
  t.batch(); now += 30100; t.batch(); assert.equal(t.expired(), null);
  now += 1901; assert.match(t.expired(), /wall-clock/);
  now = 0; const stalled = createSampledSignalTiming({ sampleRate: 1, maxFrames: 1, now: () => now });
  now = 60001; assert.match(stalled.expired(), /startup/);
});
test('stalled delivery and an unresolved adapter startup each time out', () => {
  let now = 0; const stalled = createSampledSignalTiming({ sampleRate: 1, maxFrames: 100, now: () => now });
  stalled.ready(); stalled.batch(); now = 5001; assert.match(stalled.expired(), /stalled/);
  now = 0; const pending = createSampledSignalTiming({ sampleRate: 1, maxFrames: 1000, now: () => now });
  pending.batch(); now = 60001; assert.match(pending.expired(), /startup/);
});
