// Nodevision/ApplicationSystem/Instrumentation/native/NativeReleasedRecording.test.mjs
// This module verifies document-owned protected releases over the native framed protocol.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Duplex, PassThrough } from 'node:stream';
import { createNativeAcquisitionService } from './NativeAcquisitionService.mjs';
import { attachNativeAcquisitionChannel } from './NativeAcquisitionChannel.mjs';
import { createNativeAcquisitionClient } from './NativeAcquisitionClient.mjs';
import { createNativeRecordingProvider } from '../../public/DeviceManagement/NativeRecordingProvider.mjs';
import { createSimulatedPortAudioRecordingProvider } from '../../public/DeviceManagement/SimulatedPortAudioRecordingProvider.mjs';
import { createReviewedRecordingController } from '../../public/PanelInstances/Common/Waveform/Wav/ReviewedRecordingController.mjs';
import { createWavRecordingDocument } from '../../public/PanelInstances/Common/Waveform/Wav/WavRecordingDocument.mjs';
import { encodeWav } from '../../public/PanelInstances/Common/Waveform/Wav/EncodeWav.mjs';

async function fixture({ releaseReview = () => true, authorizeNow = () => true, authorize = () => true } = {}) {
  const input = new PassThrough(), output = new PassThrough(), clientStream = Duplex.from({ readable: output, writable: input }), serviceStream = Duplex.from({ readable: input, writable: output });
  const physicalFixture = createSimulatedPortAudioRecordingProvider(), service = createNativeAcquisitionService({ providers: [physicalFixture], authenticate: () => ({ id: 'fixture' }), authorize, review: () => true, releasePolicy: { review: releaseReview, authorizeNow } });
  await attachNativeAcquisitionChannel(serviceStream, service, {}); const client = createNativeAcquisitionClient(clientStream);
  const [choice] = await client.inventory(), selection = { source: choice.id, instanceId: choice.instanceId, channels: [0] };
  const settings = physicalFixture.configure({ sampleRate: 8000, duration: .016, destination: 0, mode: 'append', startFrame: 0 }, selection);
  const doc = createWavRecordingDocument({ id: 'Notebook/owned.wav', bytes: encodeWav({ sampleRate: 8000, channels: [new Float32Array()] }), diskRevision: 'initial' });
  let finish; const finished = new Promise(resolve => { finish = resolve; }); let samples = 0;
  const provider = createNativeRecordingProvider({ client, selection, getReleaseDestination: () => ({ documentId: doc.id, revision: doc.revision }), pollMs: 2 });
  const controller = createReviewedRecordingController(doc, { provider, onSamples: () => { samples++; }, onChange: update => { if (update.state === 'review' || (update.state === 'idle' && update.reason)) finish(update); } });
  return { controller, doc, settings, finished, get samples() { return samples; }, async close() { controller.dispose(); doc.dispose(); client.close(); serviceStream.destroy(); await service.shutdown(); physicalFixture.dispose(); } };
}

test('released samples apply to their owner after device authority is revoked', { timeout: 10000 }, async () => {
  let deviceAllowed = true, reviewed, earlySamples;
  const f = await fixture({ authorize: ({ operation }) => deviceAllowed || operation === 'released-result',
    releaseReview: ({ destination }) => { reviewed = destination; earlySamples = f.samples; return true; }, authorizeNow: () => { queueMicrotask(() => { deviceAllowed = false; }); return true; } });
  try {
    await f.controller.prepare(f.settings); await f.controller.approve(); assert.equal((await f.finished).state, 'review');
    assert.deepEqual(reviewed, { documentId: f.doc.id, revision: 0 }); assert.equal(earlySamples, 0); assert.equal(f.samples, 1); assert.ok(f.controller.preview());
    assert.equal(f.controller.verifyAuthorization(), null); f.controller.apply(); assert.equal(f.doc.format.frames, 128);
    assert.equal(f.doc.undo(), true); assert.equal(f.doc.format.frames, 0); assert.equal(f.doc.redo(), true); assert.equal(f.doc.format.frames, 128);
  } finally { await f.close(); }
});

test('document edits while protected release is awaiting review prevent Apply', { timeout: 10000 }, async () => {
  let decide; const f = await fixture({ releaseReview: () => new Promise(resolve => { decide = resolve; }) });
  try {
    await f.controller.prepare(f.settings); await f.controller.approve(); while (!decide) await new Promise(resolve => setTimeout(resolve, 0));
    f.doc.commit({ sampleRate: 8000, unit: 'normalized', channels: [Float32Array.of(.5)] }, { mode: 'append', mapping: [{ source: 0, destination: 0 }] });
    const expected = f.doc.snapshot(); decide(true); assert.equal((await f.finished).state, 'review');
    assert.throws(() => f.controller.preview(), /Document changed/); assert.throws(() => f.controller.apply(), /Document changed/);
    assert.deepEqual(f.doc.snapshot(), expected); assert.equal(f.doc.format.frames, 1);
  } finally { await f.close(); }
});

test('cancelling a pending protected release aborts review and preserves the WAV', { timeout: 10000 }, async () => {
  let signalReview, signalAborted; const reviewing = new Promise(resolve => { signalReview = resolve; }), aborted = new Promise(resolve => { signalAborted = resolve; });
  const f = await fixture({ releaseReview: ({ signal }) => new Promise(() => { signal.addEventListener('abort', signalAborted, { once: true }); signalReview(); }) });
  try {
    await f.controller.prepare(f.settings); await f.controller.approve(); await reviewing; await f.controller.cancel(); await aborted;
    assert.equal(f.controller.state, 'idle'); assert.equal(f.doc.format.frames, 0); assert.equal(f.doc.isDirty, false);
  } finally { await f.close(); }
});

test('closing the owning editor aborts its pending release and cannot affect another document', { timeout: 10000 }, async () => {
  let notify, stop; const reviewing = new Promise(resolve => { notify = resolve; }), aborted = new Promise(resolve => { stop = resolve; });
  const f = await fixture({ releaseReview: ({ signal }) => new Promise(() => { signal.addEventListener('abort', stop, { once: true }); notify(); }) });
  const other = createWavRecordingDocument({ id: 'Notebook/other.wav', bytes: encodeWav({ sampleRate: 8000, channels: [new Float32Array()] }), diskRevision: 'initial' });
  try {
    await f.controller.prepare(f.settings); await f.controller.approve(); await reviewing; f.controller.dispose(); f.doc.dispose(); await aborted;
    assert.equal(other.format.frames, 0); assert.equal(other.isDirty, false);
  } finally { other.dispose(); await f.close(); }
});
