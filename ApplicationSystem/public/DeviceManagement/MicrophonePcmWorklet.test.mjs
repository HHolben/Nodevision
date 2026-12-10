// Nodevision/ApplicationSystem/public/DeviceManagement/MicrophonePcmWorklet.test.mjs
// These tests distinguish pre-start processing from acquisition-relative batches and detect subsequent context gaps.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

async function fixture(channels = 1, maxFrames = 512) {
  let Processor;
  class Base { constructor() { this.port = { messages: [], postMessage(message) { this.messages.push(message); }, onmessage: null }; } }
  const sandbox = { AudioWorkletProcessor: Base, registerProcessor: (_name, cls) => { Processor = cls; }, currentFrame: 0 };
  vm.runInNewContext(await readFile(new URL('./MicrophonePcmWorklet.js', import.meta.url), 'utf8'), sandbox);
  const processor = new Processor({ processorOptions: { channels, maxFrames } });
  const process = (frame, values) => { sandbox.currentFrame = frame; return processor.process([values.map(value => Float32Array.from(value))], [[new Float32Array(values[0]?.length || 128)]]); };
  const send = type => processor.port.onmessage({ data: { type } });
  return { processor, process, send };
}

test('only explicit start establishes the first context frame and relative sample sequence', async () => {
  const f = await fixture();
  assert.equal(f.process(0, []), true); assert.equal(f.process(128, [[1, 2]]), true);
  assert.equal(f.processor.port.messages.length, 0);
  f.send('start'); assert.equal(f.process(1024, [[.25, .5]]), true); assert.equal(f.process(1026, [[.75, 1]]), true);
  const [first, second] = f.processor.port.messages;
  assert.equal(first.sequence, 0); assert.equal(first.startFrame, 0); assert.deepEqual([...first.channels[0]], [.25, .5]);
  assert.equal(second.sequence, 1); assert.equal(second.startFrame, 2); assert.deepEqual([...second.channels[0]], [.75, 1]);
  assert.equal(f.process(1030, [[0, 0]]), false); assert.match(f.processor.port.messages[2].message, /expected frame 1028, received 1030/);
});

test('stopping before start prevents capture and channel loss after start faults', async () => {
  const stopped = await fixture(); stopped.send('stop'); stopped.send('start'); assert.equal(stopped.process(0, [[1]]), false); assert.equal(stopped.processor.port.messages.length, 0);
  const active = await fixture(2); active.send('start'); assert.equal(active.process(256, [[1], [2]]), true);
  assert.equal(active.process(257, [[1]]), false); assert.match(active.processor.port.messages[1].message, /expected 2, received 1/); assert.equal(active.processor.port.messages[1].actualChannels, 1);
});

test('a mono request refuses a stereo graph before publishing samples', async () => {
  const f = await fixture(1); f.send('start'); assert.equal(f.process(128, [[.1], [.2]]), false);
  assert.equal(f.processor.port.messages.length, 1); assert.equal(f.processor.port.messages[0].type, 'error');
  assert.equal(f.processor.port.messages[0].actualChannels, 2); assert.match(f.processor.port.messages[0].message, /expected 1, received 2/);
});
