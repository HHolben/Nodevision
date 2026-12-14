// Nodevision/ApplicationSystem/Instrumentation/native/NativeRecordingMemory.test.mjs
// This module checks native recording lifecycle using framed in-memory streams.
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
import { createUsbTmcDiscoveryProvider } from './UsbTmcDiscoveryProvider.mjs';
import { createNativeUsbRecordingDiscovery } from '../../public/DeviceManagement/NativeUsbRecordingDiscovery.mjs';
import { createNativeRecordingCatalog } from '../../public/DeviceManagement/NativeRecordingCatalog.mjs';
import { createSimulatedTekRecordingProvider } from '../../public/DeviceManagement/SimulatedTekRecordingProvider.mjs';

test('stopping a framed native microphone session retains only captured frames', { timeout: 10000 }, async () => {
  const input = new PassThrough(), output = new PassThrough();
  const clientStream = Duplex.from({ readable: output, writable: input }), serviceStream = Duplex.from({ readable: input, writable: output });
  const provider = createSimulatedPortAudioRecordingProvider(), service = createNativeAcquisitionService({ providers: [provider], authenticate: () => ({}), authorize: () => true, review: () => true });
  await attachNativeAcquisitionChannel(serviceStream, service, {}); const client = createNativeAcquisitionClient(clientStream);
  let doc, controller;
  try {
    const [choice] = await client.inventory(), selected = { source: choice.id, instanceId: choice.instanceId, channels: [0, 1] };
    const settings = provider.configure({ sampleRate: 48000, duration: 5, channels: 2, destination: 0, mode: 'append', startFrame: 0 }, selected);
    doc = createWavRecordingDocument({ id: 'stop.wav', bytes: encodeWav({ sampleRate: 48000, channels: [new Float32Array(), new Float32Array()] }), diskRevision: 'initial' });
    let signal, finished, metadata; const received = new Promise(resolve => { signal = resolve; }), done = new Promise(resolve => { finished = resolve; });
    controller = createReviewedRecordingController(doc, { provider: createNativeRecordingProvider({ client, selection: selected, pollMs: 2 }), onSamples: () => signal(), onMetadata: value => { metadata = value; }, onChange: update => { if (update.state === 'review' || (update.state === 'idle' && update.reason)) finished(update); } });
    await controller.prepare(settings); await controller.approve(); await received; await controller.stop(); const result = await done;
    assert.equal(result.state, 'review', result.reason); await controller.verifyAuthorization(); controller.apply();
    assert.ok(doc.format.frames > 0 && doc.format.frames < 240000); assert.equal(metadata.acquisition.frames, doc.format.frames);
  } finally { controller?.dispose(); doc?.dispose(); client.close(); serviceStream.destroy(); await service.shutdown(); provider.dispose(); }
});

test('a lost native connection during recording never commits its partial result', { timeout: 10000 }, async () => {
  const input = new PassThrough(), output = new PassThrough();
  const clientStream = Duplex.from({ readable: output, writable: input }), serviceStream = Duplex.from({ readable: input, writable: output });
  const provider = createSimulatedPortAudioRecordingProvider(), service = createNativeAcquisitionService({ providers: [provider], authenticate: () => ({}), authorize: () => true, review: () => true });
  await attachNativeAcquisitionChannel(serviceStream, service, {}); const client = createNativeAcquisitionClient(clientStream);
  let doc, controller;
  try {
    const [choice] = await client.inventory(), selected = { source: choice.id, instanceId: choice.instanceId, channels: [0, 1] };
    const settings = provider.configure({ sampleRate: 48000, duration: 5, channels: 2, destination: 0, mode: 'append', startFrame: 0 }, selected);
    doc = createWavRecordingDocument({ id: 'lost.wav', bytes: encodeWav({ sampleRate: 48000, channels: [new Float32Array(), new Float32Array()] }), diskRevision: 'initial' });
    let received, finished; const sample = new Promise(resolve => { received = resolve; }), done = new Promise(resolve => { finished = resolve; });
    controller = createReviewedRecordingController(doc, { provider: createNativeRecordingProvider({ client, selection: selected, pollMs: 2 }), onSamples: () => received(), onChange: update => { if (update.state === 'idle' && update.reason) finished(update); } });
    await controller.prepare(settings); await controller.approve(); await sample; serviceStream.destroy(); clientStream.destroy();
    const outcome = await done; assert.match(outcome.reason, /unavailable|closed|failed/i); assert.equal(doc.format.frames, 0); assert.equal(doc.isDirty, false);
  } finally { controller?.dispose(); doc?.dispose(); client.close(); serviceStream.destroy(); await service.shutdown(); provider.dispose(); }
});

test('cancellation during native preparation disposes the late service session', { timeout: 10000 }, async () => {
  let finishPrepare, releaseCount = 0;
  const config = { sampleRate: 8000, duration: .01, channels: 1, channelIds: ['input-1'], unit: 'normalized', maxFrames: 80 };
  const client = Object.fromEntries(['start', 'status', 'samples', 'cancel', 'stop', 'openResult', 'readResult', 'verifyResult'].map(name => [name, async () => { throw Error(`unexpected ${name}`); }]));
  client.prepare = () => new Promise(resolve => { finishPrepare = resolve; }); client.disposeSession = async () => { releaseCount++; }; client.close = () => {};
  const native = createNativeRecordingProvider({ client, selection: { source: 'device', instanceId: 'device:1', channels: [0] } });
  const doc = createWavRecordingDocument({ id: 'pending.wav', bytes: encodeWav({ sampleRate: 8000, channels: [new Float32Array()] }), diskRevision: 'initial' });
  const controller = createReviewedRecordingController(doc, { provider: native });
  try {
    const prepared = controller.prepare(config), rejected = assert.rejects(prepared, /cancelled/); while (!finishPrepare) await new Promise(resolve => setTimeout(resolve, 0));
    const cancellation = controller.cancel(); finishPrepare({ configuration: config, device: 'synthetic', channels: ['input-1'], sampleRate: 8000, maxFrames: 80 });
    await cancellation; await rejected; assert.ok(releaseCount >= 1); assert.equal(doc.format.frames, 0); assert.equal(controller.state, 'idle');
  } finally { controller.dispose(); doc.dispose(); }
});

test('a stalled native request closes the client and does not change the WAV', { timeout: 10000 }, async () => {
  let closed = 0;
  const client = Object.fromEntries(['start', 'status', 'samples', 'cancel', 'stop', 'openResult', 'readResult', 'verifyResult', 'disposeSession'].map(name => [name, async () => { throw Error(`unexpected ${name}`); }]));
  client.prepare = () => new Promise(() => {}); client.close = () => { closed++; };
  const provider = createNativeRecordingProvider({ client, selection: { source: 'device', instanceId: 'device:1', channels: [0] }, requestTimeoutMs: 20 });
  const doc = createWavRecordingDocument({ id: 'timeout.wav', bytes: encodeWav({ sampleRate: 8000, channels: [new Float32Array()] }), diskRevision: 'initial' });
  const controller = createReviewedRecordingController(doc, { provider });
  try {
    await assert.rejects(controller.prepare({ sampleRate: 8000, duration: .01, channels: 1, channelIds: ['input-1'], unit: 'normalized' }), /timed out/);
    assert.equal(closed, 1); assert.equal(doc.format.frames, 0); assert.equal(doc.isDirty, false);
  } finally { controller.dispose(); doc.dispose(); }
});

test('reviewed USB enrollment exposes its scoped acquisition through the native catalog', { timeout: 10000 }, async () => {
  const input = new PassThrough(), output = new PassThrough(), clientStream = Duplex.from({ readable: output, writable: input }), serviceStream = Duplex.from({ readable: input, writable: output });
  const usb = createUsbTmcDiscoveryProvider({ discovery: { async refresh() { return [{ id: 'a'.repeat(48), vendor: '0699', product: '039b' }]; }, async resolve() { return {}; }, dispose() {} } });
  let enrolled = 0, reviewed = 0;
  const service = createNativeAcquisitionService({ providers: [usb], authenticate: () => ({}), authorize: () => true, review: () => true, reviewEnrollment: () => { reviewed++; return true; },
    enrollDevice() { const tek = createSimulatedTekRecordingProvider(); enrolled++; return { ready: Promise.resolve(tek), dispose() { tek.dispose(); } }; } });
  await attachNativeAcquisitionChannel(serviceStream, service, {}); const client = createNativeAcquisitionClient(clientStream);
  const discovery = createNativeUsbRecordingDiscovery({ client }), catalog = createNativeRecordingCatalog({ client }); let doc, controller;
  try {
    const [candidate] = await discovery.refresh(); assert.equal(candidate.availability, 'needs-enrollment'); assert.equal(enrolled, 0);
    await discovery.enroll(candidate.id, candidate.instanceId); assert.equal(reviewed, 1); assert.equal(enrolled, 1);
    const [choice] = await catalog.refresh(), selected = { source: choice.id, instanceId: choice.instanceId, channels: [0] }, profile = catalog.resolve(choice.id, choice.instanceId);
    assert.equal(profile.kind, 'scope'); const settings = profile.configure({ sampleRate: 8000, duration: .016, destination: 0, mode: 'append', startFrame: 0, unitsPerFullScale: 2, rateMode: 'preserve' }, selected);
    doc = createWavRecordingDocument({ id: 'enrolled.wav', bytes: encodeWav({ sampleRate: 8000, channels: [new Float32Array()] }), diskRevision: 'initial' });
    let finish; const done = new Promise(resolve => { finish = resolve; });
    controller = createReviewedRecordingController(doc, { provider: profile.createProvider(selected), onChange: update => { if (update.state === 'review' || (update.state === 'idle' && update.reason)) finish(update); } });
    await controller.prepare(settings); await controller.approve(); const outcome = await done; assert.equal(outcome.state, 'review', outcome.reason);
    await controller.verifyAuthorization(); controller.apply(); assert.equal(doc.format.frames, 128);
  } finally { controller?.dispose(); doc?.dispose(); discovery.dispose(); catalog.dispose(); serviceStream.destroy(); await service.shutdown(); usb.dispose(); }
});

test('simultaneous editor-owned native sessions apply only to their own WAVs', { timeout: 10000 }, async () => {
  const mic = createSimulatedPortAudioRecordingProvider(), tek = createSimulatedTekRecordingProvider();
  const service = createNativeAcquisitionService({ providers: [mic, tek], authenticate: () => ({}), authorize: () => true, review: () => true });
  const resources = [];
  async function editor(provider, unit, channels) {
    const input = new PassThrough(), output = new PassThrough(), clientStream = Duplex.from({ readable: output, writable: input }), serviceStream = Duplex.from({ readable: input, writable: output });
    await attachNativeAcquisitionChannel(serviceStream, service, {}); const client = createNativeAcquisitionClient(clientStream);
    const choice = (await client.inventory()).find(item => item.channelUnits[0] === unit), selected = { source: choice.id, instanceId: choice.instanceId, channels };
    const settings = provider.configure({ sampleRate: 8000, duration: .016, channels: channels.length, destination: 0, mode: 'append', startFrame: 0, unitsPerFullScale: 2, rateMode: 'preserve' }, selected);
    const doc = createWavRecordingDocument({ id: `${unit}.wav`, bytes: encodeWav({ sampleRate: 8000, channels: channels.map(() => new Float32Array()) }), diskRevision: 'initial' });
    let finish; const done = new Promise(resolve => { finish = resolve; });
    const controller = createReviewedRecordingController(doc, { provider: createNativeRecordingProvider({ client, selection: selected, pollMs: 2 }), onChange: update => { if (update.state === 'review' || (update.state === 'idle' && update.reason)) finish(update); } });
    resources.push({ controller, doc, client, serviceStream }); return { controller, doc, settings, done };
  }
  try {
    const a = await editor(mic, 'normalized', [0, 1]), b = await editor(tek, 'V', [0]);
    await Promise.all([a.controller.prepare(a.settings), b.controller.prepare(b.settings)]); await Promise.all([a.controller.approve(), b.controller.approve()]);
    const outcomes = await Promise.all([a.done, b.done]); assert.ok(outcomes.every(item => item.state === 'review'));
    await a.controller.verifyAuthorization(); a.controller.apply(); assert.equal(a.doc.format.frames, 128); assert.equal(b.doc.format.frames, 0);
    await b.controller.verifyAuthorization(); b.controller.apply(); assert.equal(b.doc.format.frames, 128); assert.equal(a.doc.format.channels, 2); assert.equal(b.doc.format.channels, 1);
  } finally { for (const item of resources) { item.controller.dispose(); item.doc.dispose(); item.client.close(); item.serviceStream.destroy(); } await service.shutdown(); mic.dispose(); tek.dispose(); }
});

test('malformed native result chunks cannot be applied to the document', { timeout: 10000 }, async () => {
  const config = { sampleRate: 8000, duration: .01, channels: 1, channelIds: ['input-1'], unit: 'normalized', maxFrames: 80 };
  const client = { async prepare() { return { configuration: config, device: 'synthetic', channels: ['input-1'], sampleRate: 8000, maxFrames: 80 }; }, async start() {},
    async status() { return { state: 'completed', frames: 80, cleanupStatus: 'adapter-stop-completed' }; }, async samples() { return []; },
    async openResult() { return { frames: 80, sampleRate: 8000, unit: 'normalized', channelIds: ['input-1'] }; }, async readResult() { return { offset: 0, channels: [[0]] }; },
    async stop() {}, async cancel() {}, async verifyResult() { return true; }, async disposeSession() {}, close() {} };
  const doc = createWavRecordingDocument({ id: 'malformed.wav', bytes: encodeWav({ sampleRate: 8000, channels: [new Float32Array()] }), diskRevision: 'initial' });
  let finish; const done = new Promise(resolve => { finish = resolve; });
  const controller = createReviewedRecordingController(doc, { provider: createNativeRecordingProvider({ client, selection: { source: 'device', instanceId: 'one', channels: [0] }, pollMs: 2 }), onChange: update => { if (update.state === 'idle' && update.reason) finish(update); } });
  try {
    await controller.prepare({ ...config, destination: 0, mode: 'append', startFrame: 0 }); await controller.approve(); const outcome = await done;
    assert.match(outcome.reason, /Malformed or incomplete native result chunk/); assert.equal(doc.format.frames, 0); assert.equal(doc.isDirty, false);
  } finally { controller.dispose(); doc.dispose(); }
});

test('failed native cancellation closes its connection and reports unconfirmed cleanup', { timeout: 10000 }, async () => {
  const config = { sampleRate: 8000, duration: .01, channels: 1, channelIds: ['input-1'], unit: 'normalized', maxFrames: 80 }; let closed = 0, sent = false;
  const client = { async prepare() { return { configuration: config, device: 'synthetic', channels: ['input-1'], sampleRate: 8000, maxFrames: 80 }; }, async start() {},
    async status() { return { state: 'active', frames: sent ? 1 : 0, cleanupStatus: 'not-started' }; },
    async samples() { if (sent) return []; sent = true; return [{ sequence: 0, startFrame: 0, sampleRate: 8000, unit: 'normalized', channelIds: ['input-1'], channels: [[.5]] }]; },
    async openResult() {}, async readResult() {}, async stop() {}, async cancel() { throw Error('cleanup failed'); }, async verifyResult() { return true; }, async disposeSession() {}, close() { closed++; } };
  const doc = createWavRecordingDocument({ id: 'cleanup.wav', bytes: encodeWav({ sampleRate: 8000, channels: [new Float32Array()] }), diskRevision: 'initial' });
  let signal, last; const received = new Promise(resolve => { signal = resolve; });
  const controller = createReviewedRecordingController(doc, { provider: createNativeRecordingProvider({ client, selection: { source: 'device', instanceId: 'one', channels: [0] }, pollMs: 2 }), onSamples: () => signal(), onChange: update => { last = update; } });
  try {
    await controller.prepare({ ...config, destination: 0, mode: 'append', startFrame: 0 }); await controller.approve(); await received; await controller.cancel();
    assert.equal(closed, 1); assert.equal(last.cleanupStatus, 'adapter-stop-failed'); assert.match(last.reason, /device may still be in use/i); assert.equal(doc.format.frames, 0);
  } finally { controller.dispose(); doc.dispose(); }
});

