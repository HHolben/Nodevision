import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveSignalPlaybackRegion as region } from './SignalPlaybackRegion.mjs';

test('entire, selection and custom regions retain the requested time coordinates', () => {
  assert.deepEqual(region({mode:'entire',duration:3}), {start:0,end:3});
  assert.deepEqual(region({mode:'custom',duration:3,start:'0.2',end:'0.6'}), {start:.2,end:.6});
  assert.deepEqual(region({mode:'selection',duration:3,selection:{start:.5,end:1.5}}), {start:.5,end:1.5});
  for (const request of [{mode:'custom',duration:3,start:'1',end:'4'}, {mode:'custom',duration:3,start:'2',end:'1'}, {mode:'selection',duration:3,selection:null}, {mode:'unknown',duration:3}]) assert.throws(() => region(request));
});
