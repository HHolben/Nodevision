// Nodevision/ApplicationSystem/public/DeviceManagement/SampledSignalSessionTiming.test.mjs
// Integrates controlled time with real session lifecycle and frame validation.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createSampledSignalSession } from './SampledSignalSession.mjs';

function fixture({ pending = false } = {}) {
  let time = 0, tick, callbacks, resolveOpen, stops = 0, released = 0;
  const config = { sampleRate: 10, maxFrames: 100, channelIds: ['in'], unit: 'normalized', encoding: 'float32', mode: 'finite' };
  const adapter = { start(args) { callbacks = args; return pending ? new Promise(resolve => { resolveOpen = resolve; }) : Promise.resolve({ stop() { stops++; } }); } };
  const session = createSampledSignalSession({ config, adapter, authorize: () => [1], current: () => true, watch: () => () => {}, release: () => { released++; }, timingOptions: { now: () => time }, schedule: fn => { tick = fn; return 1; }, unschedule() {} });
  function emit(sequence, startFrame, length) { callbacks.onBatch({ sequence, startFrame, sampleRate: 10, channelIds: ['in'], unit: 'normalized', encoding: 'float32', channels: [new Float32Array(length)] }); }
  return { session, emit, tick: value => { time = value; tick(); }, time: value => { time = value; }, finishOpen: () => resolveOpen({ stop() { stops++; } }), get stops() { return stops; }, get released() { return released; } };
}
test('startup delay does not consume signal time and exact frames finish with cleanup', async () => {
  const f = fixture({ pending: true }), starting = f.session.start(); f.time(59000); f.finishOpen(); await starting;
  for (let i = 0; i < 5; i++) { f.time(59500 + i * 2750); f.emit(i, i * 20, 20); }
  await f.session.closed;
  assert.equal(f.session.state, 'completed'); assert.equal(f.session.takeResult().frames, 100); assert.equal(f.stops, 1); assert.equal(f.released, 1);
});
test('startup timeout retains ownership until a late adapter is stopped', async () => {
  const f = fixture({ pending: true }), starting = f.session.start(); f.tick(60001);
  assert.equal(f.session.state, 'faulted'); assert.match(f.session.reason, /startup/); assert.equal(f.released, 0);
  f.finishOpen(); await starting; await f.session.closed; assert.equal(f.stops, 1); assert.equal(f.released, 1);
});
test('stalled or late delivery and discontinuities fault without exceeding the buffer', async () => {
  for (const cause of ['stall', 'deadline', 'gap', 'overflow']) {
    const f = fixture(); await f.session.start(); f.emit(0, 0, 1);
    if (cause === 'stall') f.tick(5001);
    if (cause === 'deadline') { f.time(12001); f.emit(1, 1, 1); }
    if (cause === 'gap') f.emit(1, 2, 1);
    if (cause === 'overflow') f.emit(1, 1, 100);
    await f.session.closed; assert.equal(f.session.state, 'faulted'); assert.equal(f.session.takeResult().frames, 1); assert.equal(f.stops, 1);
  }
});
