// Nodevision/ApplicationSystem/public/DeviceManagement/PortAudioStreamAdapter.test.mjs
// This module verifies final samples remain withheld until the worker confirms cleanup.
import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import { createPortAudioStreamAdapter } from './PortAudioStreamAdapter.mjs';

function fixture() {
  const child = new EventEmitter();
  child.stdout = new PassThrough(); child.stderr = new PassThrough(); child.kill = () => true;
  const send = value => child.stdout.write(`${JSON.stringify(value)}\n`);
  return { child, send };
}

for (const code of [0, 1]) test(`worker exit ${code} ${code ? 'discards' : 'releases'} the final samples`, async () => {
  const fake = fixture(), batches = [], faults = [], controller = new AbortController();
  const adapter = createPortAudioStreamAdapter({ runtimeId: 'device', selection: { index: 0, name: 'fixture', host_api: 'fixture' },
    channelIds: ['left'], spawnProcess: () => fake.child });
  const pending = adapter.start({ config: { sampleRate: 8000, maxFrames: 2 }, signal: controller.signal,
    onBatch: batch => batches.push(batch), onError: error => faults.push(error) });
  fake.send({ type: 'ready', rate: 8000, channels: 1 });
  const handle = await pending;
  fake.send({ type: 'pcm', data: Buffer.from([1, 0, 2, 0]).toString('base64') });
  fake.send({ type: 'complete', report: { frames: 2, reported_stream_sample_rate: 8000, channels: 1 } });
  assert.equal(batches.length, 0);
  fake.child.stdout.end(); fake.child.stderr.end(); fake.child.emit('close', code, null);
  if (code) {
    await assert.rejects(handle.stop(), /confirmed cleanup/);
    assert.equal(batches.length, 0); assert.equal(faults.length, 1);
  } else {
    await handle.stop();
    assert.equal(batches.length, 1); assert.deepEqual([...batches[0].channels[0]], [1 / 32768, 2 / 32768]);
    assert.equal(faults.length, 0);
  }
});

test('cancellation while worker exit is pending discards the completed batch', async () => {
  const fake = fixture(), batches = [], controller = new AbortController();
  const adapter = createPortAudioStreamAdapter({ runtimeId: 'device', selection: { index: 0, name: 'fixture', host_api: 'fixture' },
    channelIds: ['left'], spawnProcess: () => fake.child });
  const pending = adapter.start({ config: { sampleRate: 8000, maxFrames: 2 }, signal: controller.signal,
    onBatch: batch => batches.push(batch), onError: () => assert.fail('unexpected worker error') });
  fake.send({ type: 'ready', rate: 8000, channels: 1 }); const handle = await pending;
  fake.send({ type: 'pcm', data: Buffer.from([1, 0, 2, 0]).toString('base64') });
  fake.send({ type: 'complete', report: { frames: 2, reported_stream_sample_rate: 8000, channels: 1 } });
  controller.abort(); fake.child.stdout.end(); fake.child.stderr.end(); fake.child.emit('close', 0, null);
  await handle.stop(); assert.equal(batches.length, 0);
});
