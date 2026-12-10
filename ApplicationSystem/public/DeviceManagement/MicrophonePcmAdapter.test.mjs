// Nodevision/ApplicationSystem/public/DeviceManagement/MicrophonePcmAdapter.test.mjs
// These tests exercise microphone PCM with injected browser interfaces and real acquisition permissions, never physical media.

import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { createDeviceRegistry } from './DeviceRegistry.mjs';
import { createPermissionManager } from './PermissionManager.mjs';
import { createSampledSignalSessions } from './SampledSignalSessions.mjs';
import { createMicrophonePcmAdapter } from './MicrophonePcmAdapter.mjs';
import { fixtureProvider, fixtureRecord } from './RegistryFixtures.mjs';
import { createRecordingController } from '../PanelInstances/Common/Waveform/Wav/RecordingController.mjs';
import { createWavRecordingDocument } from '../PanelInstances/Common/Waveform/Wav/WavRecordingDocument.mjs';
import { encodeWav } from '../PanelInstances/Common/Waveform/Wav/EncodeWav.mjs';
import { createProtectedRecordingStore } from '../../Instrumentation/storage/ProtectedRecordingStore.mjs';

function fakeMedia({ count = 1, rate = 8000, settingsCount = count, contextRate = rate, pending = false, closeFails = false, closeHangs = false } = {}) {
  let resolveStream, requestCount = 0, node, context, constraints;
  const track = new EventTarget(); track.readyState = 'live'; track.stops = 0;
  track.stop = () => { track.stops++; track.readyState = 'ended'; };
  track.getSettings = () => ({ deviceId: 'fake-device', channelCount: settingsCount, sampleRate: rate, echoCancellation: false });
  const stream = { getTracks: () => [track], getAudioTracks: () => [track] };
  class Context {
    constructor() { context = this; this.sampleRate = contextRate; this.state = 'running'; this.destination = {}; this.audioWorklet = { addModule: async () => {} }; }
    createMediaStreamSource() { return { connect() {}, disconnect() {} }; }
    suspend() { this.state = 'suspended'; return Promise.resolve(); }
    resume() { this.state = 'running'; return Promise.resolve(); }
    close() { this.state = 'closed'; if (closeFails) return Promise.reject(Error('close failed')); if (closeHangs) return new Promise(() => {}); return Promise.resolve(); }
  }
  class WorkletNode {
    constructor(_context, _name, options) { node = this; this.options = options; this.port = { onmessage: null, postMessage() {}, close() {} }; }
    connect() {} disconnect() {}
    emit(data) { this.port.onmessage?.({ data }); }
  }
  const environment = { isSecureContext: true, AudioContext: Context, AudioWorkletNode: WorkletNode,
    navigator: { mediaDevices: { getUserMedia: input => { requestCount++; constraints = input; return pending ? new Promise(resolve => { resolveStream = resolve; }) : Promise.resolve(stream); } } } };
  return { environment, track, stream, get node() { return node; }, get context() { return context; }, get requestCount() { return requestCount; }, get constraints() { return constraints; }, resolveStream: () => resolveStream(stream) };
}
function setup(count = 1, fake = fakeMedia({ count })) {
  const registry = createDeviceRegistry(), provider = fixtureProvider(registry).handle, fixture = fixtureRecord(0);
  fixture.descriptor.channels = Array.from({ length: count }, (_, i) => ({ ...fixture.descriptor.channels[0], id: `ch-${i}`, unit: 'normalized' }));
  fixture.state.connection = 'connected'; fixture.state.operation = 'ready'; fixture.state.capabilities = [{ id: 'acquisition.sampled-signal', status: 'available' }];
  fixture.state.channels = fixture.descriptor.channels.map(channel => ({ id: channel.id, availability: 'available' }));
  const runtimeId = provider.registerDevice('fixture-adapter', fixture.descriptor, fixture.state).runtimeId;
  let now = 1000;
  const permissions = createPermissionManager(registry.reader, () => now), sessions = createSampledSignalSessions(registry.reader, permissions);
  const owner = permissions.admin.createSession('test'), principal = permissions.admin.createPrincipal(owner, 'microphone test');
  const configuration = { sampleRate: 8000, channelIds: fixture.state.channels.map(channel => channel.id), unit: 'normalized', mode: 'finite', maxFrames: 8000, encoding: 'float32' };
  const adapter = createMicrophonePcmAdapter({ providerId: 'fixture.provider', adapterId: 'fixture-adapter', runtimeId, deviceId: 'fake-device', channelIds: configuration.channelIds, environment: fake.environment });
  const grant = (channelId, options = {}) => permissions.admin.decide(permissions.consumer.request(principal, { target: 'device', runtimeId, channelId, capability: 'acquisition.sampled-signal', operation: 'acquisition', accessMode: 'read' }, options), 'granted').ruleId;
  const open = extra => sessions.open({ principal, runtimeId, configuration, adapter, ...extra });
  const dispose = () => { sessions.dispose(); permissions.dispose(); registry.admin.dispose(); };
  return { registry, provider, runtimeId, permissions, principal, owner, sessions, configuration, adapter, fake, grant, open, dispose, setTime: value => { now = value; } };
}
const emit = (fake, channels, sequence = 0, startFrame = 0) => fake.node.emit({ type: 'batch', sequence, startFrame, channels: channels.map(channel => Float32Array.from(channel)) });

test('application denial precedes browser capture; stereo PCM, actual settings and ordered delivery', async () => {
  const c = setup(2); assert.throws(() => c.open(), /authorization denied/); assert.equal(c.fake.requestCount, 0);
  c.grant('ch-0'); c.grant('ch-1'); const delivered = [], session = c.open({ onSamples: batch => delivered.push(batch) });
  assert.equal(await session.start(), 'active'); assert.equal(c.fake.constraints.audio.echoCancellation.ideal, false);
  assert.deepEqual(c.fake.constraints.audio.channelCount, { exact: 2 });
  assert.equal(c.adapter.status.contextSampleRate, 8000); assert.equal(c.adapter.status.mediaSettings.channelCount, 2);
  emit(c.fake, [[.25, -.5], [.75, -.25]]); await session.stop(); const result = session.takeResult();
  assert.equal(c.adapter.status.workletChannels, 2);
  assert.equal(result.frames, 2); assert.deepEqual([...result.channels[0]], [.25, -.5]); assert.deepEqual([...result.channels[1]], [.75, -.25]);
  assert.equal(delivered.length, 1); assert.equal(c.fake.track.stops, 1); assert.equal(c.adapter.status.cleanup, 'released'); c.dispose();
});

test('rejects unsupported, denied or incompatible browser configuration and stops acquired tracks', async () => {
  for (const cause of ['no-worklet', 'denied', 'channels', 'rate', 'missing-device', 'wrong-device']) {
    const fake = fakeMedia({ settingsCount: cause === 'channels' ? 2 : 1, contextRate: cause === 'rate' ? 44100 : 8000 });
    if (cause === 'no-worklet') delete fake.environment.AudioWorkletNode;
    if (cause === 'denied') fake.environment.navigator.mediaDevices.getUserMedia = () => Promise.reject(new Error('browser permission denied'));
    if (cause === 'missing-device') fake.track.getSettings = () => ({ channelCount: 1 });
    if (cause === 'wrong-device') fake.track.getSettings = () => ({ deviceId: 'different', channelCount: 1 });
    const c = setup(1, fake); c.grant('ch-0'); const session = c.open(); await session.start(); await session.closed;
    assert.equal(session.state, 'faulted'); assert.equal(fake.track.stops, ['channels', 'rate', 'missing-device', 'wrong-device'].includes(cause) ? 1 : 0); c.dispose();
  }
});

test('rejects browser-reported processing that differs from the reviewed configuration', async () => {
  const fake = fakeMedia();
  fake.track.getSettings = () => ({ deviceId: 'fake-device', channelCount: 1, echoCancellation: true });
  const c = setup(1, fake); c.grant('ch-0'); const session = c.open();
  await session.start(); await session.closed;
  assert.equal(session.state, 'faulted'); assert.equal(fake.track.stops, 1);
  assert.equal(c.adapter.status.cleanup, 'released'); c.dispose();
});

test('channel mismatch retains only safe browser configuration hints and stops the track', async () => {
  const fake = fakeMedia({ settingsCount:2 });
  fake.track.getCapabilities = () => ({ deviceId:'secret', groupId:'secret-group', channelCount:{min:1,max:2}, sampleRate:{min:8000,max:48000} });
  const c = setup(1, fake); c.grant('ch-0'); const session = c.open(); await session.start(); await session.closed;
  assert.equal(session.state, 'faulted'); assert.equal(fake.track.stops, 1);
  assert.deepEqual(c.adapter.status.mediaCapabilities, {channelCount:{min:1,max:2},sampleRate:{min:8000,max:48000}});
  assert.equal(JSON.stringify(c.adapter.status.mediaCapabilities).includes('secret'), false); c.dispose();
});

test('revocation, principal disposal, expiry and device removal cut off samples and stop tracks', async () => {
  for (const cause of ['revoke', 'principal', 'expire', 'device']) {
    const c = setup(), rule = c.grant('ch-0', cause === 'expire' ? { duration: 'until', expiresAt: 1010 } : {}), delivered = [];
    const session = c.open({ onSamples: batch => delivered.push(batch) }); await session.start(); const late = c.fake.node.port.onmessage; emit(c.fake, [[.25]]);
    if (cause === 'revoke') c.permissions.admin.revoke(rule);
    if (cause === 'principal') c.permissions.admin.disposePrincipal(c.principal);
    if (cause === 'expire') c.setTime(1010);
    if (cause === 'device') c.provider.deregisterDevice(c.runtimeId);
    late({ data: { type: 'batch', sequence: 1, startFrame: 1, channels: [Float32Array.of(.5)] } }); await session.closed;
    assert.equal(delivered.length, 1); assert.equal(session.state, 'faulted'); assert.equal(c.fake.track.stops, 1); assert.throws(() => session.takeResult(), /unavailable/); c.dispose();
  }
});

test('cancelled late stream is stopped, and failed or hanging context cleanup is reported without claiming release', async () => {
  const fake = fakeMedia({ pending: true }), c = setup(1, fake); c.grant('ch-0'); const session = c.open(), starting = session.start(), cancelled = session.cancel();
  fake.resolveStream(); await starting; await cancelled; assert.equal(fake.track.stops, 1); assert.equal(fake.node, undefined); c.dispose();
  for (const key of ['closeFails', 'closeHangs']) {
    const media = fakeMedia({ [key]: true }), d = setup(1, media); d.grant('ch-0'); const active = d.open(); await active.start(); await active.cancel();
    await Promise.resolve(); assert.equal(media.track.stops, 1); assert.equal(d.adapter.status.cleanup, key === 'closeFails' ? 'context-close-failed' : 'releasing');
    assert.equal(active.cleanupStatus, key === 'closeFails' ? 'adapter-stop-failed' : 'timed-out'); assert.throws(() => d.open(), /busy/); d.dispose();
  }
});

test('bad ordering, invalid samples, track termination, worklet and context failures stop acquisition', async () => {
  for (const cause of ['sequence', 'nan', 'track', 'processor', 'context']) {
    const c = setup(); c.grant('ch-0'); const session = c.open(); await session.start(); emit(c.fake, [[.25]]);
    if (cause === 'sequence') emit(c.fake, [[.5]], 3, 1);
    if (cause === 'nan') emit(c.fake, [[NaN]], 1, 1);
    if (cause === 'track') c.fake.track.dispatchEvent(new Event('ended'));
    if (cause === 'processor') c.fake.node.onprocessorerror();
    if (cause === 'context') { c.fake.context.state = 'suspended'; c.fake.context.onstatechange(); }
    await session.closed; assert.equal(session.state, 'faulted'); assert.equal(session.takeResult().frames, 1); assert.equal(c.fake.track.stops, 1); c.dispose();
  }
});

test('trusted microphone session enters the shared recording transaction and requires Apply', async () => {
  const c = setup(); c.grant('ch-0'); const doc = createWavRecordingDocument({ id: 'test.wav', bytes: encodeWav({ sampleRate: 16000, channels: [new Float32Array(16)] }), diskRevision: 'original' });
  let review; const ready = new Promise(resolve => { review = resolve; });
  const controller = createRecordingController(doc, { sourceLabel: 'Microphone recording', onChange: event => { if (event.state === 'review') review(); }, createSession: ({ onUpdate }) => c.open({ onUpdate }) });
  const original = doc.snapshot(); await controller.start({ sampleRate: 8000, duration: .5, channels: 1, destination: 0, mode: 'append', startFrame: 0 });
  emit(c.fake, [[.25, .5, -.5]]); await controller.stop(); await ready; assert.equal(doc.isDirty, false); controller.apply();
  assert.ok(doc.format.frames > 16); assert.equal(doc.undo(), true); assert.deepEqual(new Uint8Array(doc.snapshot()), new Uint8Array(original)); assert.equal(doc.redo(), true);
  controller.dispose(); doc.dispose(); c.dispose();
});

test('reviewed fake microphone recording applies and reopens through the protected revision store', async () => {
  const directory = await mkdtemp('/tmp/nv-microphone-recording-'), c = setup(); let doc, controller;
  try {
    const store = await createProtectedRecordingStore({ directory }), id = store.createId();
    await store.save({ id, bytes: encodeWav({ sampleRate: 8000, channels: [new Float32Array(0)] }), expected: null });
    doc = createWavRecordingDocument(await store.load(id)); c.grant('ch-0');
    let reportReview; const ready = new Promise(resolve => { reportReview = resolve; });
    controller = createRecordingController(doc, { sourceLabel: 'Microphone recording', onChange: value => { if (value.state === 'review') reportReview(); }, createSession: ({ onUpdate }) => c.open({ onUpdate }) });
    await controller.start({ sampleRate: 8000, duration: .5, channels: 1, destination: 0, mode: 'append', startFrame: 0 });
    emit(c.fake, [[.25, -.5, .5]]); await controller.stop(); await ready;
    assert.equal(doc.format.frames, 0); controller.apply(); assert.equal(doc.format.frames, 3);
    assert.equal(await doc.save(store.save), true); const reopened = await store.load(id), view = new DataView(reopened.bytes);
    assert.equal(view.getUint32(24, true), 8000); assert.deepEqual([0, 1, 2].map(i => view.getInt16(44 + i * 2, true)), [8192, -16384, 16384]);
    assert.equal(c.fake.track.stops, 1); assert.equal(c.adapter.status.cleanup, 'released');
  } finally { controller?.dispose(); doc?.dispose(); c.dispose(); await rm(directory, { recursive: true, force: true }); }
});

test('a stalled adapter startup times out logically while retaining its device reservation until cleanup', async () => {
  const c = setup(); c.grant('ch-0'); let resolve, stopped = 0;
  const adapter = { providerId: 'fixture.provider', adapterId: 'fixture-adapter', validate() {}, start: () => new Promise(done => { resolve = done; }) };
  const session = c.sessions.open({ principal: c.principal, runtimeId: c.runtimeId, configuration: c.configuration, adapter });
  const starting = session.start(); await session.cancel(); assert.equal(session.cleanupStatus, 'timed-out');
  assert.throws(() => c.open(), /busy/); resolve({ stop() { stopped++; } }); await starting;
  assert.equal(stopped, 1); assert.equal(session.cleanupStatus, 'adapter-stop-completed');
  const next = c.open(); await next.cancel(); c.dispose();
});

test('a throwing adapter stop is reported and does not release its device reservation', async () => {
  const c = setup(); c.grant('ch-0');
  const adapter = { providerId: 'fixture.provider', adapterId: 'fixture-adapter', validate() {}, start: async () => ({ stop() { throw Error('failed'); } }) };
  const session = c.sessions.open({ principal: c.principal, runtimeId: c.runtimeId, configuration: c.configuration, adapter });
  await session.start(); await session.cancel(); assert.equal(session.cleanupStatus, 'adapter-stop-failed'); assert.throws(() => c.open(), /busy/); c.dispose();
});

test('failed track release after a late stream retains the device reservation', async () => {
  for (const failure of ['throws', 'still-live']) {
    const fake = fakeMedia({ pending: true }); fake.track.stop = () => { if (failure === 'throws') throw Error('track stop failed'); };
    const c = setup(1, fake); c.grant('ch-0'); const session = c.open();
    const starting = session.start(), closing = session.cancel(); fake.resolveStream(); await starting; await closing;
    assert.equal(c.adapter.status.cleanup, 'track-stop-failed'); assert.equal(session.cleanupStatus, 'adapter-stop-failed');
    assert.throws(() => c.open(), /busy/); c.dispose();
  }
});

test('microphone cleanup still stops known tracks when browser graph cleanup throws', async () => {
  for (const failure of ['tracks', 'port']) {
    const fake = fakeMedia(), c = setup(1, fake); c.grant('ch-0');
    try {
      const session = c.open(); await session.start();
      if (failure === 'tracks') fake.stream.getTracks = () => { throw Error('track list unavailable'); };
      else fake.node.port.close = () => { throw Error('worklet port close failed'); };
      await session.cancel();
      assert.equal(fake.track.stops, 1); assert.equal(fake.track.readyState, 'ended'); assert.equal(fake.context.state, 'closed');
      assert.equal(c.adapter.status.cleanup, failure === 'tracks' ? 'track-stop-failed' : 'graph-close-failed');
      assert.equal(session.cleanupStatus, 'adapter-stop-failed'); assert.throws(() => c.open(), /busy/);
    } finally { c.dispose(); }
  }
});
