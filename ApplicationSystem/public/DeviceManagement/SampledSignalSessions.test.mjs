// Nodevision/ApplicationSystem/public/DeviceManagement/SampledSignalSessions.test.mjs
// This module tests trusted sampled-signal sessions, scoped permission enforcement, lifecycle cleanup, and simulated WAV recording without hardware.

import test from 'node:test';
import assert from 'node:assert/strict';
import { createDeviceRegistry } from './DeviceRegistry.mjs';
import { createPermissionManager } from './PermissionManager.mjs';
import { createSampledSignalSessions } from './SampledSignalSessions.mjs';
import { createSimulatedSampledSignalAdapter } from './SimulatedSampledSignalAdapter.mjs';
import { fixtureProvider, fixtureRecord } from './RegistryFixtures.mjs';
import { encodeSampledSignal } from '../PanelInstances/Common/Waveform/Wav/EncodeSampledSignal.mjs';
import { decodeWav } from '../PanelInstances/Common/Waveform/Wav/DecodeWav.mjs';
import { channelRaw } from '../PanelInstances/Common/Waveform/Channel.mjs';
import { createRecordingHistory } from '../PanelInstances/Common/Waveform/Wav/RecordingHistory.mjs';

function setup(count = 1) {
  const registry = createDeviceRegistry(), provider = fixtureProvider(registry).handle, fixture = fixtureRecord(0);
  fixture.descriptor.origin = 'simulated'; fixture.descriptor.name = 'Simulated input';
  fixture.descriptor.channels = Array.from({ length: count }, (_, i) => ({ ...fixture.descriptor.channels[0], id: `channel-${i}`, unit: 'normalized' }));
  fixture.state.connection = 'connected'; fixture.state.operation = 'ready';
  fixture.state.capabilities = [{ id: 'acquisition.sampled-signal', status: 'available' }];
  fixture.state.channels = fixture.descriptor.channels.map(channel => ({ id: channel.id, availability: 'available' }));
  const device = provider.registerDevice('fixture-adapter', fixture.descriptor, fixture.state).runtimeId;
  let now = 1000;
  const permissions = createPermissionManager(registry.reader, () => now), sessions = createSampledSignalSessions(registry.reader, permissions);
  const owner = permissions.admin.createSession('test'), principal = permissions.admin.createPrincipal(owner, 'test consumer');
  const configuration = { sampleRate: 1000, channelIds: fixture.state.channels.map(channel => channel.id), unit: 'normalized', mode: 'finite', maxFrames: 1000, encoding: 'float32' };
  const operation = channelId => ({ target: 'device', runtimeId: device, channelId, capability: 'acquisition.sampled-signal', operation: 'acquisition', accessMode: 'read' });
  function grant(channelId, options = {}) { return permissions.admin.decide(permissions.consumer.request(principal, operation(channelId), options), 'granted').ruleId; }
  function open(adapter, extra = {}) { return sessions.open({ principal, runtimeId: device, configuration, adapter, ...extra }); }
  function dispose() { sessions.dispose(); permissions.dispose(); registry.admin.dispose(); }
  return { registry, provider, device, permissions, sessions, principal, owner, configuration, grant, open, dispose, setTime: value => { now = value; } };
}
function simulated(count = 1, batchSize = 100) {
  const shapes = ['sine', 'square', 'silence', 'constant'];
  return createSimulatedSampledSignalAdapter({ providerId: 'fixture.provider', adapterId: 'fixture-adapter', batchSize,
    signals: Array.from({ length: count }, (_, i) => ({ shape: shapes[i % 4], frequency: 10, amplitude: .5, offset: .25 })) });
}
function controlled() {
  let callbacks, stops = 0;
  return { providerId: 'fixture.provider', adapterId: 'fixture-adapter', validate() {},
    async start(args) { callbacks = args; return { stop() { stops++; } }; },
    emit(batch) { callbacks.onBatch(batch); }, fail(error) { callbacks.onError(error); }, complete() { callbacks.onComplete(); },
    get stops() { return stops; } };
}
function batch(c, sequence = 0, startFrame = 0, samples = Float32Array.of(.5)) {
  return { sequence, startFrame, sampleRate: 1000, channelIds: c.configuration.channelIds, unit: 'normalized', encoding: 'float32', channels: [samples] };
}

test('default denial, rate limits, capability checks, busy ownership, and invalid transitions', async () => {
  const c = setup(), adapter = simulated();
  assert.throws(() => c.open(adapter), /authorization denied/);
  c.grant('channel-0', { constraints: { maxRate: 900 } });
  assert.throws(() => c.open(adapter), /authorization denied/);
  c.dispose();
  const d = setup(); d.grant('channel-0');
  const session = d.open(simulated()); assert.throws(() => d.open(simulated()), /busy/);
  assert.equal(await session.start(), 'active'); await assert.rejects(session.start(), /cannot be started/);
  await session.cancel(); await session.cancel(); assert.equal(session.state, 'cancelled'); assert.throws(() => session.takeResult(), /unavailable/);
  const other = d.open(simulated()); await other.stop(); assert.equal(other.state, 'cancelled'); d.dispose();
});

test('simulated multichannel acquisition flows through recording edits and WAV encoding', async () => {
  const c = setup(4), updates = [];
  for (const id of c.configuration.channelIds) c.grant(id);
  const session = c.open(simulated(4), { onUpdate: value => updates.push(value.frames) });
  await session.start(); await session.closed;
  assert.equal(session.state, 'completed'); assert.equal(session.reason, 'Acquisition capacity reached'); assert.ok(updates.some(value => value > 0 && value < 1000));
  const signal = session.takeResult(); assert.equal(signal.frames, 1000); assert.equal(signal.frames / signal.sampleRate, 1);
  assert.ok(Math.abs(signal.channels[0][25] - .75) < 1e-6); assert.equal(signal.channels[1][0], .75); assert.equal(signal.channels[1][50], -.25);
  const wav = decodeWav(encodeSampledSignal(signal));
  assert.equal(wav.channels.length, 4); assert.equal(channelRaw(wav.channels[2], 0), 0); assert.equal(channelRaw(wav.channels[3], 0), 8192);
  const history = createRecordingHistory({ sampleRate: 1000, channels: [new Float64Array(1200)] });
  history.commit(signal, { startFrame: 100, mapping: [{ source: 0, destination: 0 }] });
  assert.equal(history.undo(), true); assert.equal(history.redo(), true);
  history.commit(signal, { mode: 'append', mapping: [{ source: 2, destination: 0 }] });
  assert.equal(history.snapshot().channels[0].length, 2200); assert.equal(history.undo(), true); assert.equal(history.redo(), true);
  history.dispose(); c.dispose();
});

test('simulated acquisitions preserve configured sample rates and stopping retains the acquired portion', async () => {
  for (const rate of [8000, 48000]) {
    const c = setup(); c.configuration.sampleRate = rate; c.configuration.maxFrames = rate / 10; c.grant('channel-0');
    const session = c.open(simulated(1, 1000)); await session.start(); await session.closed;
    const result = session.takeResult(); assert.equal(result.sampleRate, rate); assert.equal(result.frames / result.sampleRate, .1); c.dispose();
  }
  const c = setup(); c.grant('channel-0'); const adapter = controlled(), session = c.open(adapter);
  await session.start(); adapter.emit(batch(c)); await session.stop(); await session.stop();
  assert.equal(session.state, 'completed'); assert.equal(session.takeResult().frames, 1); assert.equal(adapter.stops, 1); c.dispose();
});

test('malformed and oversized batches fault with authorized partial recovery', async () => {
  for (const invalid of ['sequence', 'gap', 'overflow', 'nan', 'dropped', 'rate', 'calibration']) {
    const c = setup(); c.grant('channel-0'); const adapter = controlled(), session = c.open(adapter); await session.start();
    adapter.emit(batch(c));
    const next = batch(c, invalid === 'sequence' ? 3 : 1, invalid === 'gap' ? 2 : 1, invalid === 'overflow' ? new Float32Array(1000) : Float32Array.of(invalid === 'nan' ? NaN : .2));
    if (invalid === 'dropped') next.droppedSamples = 1;
    if (invalid === 'rate') next.sampleRate = 2;
    if (invalid === 'calibration') next.calibration = { multiplier: 2 };
    adapter.emit(next); await session.closed;
    assert.equal(session.state, 'faulted'); assert.equal(session.takeResult().frames, 1); assert.equal(adapter.stops, 1); c.dispose();
  }
});

test('expiry without incoming samples and service shutdown abort active sessions', async () => {
  const c = setup(); c.grant('channel-0', { duration: 'until', expiresAt: 1010 });
  const adapter = controlled(), session = c.open(adapter); await session.start(); c.setTime(1010);
  await session.closed; assert.equal(session.state, 'faulted'); assert.equal(adapter.stops, 1); c.dispose();
  const d = setup(); d.grant('channel-0'); const otherAdapter = controlled(), other = d.open(otherAdapter); await other.start();
  d.sessions.dispose(); await other.closed; assert.equal(other.state, 'disposed'); assert.equal(otherAdapter.stops, 1); d.dispose();
});

test('adapter failure preserves authorized partial data and ignores late batches', async () => {
  const c = setup(); c.grant('channel-0'); const adapter = controlled(), session = c.open(adapter); await session.start();
  adapter.emit(batch(c)); adapter.fail(new Error('simulated failure')); adapter.emit(batch(c, 1, 1)); await session.closed;
  assert.equal(session.reason, 'simulated failure'); assert.equal(session.takeResult().frames, 1); assert.equal(adapter.stops, 1); c.dispose();
});

test('incremental samples are copied and stop being delivered immediately after revocation', async () => {
  const c = setup(), id = c.grant('channel-0'), adapter = controlled(), delivered = [];
  const session = c.open(adapter, { onSamples(block) { delivered.push(block); block.channels[0][0] = 99; } });
  await session.start(); adapter.emit(batch(c)); c.permissions.admin.revoke(id); adapter.emit(batch(c, 1, 1)); await session.closed;
  assert.equal(delivered.length, 1); assert.equal(session.state, 'faulted'); assert.throws(() => session.takeResult(), /unavailable/); c.dispose();
  const d = setup(); d.grant('channel-0'); const secondAdapter = controlled();
  const second = d.open(secondAdapter, { onSamples(block) { block.channels[0][0] = 99; } });
  await second.start(); secondAdapter.emit(batch(d)); await second.stop(); assert.equal(second.takeResult().channels[0][0], .5); d.dispose();
});

test('a consumer cannot alter a pending delivered batch through an adapter alias', async () => {
  const c = setup(); c.grant('channel-0'); const adapter = controlled(), original = Float32Array.of(.5); let observed;
  const session = c.open(adapter, { onUpdate(update) { if (update.frames) original[0] = .9; }, onSamples(block) { observed = block.channels[0][0]; } });
  await session.start(); adapter.emit(batch(c, 0, 0, original)); await session.stop();
  assert.equal(observed, .5); assert.equal(session.takeResult().channels[0][0], .5); c.dispose();
});

test('revocation, expiry, principal disposal and device removal prevent further samples and release adapters', async () => {
  for (const cause of ['revoke', 'expire', 'principal', 'device']) {
    const c = setup(), id = c.grant('channel-0', cause === 'expire' ? { duration: 'until', expiresAt: 1010 } : {});
    const adapter = controlled(), session = c.open(adapter); await session.start(); adapter.emit(batch(c));
    if (cause === 'revoke') c.permissions.admin.revoke(id);
    if (cause === 'expire') c.setTime(1010);
    if (cause === 'principal') c.permissions.admin.disposePrincipal(c.principal);
    if (cause === 'device') c.provider.deregisterDevice(c.device);
    adapter.emit(batch(c, 1, 1)); await session.closed;
    assert.equal(session.state, 'faulted'); assert.match(session.reason, cause === 'device' ? /RUNTIME_UNAVAILABLE/ : /AUTHORIZATION_INVALIDATION/); assert.throws(() => session.takeResult(), /unavailable/); assert.equal(adapter.stops, 1); c.dispose();
  }
});

test('late adapter initialization is aborted and eventually cleaned after cancellation', async () => {
  const c = setup(); c.grant('channel-0'); let resolve, stopped = 0, callbacks;
  const adapter = { providerId: 'fixture.provider', adapterId: 'fixture-adapter', validate() {}, start(args) { callbacks = args; return new Promise(done => { resolve = done; }); } };
  const session = c.open(adapter), starting = session.start(), closing = session.cancel();
  assert.equal(callbacks.signal.aborted, true); callbacks.onBatch(batch(c));
  resolve({ stop() { stopped++; } }); await starting; await closing;
  assert.equal(session.state, 'cancelled'); assert.equal(stopped, 1); assert.throws(() => session.takeResult(), /unavailable/); c.dispose();
});

test('revocation during the starting notification prevents adapter activation', async () => {
  const c = setup(), id = c.grant('channel-0'); let starts = 0;
  const adapter = { providerId: 'fixture.provider', adapterId: 'fixture-adapter', validate() {}, start() { starts++; return { stop() {} }; } };
  const session = c.open(adapter, { onUpdate(update) { if (update.state === 'starting') c.permissions.admin.revoke(id); } });
  assert.equal(await session.start(), 'faulted'); await session.closed;
  assert.equal(starts, 0); c.dispose();
});

test('one-use grants are consumed atomically for all channels', async () => {
  const c = setup(2); for (const id of c.configuration.channelIds) c.grant(id, { duration: 'once' });
  const session = c.open(simulated(2)); await session.start(); await session.closed;
  assert.equal(session.takeResult().frames, 1000); assert.throws(() => c.open(simulated(2)), /authorization denied/); c.dispose();
});

test('a denied multi-channel authorization does not consume an unrelated one-use grant', () => {
  const c = setup(2); c.grant('channel-0', { duration: 'once' });
  const op = channelId => ({ target: 'device', runtimeId: c.device, channelId, capability: 'acquisition.sampled-signal', operation: 'acquisition', accessMode: 'read' });
  const result = c.permissions.admin.authorizeMany(c.principal, [op('channel-0'), op('channel-1')]);
  assert.equal(result.status, 'denied'); assert.equal(c.permissions.consumer.evaluate(c.principal, op('channel-0')).status, 'granted'); c.dispose();
});
