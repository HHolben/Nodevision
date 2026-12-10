// Nodevision/ApplicationSystem/public/DeviceManagement/TrustedAcquisitionReview.test.mjs
// This module tests trusted one-use acquisition reviews against the real registry and permission manager without hardware.

import test from 'node:test';
import assert from 'node:assert/strict';
import { createDeviceRegistry } from './DeviceRegistry.mjs';
import { createPermissionManager } from './PermissionManager.mjs';
import { createSampledSignalSessions } from './SampledSignalSessions.mjs';
import { createTrustedAcquisitionReviews } from './TrustedAcquisitionReview.mjs';
import { fixtureProvider, fixtureRecord } from './RegistryFixtures.mjs';

function fixture(count = 2) {
  const registry = createDeviceRegistry(), provider = fixtureProvider(registry).handle, fixture = fixtureRecord(0);
  fixture.descriptor.channels = Array.from({ length: count }, (_, i) => ({ ...fixture.descriptor.channels[0], id: `ch-${i}`, unit: 'normalized' }));
  fixture.state.connection = 'connected'; fixture.state.operation = 'ready'; fixture.state.capabilities = [{ id: 'acquisition.sampled-signal', status: 'available' }];
  fixture.state.channels = fixture.descriptor.channels.map(channel => ({ id: channel.id, availability: 'available' }));
  const runtimeId = provider.registerDevice('fixture-adapter', fixture.descriptor, fixture.state).runtimeId;
  const device = registry.reader.get(runtimeId), channelIds = device.descriptor.channels.map(channel => channel.id);
  const permissions = createPermissionManager(registry.reader), sessions = createSampledSignalSessions(registry.reader, permissions);
  const reviews = createTrustedAcquisitionReviews({ registry: registry.reader, permissions, acquisitions: sessions });
  const owner = permissions.admin.createSession('editor owner'), principal = permissions.admin.createPrincipal(owner, 'Editor instance');
  const configuration = { sampleRate: 1000, channelIds, unit: 'normalized', mode: 'finite', maxFrames: 500, encoding: 'float32' };
  let callbacks, stops = 0;
  const adapter = { providerId: 'fixture.provider', adapterId: 'fixture-adapter', validate() {}, async start(args) { callbacks = args; return { stop() { stops++; } }; } };
  const prepare = extra => reviews.prepare({ principal, runtimeId, configuration, adapter, ...extra });
  const emit = () => callbacks.onBatch({ sequence: 0, startFrame: 0, sampleRate: 1000, unit: 'normalized', encoding: 'float32', channelIds, channels: channelIds.map(() => Float32Array.of(.25)) });
  const op = channelId => ({ target: 'device', runtimeId, channelId, capability: 'acquisition.sampled-signal', operation: 'acquisition', accessMode: 'read' });
  const dispose = () => { reviews.dispose(); sessions.dispose(); permissions.dispose(); registry.admin.dispose(); };
  return { registry, provider, device, permissions, reviews, sessions, principal, owner, runtimeId, configuration, adapter, prepare, emit, op, dispose, get stops() { return stops; } };
}

test('approval displays real scope, allows one session, and rejects wider rate or duration', async () => {
  const c = fixture(), delivered = [], review = c.prepare({ onSamples: batch => delivered.push(batch) });
  assert.deepEqual(review.description.channels, c.configuration.channelIds); assert.equal(review.description.consumer, 'Editor instance');
  assert.equal(review.description.sampleRate, 1000); assert.equal(review.description.durationSeconds, .5); assert.equal(review.description.lifetime, 'once');
  assert.equal(c.permissions.consumer.evaluate(c.principal, c.op(c.configuration.channelIds[0]), { rate: 1000, duration: .5, mode: 'finite', access: 'exclusive' }).status, 'denied');
  const session = review.decide('approve'); assert.equal(review.state, 'approved');
  for (const channel of c.configuration.channelIds) {
    assert.equal(c.permissions.consumer.evaluate(c.principal, c.op(channel), { rate: 1001, duration: .5, mode: 'finite', access: 'exclusive' }).status, 'denied');
    assert.equal(c.permissions.consumer.evaluate(c.principal, c.op(channel), { rate: 1000, duration: .51, mode: 'finite', access: 'exclusive' }).status, 'denied');
  }
  assert.throws(() => review.decide('approve'), /not pending/); await session.start(); c.emit(); assert.equal(delivered.length, 1);
  assert.equal(review.revoke(), true); await session.closed; assert.equal(c.stops, 1); assert.throws(() => session.takeResult(), /unavailable/);
  assert.equal(review.revoke(), false); c.dispose();
});

test('denial, cancellation, invalid decisions and replay never create a session', () => {
  const c = fixture(); const cancelled = c.prepare(); assert.throws(() => cancelled.decide('maybe'), /Explicit/);
  assert.equal(cancelled.cancel(), true); assert.equal(cancelled.cancel(), false); assert.throws(() => cancelled.decide('approve'), /not pending/);
  const denied = c.prepare(); assert.equal(denied.decide('deny'), null); assert.equal(denied.state, 'denied'); assert.throws(() => denied.decide('approve'), /not pending/);
  assert.equal(c.permissions.consumer.evaluate(c.principal, c.op(c.configuration.channelIds[0]), { rate: 1000, duration: .5, mode: 'finite', access: 'exclusive' }).status, 'denied'); c.dispose();
});

test('principal disposal, device removal, readiness changes, descriptor replacement and shutdown reject stale reviews', () => {
  for (const cause of ['principal', 'remove', 'busy', 'descriptor', 'shutdown']) {
    const c = fixture(), review = c.prepare();
    if (cause === 'principal') c.permissions.admin.disposePrincipal(c.principal);
    if (cause === 'remove') c.provider.deregisterDevice(c.runtimeId);
    if (cause === 'busy') c.provider.updateState(c.runtimeId, { ...c.device.state, revision: c.device.state.revision + 1, observedAt: c.device.state.observedAt + 1, operation: 'busy' });
    if (cause === 'descriptor') c.provider.replaceDescriptor(c.runtimeId, { ...c.device.descriptor, name: 'Changed device' }, c.device.descriptorRevision + 1);
    if (cause === 'shutdown') c.reviews.dispose();
    assert.throws(() => review.decide('approve'), /stale|not pending/); assert.notEqual(review.state, 'approved'); c.dispose();
  }
});

test('unissued and disposed principals cannot prepare acquisition reviews', () => {
  const c = fixture(); assert.throws(() => c.prepare({ principal: {} }), /invalid principal/);
  c.permissions.admin.disposePrincipal(c.principal); assert.throws(() => c.prepare(), /invalid principal/); c.dispose();
});

test('failed session creation revokes already granted rules', () => {
  const c = fixture(), reviews = createTrustedAcquisitionReviews({ registry: c.registry.reader, permissions: c.permissions, acquisitions: { open() { throw new Error('session unavailable'); } } });
  const review = reviews.prepare({ principal: c.principal, runtimeId: c.runtimeId, configuration: c.configuration, adapter: c.adapter });
  assert.throws(() => review.decide('approve'), /session unavailable/); assert.equal(review.state, 'failed');
  assert.equal(c.permissions.consumer.evaluate(c.principal, c.op(c.configuration.channelIds[0]), { rate: 1000, duration: .5, mode: 'finite', access: 'exclusive' }).status, 'denied'); reviews.dispose(); c.dispose();
});

test('mismatched adapters are rejected before a review or grant is created', () => {
  const c = fixture();
  assert.throws(() => c.prepare({ adapter: { providerId: 'wrong', adapterId: 'wrong', validate() {}, start() {} } }), /adapter/);
  assert.equal(c.permissions.admin.inspect().length, 0); c.dispose();
});

test('review describes an explicitly selected microphone graph warmup', () => {
  const c = fixture(), adapter = { ...c.adapter, requestedGraph: { mode: 'silent-warmup', warmupMs: 100 } };
  const review = c.prepare({ adapter });
  assert.deepEqual(review.description.graph, { mode: 'silent-warmup', warmupMs: 100 }); assert.equal(Object.isFrozen(review.description.graph), true);
  review.cancel(); c.dispose();
});

test('adapter validation and start do not run while the acquisition is unapproved', () => {
  const c = fixture(); let validations = 0, starts = 0;
  const adapter = { providerId: 'fixture.provider', adapterId: 'fixture-adapter', validate() { validations++; }, start() { starts++; } };
  const review = c.prepare({ adapter });
  assert.throws(() => c.sessions.open({ principal: c.principal, runtimeId: c.runtimeId, configuration: c.configuration, adapter }), /authorization denied/);
  assert.equal(validations, 0); assert.equal(starts, 0); review.cancel(); c.dispose();
});

test('pre-existing acquisition grants cannot be mistaken for the reviewed one-use approval', () => {
  const c = fixture(1), operation = c.op(c.configuration.channelIds[0]);
  c.permissions.admin.decide(c.permissions.consumer.request(c.principal, operation), 'granted');
  const review = c.prepare(); assert.throws(() => review.decide('approve'), /Existing acquisition grants/);
  assert.equal(review.state, 'invalidated'); c.dispose();
});

test('completed one-use approvals do not constrain a later separately approved acquisition', async () => {
  const c = fixture(1), first = c.prepare(), session = first.decide('approve');
  await session.start(); c.emit(); await session.stop(); first.dispose();
  const second = c.prepare({ configuration: { ...c.configuration, sampleRate: 2000 } });
  const next = second.decide('approve'); assert.equal(await next.start(), 'active'); await next.stop(); second.dispose(); c.dispose();
});

test('an approved session cancelled before start revokes its unconsumed grant', async () => {
  const c = fixture(1), review = c.prepare(), session = review.decide('approve'); await session.cancel(); review.dispose();
  const evaluation = c.permissions.consumer.evaluate(c.principal, c.op(c.configuration.channelIds[0]), { rate: 1000, duration: .5, mode: 'finite', access: 'exclusive' });
  assert.equal(evaluation.status, 'denied'); c.dispose();
});
