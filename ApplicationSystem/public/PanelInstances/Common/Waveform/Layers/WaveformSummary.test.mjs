// Nodevision/ApplicationSystem/public/PanelInstances/Common/Waveform/Layers/WaveformSummary.test.mjs
// This module checks exact complete-summary reuse and source identity for transformed waveform extrema.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createChannel } from '../Channel.mjs';
import { reduceWaveform } from '../Reduction.mjs';
import { createOverviewCache, createTraceCache } from '../Viewport/RenderData.mjs';
import { rememberSourceExtrema, createTransformedSignal } from './WaveformTransform.mjs';

const make = (values, multiplier = 1) => createChannel({ id:'source', samples:new Float64Array(values), timing:{interval:0.01,origin:-2}, calibration:{multiplier,offset:3,unit:'V'} });

test('complete summaries yield direct calibrated extrema including final transients', () => {
  for (const values of [[-7, 0, 11, 2, -99], [2], [4,4,4], [0, 0, 0, 1e100]]) for (const multiplier of [2, -2]) {
    const c = make(values, multiplier), direct = reduceWaveform(c, { buckets:1 }), summary = reduceWaveform(c, { buckets:3 });
    assert.deepEqual(rememberSourceExtrema(c, summary), {min:direct.minimum[0],max:direct.maximum[0]});
    for (const gain of [-2,0,3]) {
      const signal = createTransformedSignal(c, null, { amplitudeScale:gain,signalOffset:1,displayOffset:2,timeScale:1,timeShift:0 });
      const a = gain * direct.minimum[0] + 1, b = gain * direct.maximum[0] + 1;
      assert.deepEqual(signal.extrema(), {min:Math.min(a,b),max:Math.max(a,b)});
    }
  }
});

test('partial or foreign summaries cannot supply source extrema', () => {
  const a=make([1,2,3,4,100]), b=make([1,2,3,4,100]);
  assert.throws(() => rememberSourceExtrema(a,reduceWaveform(a,{range:{start:0,end:4},buckets:2})),RangeError);
  assert.throws(() => rememberSourceExtrema(a,reduceWaveform(b,{buckets:2})),RangeError);
  const broken=reduceWaveform(a,{buckets:2}); broken.ends[0]=0;
  assert.throws(() => rememberSourceExtrema(a,broken),RangeError);
});

test('cache respects source, range and resolution and releases references on clear', () => {
  const a=make(Array.from({length:100},(_,i)=>i===99?1000:i)), b=make(Array.from({length:100},(_,i)=>i));
  const overview=createOverviewCache(), first=overview.get(a); assert.equal(overview.get(a),first); assert.notEqual(overview.get(b),first);
  const traces=createTraceCache(2), range={start:1,end:99}, initial=traces.getRange(a,range,10);
  assert.equal(traces.getRange(a,range,10),initial); assert.notEqual(traces.getRange(a,range,11),initial);
  assert.notEqual(traces.getRange(b,range,10),initial); assert.notEqual(traces.getRange(a,range,10),initial);
  overview.clear(); traces.clear(); assert.notEqual(overview.get(a),first);
});
