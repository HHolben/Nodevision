// Nodevision/ApplicationSystem/public/PanelInstances/Common/Waveform/Viewport/Viewport.test.mjs
// This module tests waveform coordinate transforms, navigation, reduction fidelity, cache ownership, and coalesced rendering without browser or hardware dependencies.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createChannel, channelRaw } from '../Channel.mjs';
import { timeToX, xToTime, amplitudeToY, yToAmplitude, visibleRange, validateView } from './Coordinates.mjs';
import { createViewportState } from './ViewportState.mjs';
import { createScheduler } from './Scheduler.mjs';
import { createOverviewCache, prepareTrace } from './RenderData.mjs';
// Use calibrated nanosecond-scale channels to exercise coordinate precision.
const channel = (samples, timing = { interval: 2e-9, origin: -10e-9 }) => createChannel({ id: 'scope', samples, timing, calibration: { multiplier: 0.1, unit: 'V' } });
const near = (a, b, eps = 1e-12) => assert.ok(Math.abs(a - b) < eps, `${a} != ${b}`);
test('coordinate conversions and independently timed channels', () => {
  const v = { start: -10e-9, duration: 20e-9, min: -5, max: 5, width: 100, height: 200 };
  near(timeToX(v, 0), 50); near(xToTime(v, 50), 0); near(amplitudeToY(v, 0), 100); near(yToAmplitude(v, 100), 0);
  const a = channel(new Int16Array(20)), b = channel(new Int16Array(20), { interval: 1e-9, origin: -5e-9 });
  assert.deepEqual(visibleRange(v, a), { start: 0, end: 10 }); assert.deepEqual(visibleRange(v, b), { start: 0, end: 15 });
  assert.throws(() => validateView({ ...v, duration: 0 })); assert.throws(() => validateView({ ...v, max: -5 }));
});
test('time and amplitude navigation stays bounded and preserves anchor', () => {
  const c = channel(new Int16Array(100)), s = createViewportState(c, 100, 100); const before = s.get();
  const anchor = before.start + before.duration * 0.25; s.zoomTime(0.5, 0.25); near(s.get().start + s.get().duration * 0.25, anchor, 1e-20);
  s.panTime(1); near(s.get().start + s.get().duration, s.full().start + s.full().duration, 1e-20);
  s.panTime(-1); near(s.get().start, s.full().start, 1e-20); s.fitTime(); near(s.get().duration, before.duration, 1e-20);
  s.fitAmplitude(4, 4); assert.ok(s.get().min < 4 && s.get().max > 4); s.zoomAmplitude(0.5); s.panAmplitude(2); s.resetAmplitude();
  s.reset(); assert.equal(s.get().start, before.start); assert.throws(() => s.zoomTime(0));
});
test('samples, calibrated extrema, subranges and cache retain source data', () => {
  const raw = new Int16Array([100, 0, -80, 0, 0, 90, 0]); const c = channel(raw), cache = createOverviewCache();
  const first = cache.get(c); assert.equal(cache.get(c), first); assert.equal(first.maximum[0], 10); assert.equal(first.minimum[2], -8);
  const s = createViewportState(c, 100, 100); assert.equal(prepareTrace(c, s.get()).kind, 'samples');
  s.resize(1, 100); const trace = prepareTrace(c, s.get()); assert.equal(trace.kind, 'envelope'); assert.equal(trace.data.maximum[0], 10); assert.equal(trace.data.minimum[0], -8);
  s.zoomTime(0.5, 1); assert.ok(visibleRange(s.get(), c).end <= 7); assert.equal(channelRaw(c, 0), 100);
  cache.clear(); assert.notEqual(cache.get(c), first);
});
test('scheduling coalesces updates and cancels disposal', () => {
  let callback, calls = 0, cancellations = 0; const scheduler = createScheduler(() => calls++, fn => { callback = fn; return 42; }, () => cancellations++);
  scheduler.schedule(); scheduler.schedule(); assert.equal(calls, 0); callback(); assert.equal(calls, 1);
  scheduler.schedule(); scheduler.dispose(); assert.equal(cancellations, 1); callback(); assert.equal(calls, 1); scheduler.schedule(); assert.equal(calls, 1);
});

test('canvas rendering positions original high-zoom calibrated samples', async () => {
  const { renderViewport } = await import('./CanvasRenderer.mjs');
  const lines = [], noop = () => {}, ctx = { clearRect: noop, fillRect: noop, fillText: noop, save: noop, restore: noop, beginPath: noop, rect: noop, clip: noop, stroke: noop, moveTo: (x, y) => lines.push([x, y]), lineTo: (x, y) => lines.push([x, y]) };
  const c = channel(new Int16Array([0, 20, -20]), { interval: 1, origin: -1 });
  const v = { start: -1, duration: 3, min: -4, max: 4, width: 120, height: 80 };
  renderViewport({ clientWidth: 200, clientHeight: 180, getContext: () => ctx }, c, v, createOverviewCache().get(c), { start: -1, duration: 3 });
  assert.ok(lines.some(([x, y]) => x === 102 && y === 30));
  assert.ok(lines.some(([x, y]) => x === 142 && y === 70));
});

test('multitrace drawing order, independent time and cached shared sources', async () => {
  const { renderViewport } = await import('./CanvasRenderer.mjs'); const { createTraceCache } = await import('./RenderData.mjs');
  const noop = () => {}, strokes = [], ctx = { clearRect: noop, fillRect: noop, fillText: noop, save: noop, restore: noop, beginPath: noop, rect: noop, clip: noop, moveTo: noop, lineTo: noop, stroke() { strokes.push([this.strokeStyle, this.lineWidth]); } };
  const a = channel(new Int16Array([0, 100]), { interval: 1, origin: -1 }), b = channel(new Int16Array([-20, 0]), { interval: 1, origin: 1 });
  const v = { start: -1, duration: 4, min: -4, max: 12, width: 100, height: 80 }, cache = createTraceCache();
  const cached = cache.get(a, v); assert.equal(cache.get(a, v), cached); assert.deepEqual(visibleRange(v, b), { start: 0, end: 2 });
  renderViewport({ clientWidth: 200, clientHeight: 180, getContext: () => ctx }, a, v, createOverviewCache().get(a), { start: -1, duration: 4 }, [{ channel: a, color: '#ff0000' }, { channel: b, color: '#0000ff', selected: true }, { channel: a, color: '#00ff00' }], cache);
  const colors = strokes.filter(([color]) => ['#ff0000', '#0000ff', '#00ff00'].includes(color)); assert.deepEqual(colors, [['#ff0000', 1], ['#0000ff', 2], ['#00ff00', 1]]);
  assert.equal(cache.get(a, v), cached); cache.clear(); assert.notEqual(cache.get(a, v), cached);
});

test('transformed markers and inverted envelopes keep source reductions reusable', async () => {
  const { renderViewport } = await import('./CanvasRenderer.mjs'); const { createTraceCache } = await import('./RenderData.mjs');
  const lines = [], noop = () => {}, ctx = { clearRect: noop, fillRect: noop, fillText: noop, save: noop, restore: noop, beginPath: noop, rect: noop, clip: noop, stroke: noop, moveTo: (x,y) => lines.push([x,y]), lineTo: (x,y) => lines.push([x,y]) };
  const c = channel(new Int16Array([0, 20, -20]), { interval: 1, origin: -1 }), v = { start: 0, duration: 6, min: -4, max: 4, width: 120, height: 80 };
  const transform = { amplitudeScale: -1, signalOffset: 1, displayOffset: .5, timeScale: 2, timeShift: 1 };
  renderViewport({ clientWidth: 200, clientHeight: 180, getContext: () => ctx }, c, v, createOverviewCache().get(c), { start: 0, duration: 6 }, [{ channel: c, color: '#fff', transform }], createTraceCache());
  assert.ok(lines.some(([x,y]) => x === 102 && y === 55));
  const cache = createTraceCache(), range = { start: 0, end: 3 }, first = cache.getRange(c, range, 1);
  assert.equal(cache.getRange(c, range, 1), first); assert.notEqual(cache.getRange(c, { start: 1, end: 3 }, 1), first);
  assert.equal(first.data.minimum[0], -2); assert.equal(first.data.maximum[0], 2); assert.equal(channelRaw(c, 2), -20);
});

test('negative gain draws ordered envelope extrema including the last sample', async () => {
  const { renderViewport } = await import('./CanvasRenderer.mjs'); const { createTraceCache } = await import('./RenderData.mjs');
  const lines = [], noop = () => {}, ctx = { clearRect: noop, fillRect: noop, fillText: noop, save: noop, restore: noop, beginPath: noop, rect: noop, clip: noop, stroke: noop, moveTo: (x,y) => lines.push(['m',x,y]), lineTo: (x,y) => lines.push(['l',x,y]) };
  const c = channel(new Int16Array([-20, 0, 100]), { interval: 1, origin: -1 }), v = { start: -1, duration: 3, min: -10, max: 10, width: 1, height: 80 };
  const transform = { amplitudeScale: -1, signalOffset: 1, displayOffset: 0, timeScale: 1, timeShift: 0 };
  renderViewport({ clientWidth: 100, clientHeight: 180, getContext: () => ctx }, c, v, createOverviewCache().get(c), { start: -1, duration: 3 }, [{ channel: c, color: '#fff', transform }], createTraceCache());
  assert.ok(lines.some((entry,i) => entry[0] === 'm' && entry[2] === 38 && lines[i+1]?.[2] === 86));
});
