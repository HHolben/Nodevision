// Nodevision/ApplicationSystem/public/DeviceManagement/ScopedDeviceConsumer.test.mjs
// This module tests principal-bound discovery and inventory authorization, redaction, and subscription invalidation without hardware.

import test from 'node:test';
import assert from 'node:assert/strict';
import { createApplicationDeviceService } from './ApplicationDeviceService.mjs';
import { initializeApplicationDeviceService, disposeApplicationDeviceService } from './ApplicationDeviceLifecycle.mjs';
import { endpoint, mediaFixture } from './DiscoveryFixtures.mjs';

function setup() {
  const fake = mediaFixture(); fake.set([endpoint('audioinput', 'secret-id', 'Microphone', 'secret-group')]);
  const service = createApplicationDeviceService(fake.environment);
  const admin = service.trusted.permissionAdmin;
  const session = admin.createSession('workspace'); const principal = admin.createPrincipal(session, 'editor instance');
  const consumer = service.trusted.createBoundConsumer(principal, 'browser.media');
  return { fake, service, admin, session, principal, consumer };
}

function approve(admin, id) { return admin.decide(id, 'granted').ruleId; }

test('principal-bound interface separates discovery and inventory grants and redacts identities', async () => {
  const c = setup();
  await assert.rejects(() => c.consumer.refresh(), /denied/);
  assert.throws(() => c.consumer.list(), /denied/);
  approve(c.admin, c.consumer.requestDiscovery());
  await c.consumer.refresh(); assert.equal(c.fake.calls, 1);
  assert.throws(() => c.consumer.list(), /denied/);
  approve(c.admin, c.consumer.requestInventory());
  const list = c.consumer.list(); assert.equal(list.length, 1);
  assert.equal(list[0].descriptor.identity.providerDeviceId, undefined);
  assert.equal(list[0].descriptor.metadata, undefined);
  assert.equal(list[0].state.authorization, undefined);
  assert.throws(() => c.consumer.query({ providerId: 'other.provider' }), /denied/);
  assert.equal('permissionAdmin' in c.consumer, false);
  c.service.dispose();
});

test('revocation or principal disposal invalidates inventory and subscriptions', async () => {
  const c = setup();
  approve(c.admin, c.consumer.requestDiscovery());
  const rule = approve(c.admin, c.consumer.requestInventory());
  await c.consumer.refresh();
  let calls = 0; const close = c.consumer.subscribe(() => { calls++; });
  c.admin.revoke(rule);
  assert.throws(() => c.consumer.list(), /denied/);
  await Promise.resolve(); assert.equal(calls, 1);
  c.fake.set([endpoint('audioinput', 'secret-id', 'new name')]);
  await c.consumer.refresh(); assert.equal(calls, 1);
  close(); c.admin.disposePrincipal(c.principal);
  await assert.rejects(() => c.consumer.refresh(), /denied/);
  assert.throws(() => c.consumer.requestInventory(), /principal/);
  c.service.dispose();
});

test('an unrelated principal revocation does not close an authorized inventory subscription', async () => {
  const c = setup();
  approve(c.admin, c.consumer.requestDiscovery()); approve(c.admin, c.consumer.requestInventory());
  await c.consumer.refresh();
  const other = c.admin.createPrincipal(c.session, 'other consumer');
  const otherConsumer = c.service.trusted.createBoundConsumer(other, 'browser.media');
  const rule = approve(c.admin, otherConsumer.requestInventory());
  let calls = 0; c.consumer.subscribe(() => { calls++; });
  c.admin.revoke(rule); await Promise.resolve(); assert.equal(calls, 0);
  c.fake.set([endpoint('audioinput', 'secret-id', 'renamed')]);
  await c.consumer.refresh(); assert.ok(calls > 0);
  c.service.dispose();
});

test('ordinary singleton facade does not expose discovery, inventory, permissions or event details', () => {
  const fake = mediaFixture(); const publicView = initializeApplicationDeviceService(fake.environment);
  assert.equal(publicView.providers()[0].id, 'browser.media');
  assert.throws(() => publicView.list(), /authorized/);
  assert.throws(() => publicView.refresh('browser.media'), /authorized/);
  assert.throws(() => publicView.subscribe(() => {}), /authorized/);
  assert.equal('permissions' in publicView, false);
  disposeApplicationDeviceService();
});
