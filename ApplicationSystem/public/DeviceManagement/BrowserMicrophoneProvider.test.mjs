// Nodevision/ApplicationSystem/public/DeviceManagement/BrowserMicrophoneProvider.test.mjs
// These tests exercise browser microphone review and cleanup with a synthetic media graph.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createApplicationDeviceService } from './ApplicationDeviceService.mjs';
import { createBrowserMicrophoneProvider } from './BrowserMicrophoneProvider.mjs';
import { mediaAuthorizationOperation } from './MediaAuthorization.mjs';
import { endpoint, mediaFixture } from './DiscoveryFixtures.mjs';
import { createReviewedRecordingController } from '../PanelInstances/Common/Waveform/Wav/ReviewedRecordingController.mjs';
import { createWavRecordingDocument } from '../PanelInstances/Common/Waveform/Wav/WavRecordingDocument.mjs';
import { encodeWav } from '../PanelInstances/Common/Waveform/Wav/EncodeWav.mjs';
import { parseWavFormat } from '../PanelInstances/Common/Waveform/Wav/WavFormat.mjs';

async function fixture() {
  const fake = mediaFixture(); fake.environment.navigator.userActivation = { isActive: true };
  fake.set([endpoint('audioinput', 'exact-input', 'Test microphone')]);
  let requests = 0, node; const tracks = [];
  fake.media.getUserMedia = async () => {
    requests++; const track = new EventTarget(); track.readyState = 'live'; track.stops = 0;
    track.stop = () => { track.stops++; track.readyState = 'ended'; };
    track.getSettings = () => ({ deviceId: 'exact-input', channelCount: 2, sampleRate: 8000 }); tracks.push(track);
    return { getTracks: () => [track], getAudioTracks: () => [track] };
  };
  fake.environment.AudioContext = class {
    constructor() { this.sampleRate = 8000; this.state = 'running'; this.destination = {}; this.audioWorklet = { addModule: async () => {} }; }
    createMediaStreamSource() { return { connect() {}, disconnect() {} }; }
    suspend() { this.state = 'suspended'; return Promise.resolve(); }
    resume() { this.state = 'running'; return Promise.resolve(); }
    close() { this.state = 'closed'; return Promise.resolve(); }
  };
  fake.environment.AudioWorkletNode = class {
    constructor() { node = this; this.port = { onmessage: null, postMessage() {}, close() {} }; }
    connect() {} disconnect() {}
  };
  const service = createApplicationDeviceService(fake.environment), admin = service.trusted.permissionAdmin;
  const owner = admin.createSession('fixture'), principal = admin.createPrincipal(owner, 'WAV editor');
  await service.consumer.refresh('browser.media');
  const runtimeId = service.consumer.list()[0].descriptor.identity.runtimeId;
  const enroll = async () => {
    admin.decide(service.consumer.permissions.request(principal, mediaAuthorizationOperation('audio'), { duration: 'once' }), 'granted');
    assert.equal((await service.trusted.authorizeMedia(principal, 'audio')).status, 'platform-granted');
  };
  return { service, principal, runtimeId, enroll, tracks, change: () => fake.change(), get requests() { return requests; }, emit() { node.port.onmessage({ data: { type: 'batch', sequence: 0, startFrame: 0, channels: [Float32Array.of(.25, -.5), Float32Array.of(.5, -.25)] } }); } };
}

test('enrollment and separate acquisition review precede PCM and cleanup', async () => {
  const c = await fixture(); let provider;
  try {
    await assert.rejects(createBrowserMicrophoneProvider({ service: c.service, principal: c.principal, runtimeId: c.runtimeId, channels: 2 }), /enrollment/);
    assert.equal(c.requests, 0); await c.enroll(); assert.equal(c.tracks[0].readyState, 'ended');
    provider = await createBrowserMicrophoneProvider({ service: c.service, principal: c.principal, runtimeId: c.runtimeId, channels: 2 });
    const settings = provider.configure({ sampleRate: 8000, duration: 1 }, { source: c.runtimeId, channels: [0, 1] });
    const source = provider.createProvider(), review = source.prepare({ settings, frames: 8000 });
    assert.equal(review.state, 'pending'); assert.equal(c.requests, 1);
    const session = review.decide('approve'); assert.equal(await session.start(), 'active'); assert.equal(c.requests, 2);
    c.emit(); await session.stop(); const result = session.takeResult();
    assert.equal(result.frames, 2); assert.deepEqual([...result.channels[0]], [.25, -.5]); assert.deepEqual([...result.channels[1]], [.5, -.25]);
    assert.equal(c.tracks[1].readyState, 'ended'); assert.equal(session.cleanupStatus, 'adapter-stop-completed');
    assert.equal(source.captureMetadata(session).acquisition.contextSampleRate, 8000); review.dispose();
  } finally { provider?.dispose(); c.service.dispose(); }
});

test('a denied review never starts capture and invalid channel mapping is rejected', async () => {
  const c = await fixture(); let provider;
  try {
    await c.enroll(); provider = await createBrowserMicrophoneProvider({ service: c.service, principal: c.principal, runtimeId: c.runtimeId, channels: 2 });
    assert.throws(() => provider.configure({ sampleRate: 8000 }, { source: c.runtimeId, channels: [1] }), /first microphone/);
    const settings = provider.configure({ sampleRate: 8000 }, { source: c.runtimeId, channels: [0] });
    const review = provider.createProvider().prepare({ settings, frames: 8000 });
    assert.equal(review.decide('deny'), null); assert.equal(c.requests, 1); review.dispose();
  } finally { provider?.dispose(); c.service.dispose(); }
});

test('reviewed synthetic microphone samples reach WAV preview, apply and undo without modifying another document', async () => {
  const c = await fixture(); let provider, controller;
  const empty = encodeWav({ sampleRate: 8000, channels: [new Float32Array(), new Float32Array()] });
  const doc = createWavRecordingDocument({ id: 'one.wav', bytes: empty, diskRevision: 'original' });
  const other = createWavRecordingDocument({ id: 'other.wav', bytes: empty, diskRevision: 'other' });
  try {
    await c.enroll(); provider = await createBrowserMicrophoneProvider({ service: c.service, principal: c.principal, runtimeId: c.runtimeId, channels: 2 });
    controller = createReviewedRecordingController(doc, { provider: provider.createProvider() });
    const settings = provider.configure({ sampleRate: 8000, duration: 1, mode: 'append', destination: 0, startFrame: 0 }, { source: c.runtimeId, channels: [0, 1] });
    controller.prepare(settings); await controller.approve(); c.emit(); await controller.stop();
    assert.equal(controller.state, 'review'); assert.equal(parseWavFormat(doc.snapshot()).frames, 0);
    assert.equal(parseWavFormat(controller.preview()).frames, 2); controller.apply();
    let parsed = parseWavFormat(doc.snapshot()); assert.equal(parsed.frames, 2);
    assert.equal(parsed.view.getInt16(parsed.data.start, true), 8192); assert.equal(parsed.view.getInt16(parsed.data.start + 2, true), 16384);
    assert.equal(parseWavFormat(other.snapshot()).frames, 0); assert.equal(doc.undo(), true); assert.equal(parseWavFormat(doc.snapshot()).frames, 0);
    assert.equal(doc.redo(), true); parsed = parseWavFormat(doc.snapshot()); assert.equal(parsed.frames, 2);
    let saved; await doc.save(async ({ bytes }) => { saved = bytes.slice(0); return { diskRevision: 'saved' }; });
    const reopened = createWavRecordingDocument({ id: 'one.wav', bytes: saved, diskRevision: 'saved' });
    try { const pcm = parseWavFormat(reopened.snapshot()); assert.equal(pcm.frames, 2); assert.equal(pcm.view.getInt16(pcm.data.start + 4, true), -16384); }
    finally { reopened.dispose(); }
    assert.equal(c.tracks[1].readyState, 'ended');
  } finally { controller?.dispose(); provider?.dispose(); c.service.dispose(); doc.dispose(); other.dispose(); }
});

test('cancellation discards samples and stops the browser track', async () => {
  const c = await fixture(); let provider, controller;
  const doc = createWavRecordingDocument({ id: 'cancel.wav', bytes: encodeWav({ sampleRate: 8000, channels: [new Float32Array(), new Float32Array()] }), diskRevision: 'original' });
  try {
    await c.enroll(); provider = await createBrowserMicrophoneProvider({ service: c.service, principal: c.principal, runtimeId: c.runtimeId, channels: 2 });
    controller = createReviewedRecordingController(doc, { provider: provider.createProvider() });
    controller.prepare(provider.configure({ sampleRate: 8000, duration: 1, mode: 'append', destination: 0, startFrame: 0 }, { source: c.runtimeId, channels: [0, 1] }));
    await controller.approve(); c.emit(); await controller.cancel();
    assert.equal(c.tracks[1].readyState, 'ended'); assert.equal(controller.state, 'idle');
    assert.throws(() => controller.apply(), /No acquisition/); assert.equal(parseWavFormat(doc.snapshot()).frames, 0);
  } finally { controller?.dispose(); provider?.dispose(); c.service.dispose(); doc.dispose(); }
});

test('a changed WAV revision rejects a staged browser recording', async () => {
  const c = await fixture(); let provider, controller;
  const doc = createWavRecordingDocument({ id: 'revision.wav', bytes: encodeWav({ sampleRate: 8000, channels: [new Float32Array(), new Float32Array()] }), diskRevision: 'original' });
  try {
    await c.enroll(); provider = await createBrowserMicrophoneProvider({ service: c.service, principal: c.principal, runtimeId: c.runtimeId, channels: 2 });
    controller = createReviewedRecordingController(doc, { provider: provider.createProvider() });
    controller.prepare(provider.configure({ sampleRate: 8000, duration: 1, mode: 'append', destination: 0, startFrame: 0 }, { source: c.runtimeId, channels: [0, 1] }));
    await controller.approve(); c.emit(); await controller.stop();
    doc.commit({ sampleRate: 8000, unit: 'normalized', channels: [Float32Array.of(.125)] }, { mode: 'append', mapping: [{ source: 0, destination: 0 }] });
    assert.throws(() => controller.apply(), /Document changed/); assert.equal(parseWavFormat(doc.snapshot()).frames, 1);
    assert.equal(c.tracks[1].readyState, 'ended');
  } finally { controller?.dispose(); provider?.dispose(); c.service.dispose(); doc.dispose(); }
});

test('device changes invalidate the bound acquisition and discard pending samples', async () => {
  const c = await fixture(); let provider;
  try {
    await c.enroll(); provider = await createBrowserMicrophoneProvider({ service: c.service, principal: c.principal, runtimeId: c.runtimeId, channels: 2 });
    const settings = provider.configure({ sampleRate: 8000, duration: 1 }, { source: c.runtimeId, channels: [0, 1] });
    const review = provider.createProvider().prepare({ settings, frames: 8000 }); const session = review.decide('approve');
    await session.start(); c.emit(); c.change(); await session.closed;
    assert.equal(session.state, 'faulted'); assert.equal(c.tracks[1].readyState, 'ended'); assert.throws(() => session.takeResult(), /unavailable/);
    assert.throws(() => provider.createProvider(), /no longer available/); review.dispose();
  } finally { provider?.dispose(); c.service.dispose(); }
});

test('an explicitly requested stereo-to-mono mix uses both verified microphone channels', async () => {
  const c = await fixture(); let provider, controller;
  const doc = createWavRecordingDocument({ id: 'mono.wav', bytes: encodeWav({ sampleRate: 8000, channels: [new Float32Array()] }), diskRevision: 'original' });
  try {
    await c.enroll(); provider = await createBrowserMicrophoneProvider({ service: c.service, principal: c.principal, runtimeId: c.runtimeId, channels: 2 });
    controller = createReviewedRecordingController(doc, { provider: provider.createProvider() });
    const settings = provider.configure({ sampleRate: 8000, duration: 1, mode: 'append', destination: 0, startFrame: 0, channelMix: 'stereo-average' }, { source: c.runtimeId, channels: [0, 1] });
    controller.prepare(settings); await controller.approve(); c.emit(); await controller.stop(); controller.apply();
    const pcm = parseWavFormat(doc.snapshot()); assert.equal(pcm.channels, 1); assert.equal(pcm.frames, 2);
    assert.equal(pcm.view.getInt16(pcm.data.start, true), 12288); assert.equal(pcm.view.getInt16(pcm.data.start + 2, true), -12288);
    assert.equal(c.tracks[1].readyState, 'ended');
  } finally { controller?.dispose(); provider?.dispose(); c.service.dispose(); doc.dispose(); }
});
