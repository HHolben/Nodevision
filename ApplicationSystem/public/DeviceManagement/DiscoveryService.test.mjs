// Nodevision/ApplicationSystem/public/DeviceManagement/DiscoveryService.test.mjs
// This module tests application service lifecycle, discovery reconciliation, races, and software-defined interoperability.

import test from 'node:test';
import assert from 'node:assert/strict';
import { createApplicationDeviceService } from './ApplicationDeviceService.mjs';
import { initializeApplicationDeviceService, disposeApplicationDeviceService } from './ApplicationDeviceLifecycle.mjs';
import { fixtureProvider, registerFixture } from './RegistryFixtures.mjs';
import { endpoint, mediaFixture } from './DiscoveryFixtures.mjs';

const tick = () => new Promise(resolve => setImmediate(resolve));

test('startup is singleton and does not enumerate; disposal removes listeners', () => {
  const fake = mediaFixture();
  const a = initializeApplicationDeviceService(fake.environment), b = initializeApplicationDeviceService(fake.environment);
  assert.equal(a, b); assert.equal(fake.calls, 0); assert.equal(fake.listening, true);
  disposeApplicationDeviceService(); disposeApplicationDeviceService(); assert.equal(fake.listening, false);
});

test('refresh updates labels, marks disappearance, and allocates new identity on reappearance', async () => {
  const fake = mediaFixture(); fake.set([endpoint('audioinput', 'a', 'before')]);
  const service = createApplicationDeviceService(fake.environment);
  await service.consumer.refresh('browser.media'); const first = service.consumer.list()[0].descriptor.identity.runtimeId;
  await service.consumer.refresh('browser.media'); assert.equal(service.consumer.list().length, 1);
  fake.set([endpoint('audioinput', 'a', 'after')]); await service.consumer.refresh('browser.media');
  assert.equal(service.consumer.get(first).descriptor.name, 'after');
  fake.set([]); await service.consumer.refresh('browser.media'); assert.equal(service.consumer.get(first).state.availability, 'unavailable');
  fake.set([endpoint('audioinput', 'a', 'after')]); await service.consumer.refresh('browser.media');
  assert.equal(service.consumer.get(first), null); assert.notEqual(service.consumer.list()[0].descriptor.identity.runtimeId, first);
  service.dispose();
});

test('out-of-order refresh and cancellation cannot commit stale observations', async () => {
  const fake = mediaFixture(); const deferred = [];
  fake.media.enumerateDevices = () => new Promise(resolve => deferred.push(resolve));
  const service = createApplicationDeviceService(fake.environment);
  const old = service.consumer.refresh('browser.media'), newer = service.consumer.refresh('browser.media');
  deferred[1]([endpoint('audioinput', 'new', 'new')]); await newer;
  deferred[0]([endpoint('audioinput', 'old', 'old')]); assert.equal((await old).status, 'superseded');
  assert.deepEqual(service.consumer.list().map(item => item.descriptor.name), ['new']);
  const pending = service.consumer.refresh('browser.media'); service.consumer.cancel('browser.media');
  deferred[2]([endpoint('audioinput', 'cancelled', 'cancelled')]); assert.equal((await pending).status, 'cancelled');
  const closing = service.consumer.refresh('browser.media'); service.dispose();
  deferred[3]([endpoint('audioinput', 'late', 'late')]); assert.equal((await closing).status, 'disposed');
});

test('devicechange refreshes once per burst and unrelated software devices persist', async () => {
  const fake = mediaFixture(); fake.set([endpoint('audioinput', 'mic', 'Microphone')]);
  const service = createApplicationDeviceService(fake.environment);
  const registry = { admin: service.trusted.registryAdmin };
  const handle = fixtureProvider(registry).handle;
  registerFixture(handle, 8); registerFixture(handle, 10);
  await service.consumer.refresh('browser.media');
  fake.set([endpoint('audiooutput', 'out', 'Output')]); fake.change(); fake.change(); fake.change();
  await tick(); await tick();
  assert.equal(fake.calls, 2);
  assert.equal(service.consumer.query({ origins: ['virtual'] }).length, 1);
  assert.equal(service.consumer.query({ origins: ['simulated'] }).length, 1);
  assert.equal(service.consumer.query({ capabilities: ['generation.sampled-signal'] }).length, 2);
  service.dispose();
});

test('trusted provider removal unregisters its endpoints and listener', async () => {
  const fake = mediaFixture(); fake.set([endpoint('audioinput', 'a', 'Input')]);
  const service = createApplicationDeviceService(fake.environment);
  await service.consumer.refresh('browser.media');
  assert.equal(service.consumer.list().length, 1);
  service.trusted.discovery.remove('browser.media');
  assert.equal(service.consumer.list().length, 0);
  assert.equal(fake.listening, false);
  service.dispose();
});

test('devicechange invalidates pending work before scheduling its replacement', async () => {
  const fake = mediaFixture(); const queue = [];
  fake.media.enumerateDevices = () => new Promise(resolve => queue.push(resolve));
  const service = createApplicationDeviceService(fake.environment);
  const first = service.consumer.refresh('browser.media');
  fake.change();
  queue[0]([endpoint('audioinput', 'stale', 'stale')]);
  assert.equal((await first).status, 'cancelled');
  await tick(); assert.equal(queue.length, 2);
  queue[1]([endpoint('audioinput', 'fresh', 'fresh')]); await tick();
  assert.deepEqual(service.consumer.list().map(item => item.descriptor.name), ['fresh']);
  service.dispose();
});
