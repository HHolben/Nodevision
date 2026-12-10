// Nodevision/ApplicationSystem/public/PanelInstances/Common/Waveform/Wav/RecordingChannelMix.test.mjs
// These tests verify explicit, bounded stereo averaging and its recording transaction.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mixStereoToMono, selectStereoChannel } from './RecordingChannelMix.mjs';
import { createRecordingController } from './RecordingController.mjs';
import { createWavRecordingDocument } from './WavRecordingDocument.mjs';
import { encodeWav } from './EncodeWav.mjs';

test('equal averaging preserves bounds and rejects malformed or out-of-range inputs', () => {
  const source = { unit: 'normalized', channels: [Float64Array.of(-1, 1, .5, -.5), Float64Array.of(1, 1, -.5, -.5)] };
  assert.deepEqual([...mixStereoToMono(source).channels[0]], [0, 1, 0, -.5]);
  assert.throws(() => mixStereoToMono({ ...source, channels: [Float64Array.of(1.1), Float64Array.of(-1)] }), /full scale/);
  assert.throws(() => mixStereoToMono({ ...source, unit: 'V' }), /normalized/);
  assert.throws(() => mixStereoToMono({ ...source, channels: [Float64Array.of(NaN), Float64Array.of(0)] }), /nonfinite/);
});

test('selecting one reviewed stereo channel is distinct from averaging and preserves identity', () => {
  const recording = { unit: 'normalized', channelIds: ['left', 'right'], channels: [Float64Array.of(.25, -.5), Float64Array.of(.75, .5)] };
  assert.deepEqual([...selectStereoChannel(recording, 0).channels[0]], [.25, -.5]);
  const right = selectStereoChannel(recording, 1);
  assert.deepEqual([...right.channels[0]], [.75, .5]); assert.deepEqual(right.channelIds, ['right']);
  assert.notDeepEqual([...right.channels[0]], [...mixStereoToMono(recording).channels[0]]);
  assert.throws(() => selectStereoChannel(recording, 2), /channel selection/);
  assert.throws(() => selectStereoChannel({ ...recording, channels: [Float64Array.of(.2), Float64Array.of(NaN)] }, 0), /nonfinite/);
});

test('reviewed stereo averaging applies one undoable mono transaction', async () => {
  const doc = createWavRecordingDocument({ id: 'mono', bytes: encodeWav({ sampleRate: 8000, channels: [new Float64Array(0)] }), diskRevision: 'new' });
  const result = { frames: 2, sampleRate: 8000, unit: 'normalized', channels: [Float64Array.of(1, -1), Float64Array.of(0, 1)] };
  const session = { state: 'completed', reason: 'Complete', cleanupStatus: 'adapter-stop-completed', closed: Promise.resolve(), start: async () => {}, takeResult: () => result, dispose() {} };
  const controller = createRecordingController(doc, { createSession: () => session });
  await assert.rejects(controller.start({ sampleRate: 8000, duration: .001, channels: 2, destination: 0, mode: 'append', startFrame: 0 }), /settings/);
  await controller.start({ sampleRate: 8000, duration: .001, channels: 2, channelMix: 'stereo-average', destination: 0, mode: 'append', startFrame: 0 }); await Promise.resolve();
  assert.equal(doc.format.frames, 0);
  const preview = new DataView(controller.preview());
  assert.equal(preview.getUint16(22, true), 1); assert.equal(preview.getInt16(44, true), 16384); assert.equal(preview.getInt16(46, true), 0);
  assert.equal(doc.format.frames, 0); controller.apply();
  const view = new DataView(doc.snapshot()); assert.equal(view.getInt16(44, true), 16384); assert.equal(view.getInt16(46, true), 0);
  assert.equal(doc.undo(), true); assert.equal(doc.format.frames, 0); assert.equal(doc.redo(), true); assert.equal(doc.format.frames, 2);
});

test('a selected stereo input maps to the requested WAV destination without altering another channel', async () => {
  const doc = createWavRecordingDocument({ id: 'stereo', bytes: encodeWav({ sampleRate: 8000, channels: [Float64Array.of(.25, .25), Float64Array.of(0, 0)] }), diskRevision: 'new' });
  const result = { frames: 2, sampleRate: 8000, unit: 'normalized', channelIds: ['left', 'right'], channels: [Float64Array.of(1, -1), Float64Array.of(.5, -.5)] };
  const session = { state: 'completed', cleanupStatus: 'adapter-stop-completed', closed: Promise.resolve(), start: async () => {}, takeResult: () => result, dispose() {} };
  const controller = createRecordingController(doc, { createSession: () => session });
  await controller.start({ sampleRate: 8000, duration: .001, channels: 2, channelMix: 'stereo-right', destination: 1, mode: 'overwrite', startFrame: 0 }); await Promise.resolve();
  controller.apply(); const view = new DataView(doc.snapshot());
  assert.deepEqual([44, 46, 48, 50].map(offset => view.getInt16(offset, true)), [8192, 16384, 8192, -16384]);
  assert.equal(doc.undo(), true); assert.equal(doc.redo(), true);
});
