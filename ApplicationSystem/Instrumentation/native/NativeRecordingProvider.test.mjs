// Nodevision/ApplicationSystem/Instrumentation/native/NativeRecordingProvider.test.mjs
// This module verifies native-to-WAV acquisition with synthetic devices over a disposable socket.
import test from 'node:test';
import assert from 'node:assert/strict';
import net from 'node:net';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createNativeAcquisitionService } from './NativeAcquisitionService.mjs';
import { attachNativeAcquisitionChannel } from './NativeAcquisitionChannel.mjs';
import { createNativeAcquisitionClient } from './NativeAcquisitionClient.mjs';
import { createNativeRecordingProvider } from '../../public/DeviceManagement/NativeRecordingProvider.mjs';
import { createSimulatedPortAudioRecordingProvider } from '../../public/DeviceManagement/SimulatedPortAudioRecordingProvider.mjs';
import { createSimulatedTekRecordingProvider } from '../../public/DeviceManagement/SimulatedTekRecordingProvider.mjs';
import { createReviewedRecordingController } from '../../public/PanelInstances/Common/Waveform/Wav/ReviewedRecordingController.mjs';
import { createWavRecordingDocument } from '../../public/PanelInstances/Common/Waveform/Wav/WavRecordingDocument.mjs';
import { encodeWav } from '../../public/PanelInstances/Common/Waveform/Wav/EncodeWav.mjs';
import { parseWavFormat } from '../../public/PanelInstances/Common/Waveform/Wav/WavFormat.mjs';

for (const kind of ['microphone', 'scope']) test(`native service transfers a reviewed synthetic ${kind} into its owning WAV`, async () => {
  const directory = await mkdtemp(join(tmpdir(), 'nv-native-wav-')), path = join(directory, 'service.sock');
  const provider = kind === 'microphone' ? createSimulatedPortAudioRecordingProvider() : createSimulatedTekRecordingProvider();
  const service = createNativeAcquisitionService({ providers: [provider], authenticate: () => ({}), authorize: () => true, review: () => true });
  const server = net.createServer(socket => { attachNativeAcquisitionChannel(socket, service, {}).catch(() => socket.destroy()); });
  let client, doc, controller;
  try {
    await new Promise((resolve, reject) => server.once('error', reject).listen(path, resolve));
    const socket = net.createConnection(path); await new Promise((resolve, reject) => { socket.once('connect', resolve); socket.once('error', reject); });
    client = createNativeAcquisitionClient(socket); const [choice] = await client.inventory(), selected = { source: choice.id, instanceId: choice.instanceId, channels: kind === 'microphone' ? [0, 1] : [0] };
    const rate = kind === 'microphone' ? 48000 : 250000000, duration = kind === 'microphone' ? 5 : .0004, count = kind === 'microphone' ? 2 : 1;
    const settings = provider.configure({ sampleRate: rate, duration, channels: count, destination: 0, startFrame: 0, mode: 'append', unitsPerFullScale: 2, rateMode: 'preserve', adoptSampleRate: true }, selected);
    doc = createWavRecordingDocument({ id: `${kind}.wav`, bytes: encodeWav({ sampleRate: 8000, channels: Array.from({ length: count }, () => new Float32Array()) }), diskRevision: 'initial' });
    let resolve, metadata, received = 0; const complete = new Promise(done => { resolve = done; });
    controller = createReviewedRecordingController(doc, { provider: createNativeRecordingProvider({ client, selection: selected, pollMs: 2 }), onMetadata: value => { metadata = value; }, onSamples: batch => { received += batch.channels[0].length; }, onChange: update => { if (update.state === 'review' || (update.state === 'idle' && update.reason)) resolve(update); } });
    const review = await controller.prepare(settings); assert.equal(review.maxFrames, Math.round(rate * duration)); await controller.approve();
    const outcome = await complete; assert.equal(outcome.state, 'review', outcome.reason); assert.equal(received, Math.round(rate * duration));
    assert.throws(() => controller.apply(), /authorization/); await controller.verifyAuthorization(); controller.apply();
    let format = parseWavFormat(doc.snapshot()); assert.equal(format.rate, rate); assert.equal(format.frames, Math.round(rate * duration)); assert.equal(format.channels, count);
    assert.ok(metadata); assert.equal(doc.undo(), true); assert.equal(doc.format.sampleRate, 8000); assert.equal(doc.redo(), true); assert.equal(doc.format.sampleRate, rate);
    let saved; await doc.save(async ({ bytes }) => { saved = bytes; return { diskRevision: 'saved' }; }); format = parseWavFormat(saved); assert.equal(format.frames, Math.round(rate * duration));
  } finally { controller?.dispose(); doc?.dispose(); client?.close(); await service.shutdown(); await new Promise(resolve => server.close(resolve)); provider.dispose(); await rm(directory, { recursive: true, force: true }); }
});

test('late asynchronous preparation is disposed after editor cancellation', async () => {
  const doc = createWavRecordingDocument({ id: 'late.wav', bytes: encodeWav({ sampleRate: 8000, channels: [new Float32Array()] }), diskRevision: 'initial' });
  let finish, disposed = 0; const provider = { prepare: () => new Promise(resolve => { finish = resolve; }) };
  const controller = createReviewedRecordingController(doc, { provider });
  try {
    const pending = controller.prepare({ sampleRate: 8000, duration: .01, channels: 1, channelIds: ['input-1'], unit: 'normalized' });
    assert.equal(controller.state, 'preparing'); await controller.cancel();
    finish({ state: 'pending', description: {}, decide() {}, dispose() { disposed++; } });
    await assert.rejects(pending, /cancelled/); assert.equal(disposed, 1); assert.equal(doc.format.frames, 0); assert.equal(controller.state, 'idle');
  } finally { controller.dispose(); doc.dispose(); }
});

test('native policy revocation rejects Apply and preserves the WAV', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'nv-native-revoke-')), path = join(directory, 'service.sock');
  const provider = createSimulatedPortAudioRecordingProvider(); let allowApply = true;
  const service = createNativeAcquisitionService({ providers: [provider], authenticate: () => ({}), authorize: ({ operation }) => operation !== 'apply' || allowApply, review: () => true });
  const server = net.createServer(socket => { attachNativeAcquisitionChannel(socket, service, {}).catch(() => socket.destroy()); }); let client, doc, controller;
  try {
    await new Promise((resolve, reject) => server.once('error', reject).listen(path, resolve));
    const socket = net.createConnection(path); await new Promise((resolve, reject) => { socket.once('connect', resolve); socket.once('error', reject); }); client = createNativeAcquisitionClient(socket);
    const [choice] = await client.inventory(), selected = { source: choice.id, instanceId: choice.instanceId, channels: [0] };
    const settings = provider.configure({ sampleRate: 8000, duration: .016, channels: 1, destination: 0, mode: 'append', startFrame: 0 }, selected);
    doc = createWavRecordingDocument({ id: 'revoked.wav', bytes: encodeWav({ sampleRate: 8000, channels: [new Float32Array()] }), diskRevision: 'initial' });
    let resolve; const done = new Promise(finish => { resolve = finish; });
    controller = createReviewedRecordingController(doc, { provider: createNativeRecordingProvider({ client, selection: selected, pollMs: 2 }), onChange: update => { if (update.state === 'review' || (update.state === 'idle' && update.reason)) resolve(update); } });
    await controller.prepare(settings); await controller.approve(); const status = await done; assert.equal(status.state, 'review', status.reason);
    allowApply = false; await assert.rejects(controller.verifyAuthorization()); assert.throws(() => controller.apply(), /authorization/); assert.equal(doc.format.frames, 0); assert.equal(doc.isDirty, false);
  } finally { controller?.dispose(); doc?.dispose(); client?.close(); await service.shutdown(); await new Promise(resolve => server.close(resolve)); provider.dispose(); await rm(directory, { recursive: true, force: true }); }
});

test('cancelling active native sample delivery discards the result and confirms cleanup', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'nv-native-discard-')), path = join(directory, 'service.sock');
  const provider = createSimulatedPortAudioRecordingProvider(), service = createNativeAcquisitionService({ providers: [provider], authenticate: () => ({}), authorize: () => true, review: () => true });
  const server = net.createServer(socket => { attachNativeAcquisitionChannel(socket, service, {}).catch(() => socket.destroy()); }); let client, doc, controller;
  try {
    await new Promise((resolve, reject) => server.once('error', reject).listen(path, resolve));
    const socket = net.createConnection(path); await new Promise((resolve, reject) => { socket.once('connect', resolve); socket.once('error', reject); }); client = createNativeAcquisitionClient(socket);
    const [choice] = await client.inventory(), selected = { source: choice.id, instanceId: choice.instanceId, channels: [0, 1] };
    const settings = provider.configure({ sampleRate: 48000, duration: 5, channels: 2, destination: 0, mode: 'append', startFrame: 0 }, selected);
    doc = createWavRecordingDocument({ id: 'discard.wav', bytes: encodeWav({ sampleRate: 48000, channels: [new Float32Array(), new Float32Array()] }), diskRevision: 'initial' });
    let signal; const received = new Promise(resolve => { signal = resolve; });
    controller = createReviewedRecordingController(doc, { provider: createNativeRecordingProvider({ client, selection: selected, pollMs: 2 }), onSamples: () => signal() });
    await controller.prepare(settings); await controller.approve(); await received; await controller.cancel();
    assert.equal(controller.state, 'idle'); assert.equal(doc.format.frames, 0); assert.equal(doc.isDirty, false);
    const inventory = await client.inventory(); assert.equal(inventory.length, 1);
  } finally { controller?.dispose(); doc?.dispose(); client?.close(); await service.shutdown(); await new Promise(resolve => server.close(resolve)); provider.dispose(); await rm(directory, { recursive: true, force: true }); }
});

test('stopping an active microphone preserves only captured frames and accurate metadata', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'nv-native-stop-')), path = join(directory, 'service.sock');
  const provider = createSimulatedPortAudioRecordingProvider(), service = createNativeAcquisitionService({ providers: [provider], authenticate: () => ({}), authorize: () => true, review: () => true });
  const server = net.createServer(socket => { attachNativeAcquisitionChannel(socket, service, {}).catch(() => socket.destroy()); }); let client, doc, controller;
  try {
    await new Promise((resolve, reject) => server.once('error', reject).listen(path, resolve));
    const socket = net.createConnection(path); await new Promise((resolve, reject) => { socket.once('connect', resolve); socket.once('error', reject); }); client = createNativeAcquisitionClient(socket);
    const [choice] = await client.inventory(), selected = { source: choice.id, instanceId: choice.instanceId, channels: [0, 1] };
    const settings = provider.configure({ sampleRate: 48000, duration: 5, channels: 2, destination: 0, mode: 'append', startFrame: 0 }, selected);
    doc = createWavRecordingDocument({ id: 'stop.wav', bytes: encodeWav({ sampleRate: 48000, channels: [new Float32Array(), new Float32Array()] }), diskRevision: 'initial' });
    let signal, finished, metadata; const received = new Promise(resolve => { signal = resolve; }), done = new Promise(resolve => { finished = resolve; });
    controller = createReviewedRecordingController(doc, { provider: createNativeRecordingProvider({ client, selection: selected, pollMs: 2 }), onSamples: () => signal(), onMetadata: value => { metadata = value; }, onChange: update => { if (update.state === 'review' || (update.state === 'idle' && update.reason)) finished(update); } });
    await controller.prepare(settings); await controller.approve(); await received; await controller.stop(); const result = await done;
    assert.equal(result.state, 'review', result.reason); await controller.verifyAuthorization(); controller.apply();
    assert.ok(doc.format.frames > 0 && doc.format.frames < 240000); assert.equal(metadata.acquisition.frames, doc.format.frames);
  } finally { controller?.dispose(); doc?.dispose(); client?.close(); await service.shutdown(); await new Promise(resolve => server.close(resolve)); provider.dispose(); await rm(directory, { recursive: true, force: true }); }
});
