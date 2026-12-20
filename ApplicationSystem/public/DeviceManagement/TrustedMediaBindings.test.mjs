// Nodevision/ApplicationSystem/public/DeviceManagement/TrustedMediaBindings.test.mjs
// This module tests trusted browser endpoint binding and lifecycle with synthetic registry and media interfaces.

import test from 'node:test';
import assert from 'node:assert/strict';
import { createDeviceRegistry } from './DeviceRegistry.mjs';
import { createDiscoveryReconciler } from './DiscoveryReconcile.mjs';
import { createTrustedMediaBindings } from './TrustedMediaBindings.mjs';
import { createApplicationDeviceService } from './ApplicationDeviceService.mjs';
import { mediaObservation } from './MediaObservations.mjs';
import { createPermissionManager } from './PermissionManager.mjs';
import { createSampledSignalSessions } from './SampledSignalSessions.mjs';

function fixture(ids = ['endpoint-one'], ready = true) {
  const media = new EventTarget(); media.ondevicechange = null;
  let items = ids.map(deviceId => ({ kind: 'audioinput', deviceId, label: 'Same label' })), requests = 0, node;
  const track = new EventTarget(); track.readyState = 'live'; track.stops = 0;
  track.stop = () => { track.stops++; track.readyState = 'ended'; };
  track.getSettings = () => ({ deviceId: 'endpoint-one', channelCount: 1 });
  const stream = { getTracks: () => [track], getAudioTracks: () => [track] };
  media.enumerateDevices = async () => items;
  media.getUserMedia = async () => { requests++; return stream; };
  class Context {
    constructor() { this.sampleRate = 8000; this.state = 'running'; this.destination = {}; this.audioWorklet = { addModule: async () => {} }; }
    createMediaStreamSource() { return { connect() {}, disconnect() {} }; }
    suspend() { this.state = 'suspended'; return Promise.resolve(); }
    resume() { this.state = 'running'; return Promise.resolve(); }
    close() { this.state = 'closed'; return Promise.resolve(); }
  }
  class WorkletNode {
    constructor() { node = this; this.port = { postMessage() {}, close() {}, onmessage: null }; }
    connect() {} disconnect() {}
  }
  const environment = { isSecureContext: true, navigator: { mediaDevices: media }, AudioContext: Context, AudioWorkletNode: WorkletNode };
  const registry = createDeviceRegistry();
  const provider = registry.admin.registerProvider({ id: 'browser.media', name: 'Browser media', interfaceVersion: '1.0', origins: ['unknown'], transports: [], implementationTypes: [], operations: [], discovery: 'manual' });
  provider.registerAdapter({ id: 'media-endpoints', name: 'Media', interfaceVersion: '1.0' });
  const reconciler = createDiscoveryReconciler(provider, 'media-endpoints');
  function observe(deviceId, label = 'Same label') {
    const observation = mediaObservation({ kind: 'audioinput', deviceId, label }, 'unsupported');
    observation.descriptor.channels[0].capabilities[0].support = 'adapter';
    reconciler.reconcile([observation], false);
    return registry.reader.list().find(item => item.descriptor.name === label && item.state.operation === 'unknown');
  }
  const device = observe(ids[0]);
  if (ready) provider.updateState(device.descriptor.identity.runtimeId, { ...device.state, revision: device.state.revision + 1, observedAt: device.state.observedAt + 1,
    connection: 'connected', operation: 'ready', capabilities: [{ id: 'acquisition.sampled-signal', status: 'available' }], channels: device.state.channels.map(channel => ({ ...channel, availability: 'available' })) });
  const runtimeId = device.descriptor.identity.runtimeId, channelId = device.descriptor.channels[0].id;
  const bindings = createTrustedMediaBindings({ registry: registry.reader, reconciler, environment });
  const dispose = () => { bindings.dispose(); registry.admin.dispose(); };
  return { registry, provider, reconciler, environment, media, track, runtimeId, channelId, bindings, observe, dispose,
    set: value => { items = value; }, get requests() { return requests; }, get node() { return node; } };
}

test('selection resolves a discovered runtime to one exact browser endpoint without exposing the ID', async () => {
  const c = fixture(['endpoint-one', 'endpoint-two']); const binding = await c.bindings.bind(c.runtimeId);
  assert.equal(binding.selection.runtimeId, c.runtimeId); assert.equal(JSON.stringify(binding.selection).includes('endpoint-one'), false);
  assert.throws(() => binding.createAdapter({ channelIds: ['unrelated'] }), /do not belong/);
  const adapter = binding.createAdapter({ channelIds: [c.channelId] }); assert.equal(adapter.providerId, 'browser.media');
  assert.deepEqual(adapter.requestedProcessing, { echoCancellation: false, noiseSuppression: false, autoGainControl: false });
  assert.deepEqual(adapter.requestedGraph, { mode: 'standard', warmupMs: 0 });
  assert.deepEqual(binding.createAdapter({ channelIds: [c.channelId], graphMode: 'silent-warmup' }).requestedGraph, { mode: 'silent-warmup', warmupMs: 100 });
  assert.throws(() => binding.createAdapter({ channelIds: [c.channelId], graphMode: 'unknown' }), /graph mode/);
  assert.equal(c.requests, 0); binding.dispose(); assert.throws(() => binding.createAdapter({ channelIds: [c.channelId] }), /stale/); c.dispose();
});

test('automatic mono probes recording constraints and verifies stereo when the browser ignores exact mono', async () => {
  const c = fixture(), binding = await c.bindings.bind(c.runtimeId), requests = [], tracks = [];
  c.media.getUserMedia = async constraints => {
    requests.push(constraints);
    // Model an endpoint that reports mono with browser processing defaults,
    // but stereo when the recording's disabled-processing settings are used.
    const channelCount = constraints.audio.echoCancellation?.ideal === false ? 2 : 1;
    const track = { readyState: 'live', getSettings: () => ({ deviceId: 'endpoint-one', channelCount, echoCancellation: false, noiseSuppression: false, autoGainControl: false }),
      stop() { this.readyState = 'ended'; } };
    tracks.push(track);
    return { getTracks: () => [track], getAudioTracks: () => [track] };
  };
  assert.equal(await binding.probeMonoChannels(), 2);
  assert.deepEqual(requests, [1, 2].map(count => ({ audio: { deviceId: { exact: 'endpoint-one' }, channelCount: { exact: count },
    echoCancellation: { ideal: false }, noiseSuppression: { ideal: false }, autoGainControl: { ideal: false } }, video: false })));
  assert.ok(tracks.every(track => track.readyState === 'ended'));
  binding.dispose(); c.dispose();
});

test('automatic mono verifies stereo after an unsatisfied exact mono constraint', async () => {
  const c = fixture(), binding = await c.bindings.bind(c.runtimeId), requested = [];
  c.media.getUserMedia = async ({ audio }) => {
    requested.push(audio.channelCount.exact);
    if (requested.length === 1) throw Object.assign(new Error('mono unavailable'), { name: 'OverconstrainedError' });
    const track = { readyState: 'live', getSettings: () => ({ deviceId: 'endpoint-one', channelCount: 2 }), stop() { this.readyState = 'ended'; } };
    return { getTracks: () => [track], getAudioTracks: () => [track] };
  };
  assert.equal(await binding.probeMonoChannels(), 2);
  assert.deepEqual(requested, [1, 2]);
  binding.dispose(); c.dispose();
});

test('automatic mono fails closed on cleanup failure without opening a second stream', async () => {
  const c = fixture(), binding = await c.bindings.bind(c.runtimeId); let count = 0;
  c.media.getUserMedia = async () => {
    count++;
    const track = { readyState: 'live', getSettings: () => ({ deviceId: 'endpoint-one', channelCount: 2 }), stop() {} };
    return { getTracks: () => [track], getAudioTracks: () => [track] };
  };
  await assert.rejects(binding.probeMonoChannels(), /cleanup failed/);
  assert.equal(count, 1);
  binding.dispose(); c.dispose();
});

test('default aliases, mismatched or duplicate endpoint IDs and stale runtimes fail closed', async () => {
  const alias = fixture(['default']); await assert.rejects(alias.bindings.bind(alias.runtimeId), /specific browser microphone/); alias.dispose();
  const c = fixture(); await assert.rejects(c.bindings.bind('unknown'), /unavailable/);
  c.set([{ kind: 'audioinput', deviceId: 'different', label: 'Same label' }]); await assert.rejects(c.bindings.bind(c.runtimeId), /stale or unavailable/);
  c.set([{ kind: 'audioinput', deviceId: 'endpoint-one' }, { kind: 'audioinput', deviceId: 'endpoint-one' }]); await assert.rejects(c.bindings.bind(c.runtimeId), /stale or unavailable/);
  assert.equal(c.requests, 0); c.dispose();
});

test('device change, descriptor replacement and removal invalidate selections permanently', async () => {
  for (const cause of ['devicechange', 'descriptor', 'remove']) {
    const c = fixture(), binding = await c.bindings.bind(c.runtimeId);
    let invalidations = 0; binding.subscribeInvalidation(() => { invalidations++; });
    if (cause === 'devicechange') c.media.dispatchEvent(new Event('devicechange'));
    if (cause === 'descriptor') c.observe('endpoint-one', 'Changed label');
    if (cause === 'remove') c.provider.deregisterDevice(c.runtimeId);
    assert.equal(binding.valid, false); assert.equal(invalidations, 1);
    assert.throws(() => binding.subscribeInvalidation(() => {}), /stale/);
    assert.throws(() => binding.createAdapter({ channelIds: [c.channelId] }), /stale/); c.dispose();
  }
});

test('late enumeration cannot revive a disposed or changed selection', async () => {
  for (const cause of ['devicechange', 'dispose']) {
    const c = fixture(); let resolve; c.media.enumerateDevices = () => new Promise(done => { resolve = done; });
    const pending = c.bindings.bind(c.runtimeId);
    if (cause === 'devicechange') c.media.dispatchEvent(new Event('devicechange')); else c.bindings.dispose();
    resolve([{ kind: 'audioinput', deviceId: 'endpoint-one' }]); await assert.rejects(pending, /stale|disposed/); c.dispose();
  }
});

test('bound adapter requires existing per-channel approval and stops sample delivery on device change', async () => {
  const c = fixture(), binding = await c.bindings.bind(c.runtimeId), permissions = createPermissionManager(c.registry.reader), sessions = createSampledSignalSessions(c.registry.reader, permissions);
  const owner = permissions.admin.createSession('trusted fixture'), principal = permissions.admin.createPrincipal(owner, 'test editor');
  const configuration = { sampleRate: 8000, channelIds: [c.channelId], unit: 'normalized', mode: 'finite', maxFrames: 1000, encoding: 'float32' };
  const adapter = binding.createAdapter({ channelIds: [c.channelId] });
  const open = onSamples => sessions.open({ principal, runtimeId: c.runtimeId, configuration, adapter, onSamples });
  assert.throws(() => open(() => {}), /authorization denied/); assert.equal(c.requests, 0);
  const op = { target: 'device', runtimeId: c.runtimeId, channelId: c.channelId, capability: 'acquisition.sampled-signal', operation: 'acquisition', accessMode: 'read' };
  permissions.admin.decide(permissions.consumer.request(principal, op), 'granted');
  let delivered = 0; const session = open(() => { delivered++; }); await session.start(); assert.equal(c.requests, 1);
  assert.equal(adapter.status.mediaSettings.deviceId, undefined);
  const late = c.node.port.onmessage; late({ data: { type: 'batch', sequence: 0, startFrame: 0, channels: [Float32Array.of(.5)] } });
  c.media.dispatchEvent(new Event('devicechange')); late({ data: { type: 'batch', sequence: 1, startFrame: 1, channels: [Float32Array.of(.5)] } });
  await session.closed; assert.equal(delivered, 1); assert.equal(session.state, 'faulted'); assert.equal(c.track.stops, 1); assert.throws(() => session.takeResult(), /unavailable/);
  sessions.dispose(); permissions.dispose(); c.dispose();
});

test('workspace-facing service does not expose the trusted binding function', () => {
  const c = fixture(), service = createApplicationDeviceService(c.environment);
  assert.equal(typeof service.trusted.bindMicrophone, 'function'); assert.equal('bindMicrophone' in service.consumer, false);
  service.dispose(); c.dispose();
});

test('a reappearing endpoint receives a new runtime identity and never revives the old selection', async () => {
  const c = fixture(['endpoint-one'], false), old = await c.bindings.bind(c.runtimeId); c.reconciler.reconcile([], true);
  const replacement = c.observe('endpoint-one'); assert.notEqual(replacement.descriptor.identity.runtimeId, c.runtimeId);
  assert.equal(old.valid, false); await assert.rejects(c.bindings.bind(c.runtimeId), /unavailable/);
  const next = await c.bindings.bind(replacement.descriptor.identity.runtimeId); assert.equal(next.valid, true); c.dispose();
});

test('device loss while browser capture is pending stops a late stream without delivering samples', async () => {
  const c = fixture(), binding = await c.bindings.bind(c.runtimeId), permissions = createPermissionManager(c.registry.reader), sessions = createSampledSignalSessions(c.registry.reader, permissions);
  const owner = permissions.admin.createSession('fixture'), principal = permissions.admin.createPrincipal(owner, 'editor');
  const configuration = { sampleRate: 8000, channelIds: [c.channelId], unit: 'normalized', mode: 'finite', maxFrames: 1000, encoding: 'float32' };
  const operation = { target: 'device', runtimeId: c.runtimeId, channelId: c.channelId, capability: 'acquisition.sampled-signal', operation: 'acquisition', accessMode: 'read' };
  permissions.admin.decide(permissions.consumer.request(principal, operation), 'granted');
  let resolve, delivered = 0; c.media.getUserMedia = () => new Promise(done => { resolve = done; });
  const adapter = binding.createAdapter({ channelIds: [c.channelId] });
  const session = sessions.open({ principal, runtimeId: c.runtimeId, configuration, adapter, onSamples() { delivered++; } });
  const starting = session.start(); while (!resolve) await new Promise(done => setImmediate(done));
  c.media.dispatchEvent(new Event('devicechange')); resolve({ getTracks: () => [c.track], getAudioTracks: () => [c.track] });
  await starting; await session.closed; assert.equal(session.state, 'faulted'); assert.equal(c.track.stops, 1); assert.equal(delivered, 0);
  assert.throws(() => session.takeResult(), /unavailable/); sessions.dispose(); permissions.dispose(); c.dispose();
});
