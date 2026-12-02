// Nodevision/ApplicationSystem/public/DeviceManagement/DiscoveryCoordinator.test.mjs
// This module verifies generalized discovery statuses, failures, invalid observations, and cancellation without browser hardware access.

import test from 'node:test';
import assert from 'node:assert/strict';
import { createDiscoveryCoordinator } from './DiscoveryCoordinator.mjs';
import { createDiscoveryReconciler } from './DiscoveryReconcile.mjs';
import { createDeviceRegistry } from './DeviceRegistry.mjs';
import { fixtureProvider, fixtureRecord } from './RegistryFixtures.mjs';

function provider(result) {
  return { info: { id: 'fixture.discovery', modes: ['passive'] }, availability: () => 'available',
    enumerate: async () => result, dispose() {} };
}

test('general coordinator preserves explicit permission and failure outcomes', async () => {
  for (const status of ['permission-required', 'permission-denied', 'interaction-required', 'cancelled', 'temporary-failure', 'unavailable']) {
    const coordinator = createDiscoveryCoordinator();
    coordinator.register(provider({ status }), { reconcile() { throw Error('unexpected'); }, clear() {} });
    assert.equal((await coordinator.refresh('fixture.discovery')).status, status);
    assert.equal((await coordinator.refresh('fixture.discovery', 'interactive')).status, 'unsupported');
    coordinator.dispose();
  }
  const coordinator = createDiscoveryCoordinator(); const broken = provider(null);
  broken.enumerate = () => { throw Error('failure'); };
  coordinator.register(broken, { clear() {} });
  assert.equal((await coordinator.refresh('fixture.discovery')).status, 'provider-failure');
  coordinator.dispose();
});

test('duplicate or invalid observations cannot cause disappearance of existing devices', () => {
  const registry = createDeviceRegistry(); const handle = fixtureProvider(registry).handle;
  const reconciler = createDiscoveryReconciler(handle, 'fixture-adapter', () => 1000);
  const source = fixtureRecord(0); source.descriptor.identity.providerDeviceId = 'local-1';
  const item = { localId: 'local-1', descriptor: source.descriptor };
  assert.equal(reconciler.reconcile([item], true).accepted, 1);
  const initial = registry.reader.list()[0].descriptor.identity.runtimeId;
  const duplicate = reconciler.reconcile([item, item], true);
  assert.equal(duplicate.invalid, 1); assert.equal(registry.reader.list().length, 1);
  assert.equal(reconciler.reconcile([{ localId: 'bad', descriptor: {} }], true).invalid, 1);
  assert.equal(registry.reader.get(initial).state.availability, 'available');
  registry.admin.dispose();
});

test('disposing a provider while discovery is pending rejects late work', async () => {
  const coordinator = createDiscoveryCoordinator(); let finish;
  const pendingProvider = provider(null); pendingProvider.enumerate = () => new Promise(resolve => { finish = resolve; });
  let cleaned = 0; pendingProvider.dispose = () => { cleaned++; };
  coordinator.register(pendingProvider, { reconcile() { throw Error('late commit'); }, clear() {} });
  const pending = coordinator.refresh('fixture.discovery'); coordinator.remove('fixture.discovery');
  finish({ status: 'success', observations: [], complete: true });
  assert.equal((await pending).status, 'disposed'); assert.equal(cleaned, 1);
  coordinator.dispose();
});
