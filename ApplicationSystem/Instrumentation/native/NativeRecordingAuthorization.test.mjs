// Nodevision/ApplicationSystem/Instrumentation/native/NativeRecordingAuthorization.test.mjs
// This module tests synthetic native recording authorization and asynchronous document ownership.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createNativeRecordingProvider } from '../../public/DeviceManagement/NativeRecordingProvider.mjs';
import { createReviewedRecordingController } from '../../public/PanelInstances/Common/Waveform/Wav/ReviewedRecordingController.mjs';
import { createWavRecordingDocument } from '../../public/PanelInstances/Common/Waveform/Wav/WavRecordingDocument.mjs';
import { encodeWav } from '../../public/PanelInstances/Common/Waveform/Wav/EncodeWav.mjs';

test('a failed result authorization invalidates preview and Apply even if policy later allows it', { timeout: 10000 }, async () => {
  const config = { sampleRate: 8000, duration: .01, channels: 1, channelIds: ['input-1'], unit: 'normalized', maxFrames: 80 };
  let allowed = false;
  const client = { async prepare() { return { configuration: config }; }, async start() {},
    async status() { return { state: 'completed', frames: 80, cleanupStatus: 'adapter-stop-completed' }; }, async samples() { return []; },
    async openResult() { return { frames: 80, sampleRate: 8000, unit: 'normalized', channelIds: ['input-1'] }; },
    async readResult(offset, frames) { return { offset, channels: [Array(frames).fill(.25)] }; },
    async verifyResult() { return allowed; }, async stop() {}, async cancel() {}, async disposeSession() {}, close() {} };
  const doc = createWavRecordingDocument({ id: 'revoked.wav', bytes: encodeWav({ sampleRate: 8000, channels: [new Float32Array()] }), diskRevision: 'initial' });
  let finish; const done = new Promise(resolve => { finish = resolve; });
  const controller = createReviewedRecordingController(doc, { provider: createNativeRecordingProvider({ client, selection: { source: 'device', instanceId: 'one', channels: [0] }, pollMs: 2 }), onChange: update => { if (update.state === 'review' || (update.state === 'idle' && update.reason)) finish(update); } });
  try {
    await controller.prepare({ ...config, destination: 0, mode: 'append', startFrame: 0 }); await controller.approve();
    assert.equal((await done).state, 'review'); assert.ok(controller.preview());
    await assert.rejects(controller.verifyAuthorization(), /denied/);
    allowed = true;
    assert.throws(() => controller.preview(), /authorization/);
    await assert.rejects(controller.verifyAuthorization(), /authorization/);
    assert.throws(() => controller.apply(), /authorization/);
    assert.equal(doc.format.frames, 0); assert.equal(doc.isDirty, false);
  } finally { controller.dispose(); doc.dispose(); }
});

test('late samples from a cancelled preparation do not reach a subsequent recording', async () => {
  const callbacks = [], received = [];
  const provider = { prepare(options) { callbacks.push(options); return { state: 'pending', description: {}, decide() {}, dispose() {} }; } };
  const doc = createWavRecordingDocument({ id: 'late-samples.wav', bytes: encodeWav({ sampleRate: 8000, channels: [new Float32Array()] }), diskRevision: 'initial' });
  const controller = createReviewedRecordingController(doc, { provider, onSamples: batch => received.push(batch) });
  const settings = { sampleRate: 8000, duration: .01, channels: 1, channelIds: ['input-1'], unit: 'normalized' };
  try {
    controller.prepare(settings); await controller.cancel(); controller.prepare(settings);
    callbacks[0].onSamples({ unit: 'normalized', channels: [new Float32Array([.25])] });
    callbacks[1].onSamples({ unit: 'normalized', channels: [new Float32Array([.5])] });
    assert.equal(received.length, 1); assert.equal(received[0].channels[0][0], .5);
    assert.equal(doc.format.frames, 0); assert.equal(doc.isDirty, false);
  } finally { controller.dispose(); doc.dispose(); }
});

test('revocation during bounded result retrieval rejects the partial result', { timeout: 10000 }, async () => {
  const config = { sampleRate: 8000, duration: 2, channels: 1, channelIds: ['input-1'], unit: 'normalized', maxFrames: 16000 };
  let reads = 0;
  const client = { async prepare() { return { configuration: config }; }, async start() {},
    async status() { return { state: 'completed', frames: 16000, cleanupStatus: 'adapter-stop-completed' }; }, async samples() { return []; },
    async openResult() { return { frames: 16000, sampleRate: 8000, unit: 'normalized', channelIds: ['input-1'] }; },
    async readResult(offset, frames) { if (++reads === 2) throw Error('Result authorization revoked'); return { offset, channels: [Array(frames).fill(.25)] }; },
    async verifyResult() { return true; }, async stop() {}, async cancel() {}, async disposeSession() {}, close() {} };
  const doc = createWavRecordingDocument({ id: 'retrieval.wav', bytes: encodeWav({ sampleRate: 8000, channels: [new Float32Array()] }), diskRevision: 'initial' });
  let finish; const done = new Promise(resolve => { finish = resolve; });
  const controller = createReviewedRecordingController(doc, { provider: createNativeRecordingProvider({ client, selection: { source: 'device', instanceId: 'one', channels: [0] }, pollMs: 2 }), onChange: update => { if (update.state === 'idle' && update.reason) finish(update); } });
  try {
    await controller.prepare({ ...config, destination: 0, mode: 'append', startFrame: 0 }); await controller.approve();
    assert.match((await done).reason, /revoked/); assert.equal(reads, 2);
    assert.throws(() => controller.apply(), /No acquisition/);
    assert.equal(doc.format.frames, 0); assert.equal(doc.isDirty, false);
  } finally { controller.dispose(); doc.dispose(); }
});

test('a document edit while result verification is pending prevents recording Apply', { timeout: 10000 }, async () => {
  const config = { sampleRate: 8000, duration: .01, channels: 1, channelIds: ['input-1'], unit: 'normalized', maxFrames: 80 };
  let finishVerification;
  const client = { async prepare() { return { configuration: config }; }, async start() {},
    async status() { return { state: 'completed', frames: 80, cleanupStatus: 'adapter-stop-completed' }; }, async samples() { return []; },
    async openResult() { return { frames: 80, sampleRate: 8000, unit: 'normalized', channelIds: ['input-1'] }; },
    async readResult(offset, frames) { return { offset, channels: [Array(frames).fill(.25)] }; },
    verifyResult() { return new Promise(resolve => { finishVerification = resolve; }); }, async stop() {}, async cancel() {}, async disposeSession() {}, close() {} };
  const doc = createWavRecordingDocument({ id: 'changed.wav', bytes: encodeWav({ sampleRate: 8000, channels: [new Float32Array()] }), diskRevision: 'initial' });
  let finish; const done = new Promise(resolve => { finish = resolve; });
  const controller = createReviewedRecordingController(doc, { provider: createNativeRecordingProvider({ client, selection: { source: 'device', instanceId: 'one', channels: [0] }, pollMs: 2 }), onChange: update => { if (update.state === 'review' || (update.state === 'idle' && update.reason)) finish(update); } });
  try {
    await controller.prepare({ ...config, destination: 0, mode: 'append', startFrame: 0 }); await controller.approve(); assert.equal((await done).state, 'review');
    const verification = controller.verifyAuthorization();
    while (!finishVerification) await new Promise(resolve => setTimeout(resolve, 0));
    doc.commit({ sampleRate: 8000, unit: 'normalized', channels: [Float32Array.of(.5)] }, { mode: 'append', mapping: [{ source: 0, destination: 0 }] });
    const expected = doc.snapshot(); finishVerification(true); await assert.rejects(verification, /changed/);
    assert.throws(() => controller.apply(), /authorization/); assert.deepEqual(doc.snapshot(), expected); assert.equal(doc.format.frames, 1);
  } finally { controller.dispose(); doc.dispose(); }
});
