// Nodevision/ApplicationSystem/public/DeviceManagement/PermissionManager.test.mjs
// This module verifies opaque principal authority, permission policy, revocation, and operation gates using hardware-free devices.

import test from 'node:test';
import assert from 'node:assert/strict';
import { createDeviceRegistry } from './DeviceRegistry.mjs';
import { createPermissionManager } from './PermissionManager.mjs';
import { runProtectedOperation } from './ProtectedOperation.mjs';
import { fixtureProvider, registerFixture } from './RegistryFixtures.mjs';

function setup() {
  const registry = createDeviceRegistry(); const provider = fixtureProvider(registry).handle;
  const device = registerFixture(provider, 0).runtimeId;
  let now = 1000; const manager = createPermissionManager(registry.reader, () => now);
  const session = manager.admin.createSession('test session');
  const principal = manager.admin.createPrincipal(session, 'editor');
  const operation = { target: 'device', runtimeId: device, channelId: 'audio', capability: 'acquisition.sampled-signal', operation: 'acquisition', accessMode: 'read' };
  return { registry, provider, device, manager, session, principal, operation, setTime(value) { now = value; } };
}

function grant(context, operation = context.operation, options = {}) {
  const id = context.manager.consumer.request(context.principal, operation, options);
  return context.manager.admin.decide(id, 'granted').ruleId;
}

test('opaque handles, default denial, specific scope and immutable request data', async () => {
  const c = setup();
  assert.equal(c.manager.consumer.evaluate({}, c.operation).status, 'denied');
  assert.equal(c.manager.consumer.evaluate(c.principal, c.operation).status, 'denied');
  const other = c.manager.admin.createPrincipal(c.session, 'editor');
  const request = c.manager.consumer.request(c.principal, c.operation, { constraints: { maxRate: 100 } });
  c.operation.accessMode = 'write'; c.manager.admin.decide(request, 'granted');
  assert.equal(c.manager.consumer.evaluate(c.principal, c.operation, { rate: 10 }).status, 'denied');
  c.operation.accessMode = 'read';
  assert.equal(c.manager.consumer.evaluate(other, c.operation, { rate: 10 }).status, 'denied');
  assert.equal(c.manager.consumer.evaluate(c.principal, c.operation, { rate: 101 }).status, 'denied');
  assert.equal(c.manager.consumer.evaluate(c.principal, c.operation, { rate: 10 }).status, 'granted');
  let calls = 0;
  assert.equal((await runProtectedOperation(c.manager.admin, other, c.operation, { rate: 10 }, () => calls++)).status, 'denied');
  assert.equal(calls, 0);
  assert.throws(() => c.manager.consumer.request(c.principal, c.operation, { constraints: { dangerousUnknown: 1 } }), /unsupported constraint/);
  c.manager.dispose(); c.registry.admin.dispose();
});

test('once, expiration, revocation, device removal and principal disposal invalidate authorization', async () => {
  const c = setup(); grant(c, c.operation, { duration: 'once' });
  assert.equal((await runProtectedOperation(c.manager.admin, c.principal, c.operation, {}, () => 42)).status, 'completed');
  assert.equal(c.manager.consumer.evaluate(c.principal, c.operation).status, 'denied');
  const id = grant(c, c.operation, { duration: 'until', expiresAt: 1100 });
  c.setTime(1100); assert.equal(c.manager.consumer.evaluate(c.principal, c.operation).status, 'denied');
  c.manager.admin.revoke(id);
  assert.equal(c.manager.consumer.evaluate(c.principal, c.operation).status, 'denied');
  c.manager.admin.clearRestriction(id);
  grant(c);
  c.provider.deregisterDevice(c.device);
  assert.equal(c.manager.consumer.evaluate(c.principal, c.operation).status, 'denied');
  c.manager.admin.disposePrincipal(c.principal);
  assert.throws(() => c.manager.consumer.request(c.principal, c.operation), /principal/);
  c.manager.dispose(); c.manager.dispose(); c.registry.admin.dispose();
});

test('denials and narrower constraints override broad grants', () => {
  const c = setup(); const broad = { ...c.operation }; delete broad.channelId;
  grant(c, broad);
  grant(c, c.operation, { constraints: { maxRate: 5 } });
  assert.equal(c.manager.consumer.evaluate(c.principal, c.operation, { rate: 6 }).status, 'denied');
  assert.equal(c.manager.consumer.evaluate(c.principal, c.operation, { rate: 4 }).status, 'granted');
  const req = c.manager.consumer.request(c.principal, c.operation); c.manager.admin.decide(req, 'denied');
  assert.equal(c.manager.consumer.evaluate(c.principal, c.operation, { rate: 4 }).status, 'denied');
  c.manager.dispose(); c.registry.admin.dispose();
});

test('revocation during asynchronous work discards its result and prevents reuse', async () => {
  const c = setup(); const id = grant(c); let finish;
  const pending = runProtectedOperation(c.manager.admin, c.principal, c.operation, {}, () => new Promise(resolve => { finish = resolve; }));
  c.manager.admin.revoke(id); finish('result');
  assert.equal((await pending).status, 'invalidated');
  assert.equal(c.manager.consumer.evaluate(c.principal, c.operation).status, 'denied');
  assert.equal(c.manager.admin.isCurrent({ status: 'granted', ticket: {} }), false);
  c.manager.dispose(); c.registry.admin.dispose();
});

test('virtual instances, reappearance, descriptor changes and composites do not inherit authorization', () => {
  const c = setup();
  const first = registerFixture(c.provider, 8).runtimeId;
  const raw = registerFixture(c.provider, 9).runtimeId;
  const knob = { target: 'device', runtimeId: first, channelId: 'value', capability: 'acquisition.scalar', operation: 'acquisition', accessMode: 'read' };
  grant(c, knob);
  const unrelated = { ...knob, runtimeId: raw, channelId: 'on', capability: 'transmission.discrete', operation: 'transmission', accessMode: 'write' };
  assert.equal(c.manager.consumer.evaluate(c.principal, unrelated).status, 'denied');
  const descriptor = JSON.parse(JSON.stringify(c.registry.reader.get(first).descriptor));
  descriptor.composition = { components: [{ runtimeId: raw }] };
  c.provider.replaceDescriptor(first, descriptor, 2);
  assert.equal(c.manager.consumer.evaluate(c.principal, knob).status, 'denied');
  assert.throws(() => c.manager.consumer.request(c.principal, knob), /composite operations/);
  c.manager.dispose(); c.registry.admin.dispose();
});

test('permission events are detached, listener exceptions isolated, session disposal invalidates pending work', () => {
  const c = setup(); const observed = [];
  c.manager.admin.subscribe(event => { event.type = 'changed'; throw Error('listener'); });
  const unsubscribe = c.manager.admin.subscribe(event => observed.push(event.type));
  const request = c.manager.consumer.request(c.principal, c.operation);
  assert.equal(observed[0], 'permission.requested');
  c.manager.admin.disposeSession(c.session);
  assert.throws(() => c.manager.admin.decide(request, 'granted'), /not pending/);
  assert.ok(observed.includes('principal.disposed'));
  unsubscribe(); c.manager.dispose(); c.registry.admin.dispose();
});

test('a broad channel grant cannot execute without identifying the actual channel', () => {
  const c = setup(); const broad = { ...c.operation }; delete broad.channelId;
  grant(c, broad);
  assert.equal(c.manager.consumer.evaluate(c.principal, broad).status, 'denied');
  assert.equal(c.manager.consumer.evaluate(c.principal, c.operation).status, 'granted');
  c.manager.dispose(); c.registry.admin.dispose();
});

test('bounded amplitude and shared access constraints reject missing and unsafe parameters', () => {
  const c = setup();
  grant(c, c.operation, { constraints: { minimum: -1, maximum: 1, maxAmplitude: 0.5, access: 'shared' } });
  assert.equal(c.manager.consumer.evaluate(c.principal, c.operation, { value: 0.3, amplitude: 0.4, access: 'shared' }).status, 'granted');
  assert.equal(c.manager.consumer.evaluate(c.principal, c.operation, { value: 0.3, amplitude: 0.8, access: 'shared' }).status, 'denied');
  assert.equal(c.manager.consumer.evaluate(c.principal, c.operation, { value: 0.3, amplitude: 0.2, access: 'exclusive' }).status, 'denied');
  c.manager.dispose(); c.registry.admin.dispose();
});

test('requests are inspectable only by trusted administration and provider removal invalidates grants', () => {
  const c = setup();
  const id = c.manager.consumer.request(c.principal, c.operation, { reason: 'Measure voltage' });
  const detail = c.manager.admin.inspectRequest(id);
  assert.equal(detail.reason, 'Measure voltage'); detail.scope.capability = 'command.execute';
  const rule = c.manager.admin.decide(id, 'granted').ruleId;
  assert.equal(c.manager.consumer.evaluate(c.principal, c.operation).status, 'granted');
  c.provider.deregister();
  assert.equal(c.manager.consumer.evaluate(c.principal, c.operation).status, 'denied');
  assert.equal(c.manager.admin.inspect().find(item => item.id === rule).status, 'revoked');
  c.manager.dispose(); c.registry.admin.dispose();
});

test('re-registering a virtual instance does not transfer grants', () => {
  const c = setup(); const original = registerFixture(c.provider, 8).runtimeId;
  const operation = { target: 'device', runtimeId: original, channelId: 'value', capability: 'acquisition.scalar', operation: 'acquisition', accessMode: 'read' };
  grant(c, operation); c.provider.deregisterDevice(original);
  const replacement = registerFixture(c.provider, 8).runtimeId;
  assert.notEqual(original, replacement);
  assert.equal(c.manager.consumer.evaluate(c.principal, { ...operation, runtimeId: replacement }).status, 'denied');
  c.manager.dispose(); c.registry.admin.dispose();
});

test('approval cannot replay or survive descriptor replacement, disappearance, or expiry', () => {
  const c = setup();
  const replaced = c.manager.consumer.request(c.principal, c.operation);
  const descriptor = JSON.parse(JSON.stringify(c.registry.reader.get(c.device).descriptor));
  descriptor.name = 'Changed'; c.provider.replaceDescriptor(c.device, descriptor, 2);
  assert.throws(() => c.manager.admin.decide(replaced, 'granted'), /not pending/);
  const disappearing = c.manager.consumer.request(c.principal, c.operation);
  const state = JSON.parse(JSON.stringify(c.registry.reader.get(c.device).state));
  state.revision++; state.observedAt++; state.availability = 'unavailable';
  c.provider.updateState(c.device, state);
  assert.throws(() => c.manager.admin.decide(disappearing, 'granted'), /not pending/);
  c.manager.dispose(); c.registry.admin.dispose();
  const d = setup();
  const expiring = d.manager.consumer.request(d.principal, d.operation, { duration: 'until', expiresAt: 1100 });
  d.setTime(1100); assert.equal(d.manager.admin.decide(expiring, 'granted').status, 'expired');
  const pending = d.manager.consumer.request(d.principal, d.operation);
  d.manager.admin.decide(pending, 'granted');
  assert.throws(() => d.manager.admin.decide(pending, 'granted'), /not pending/);
  d.manager.dispose(); d.registry.admin.dispose();
});
