// Nodevision/ApplicationSystem/public/DeviceManagement/MediaDiscovery.test.mjs
// This module tests passive browser media discovery with injected hardware-free browser API doubles.

import test from 'node:test';
import assert from 'node:assert/strict';
import { createApplicationDeviceService } from './ApplicationDeviceService.mjs';
import { createMediaDiscovery } from './MediaDiscovery.mjs';
import { endpoint, mediaFixture } from './DiscoveryFixtures.mjs';

test('passive enumeration discovers conservative logical input and output endpoints', async () => {
  const fake = mediaFixture();
  fake.set([endpoint('audioinput', 'mic', 'Audio source', 'group-secret'), endpoint('audiooutput', 'default', 'Default output'), endpoint('videoinput', 'camera', '', 'group-secret')]);
  const service = createApplicationDeviceService(fake.environment);
  assert.equal(fake.calls, 0);
  const result = await service.consumer.refresh('browser.media');
  assert.equal(result.status, 'incomplete'); assert.equal(result.count, 3); assert.equal(result.visibilityComplete, false);
  const items = service.consumer.list();
  assert.equal(items.length, 3);
  assert.ok(items.every(item => item.descriptor.origin === 'unknown' && item.state.authorization === 'unknown'));
  assert.ok(items.every(item => !item.descriptor.transports && !item.descriptor.metadata && !item.descriptor.identity.providerDeviceId));
  const out = items.find(item => item.descriptor.endpoint.kind === 'audiooutput');
  assert.equal(out.descriptor.endpoint.defaultRole, 'default'); assert.equal(out.descriptor.endpoint.outputSelection, 'unsupported');
  assert.equal(service.consumer.queryChannels({ direction: 'input', capabilities: ['acquisition.sampled-signal'] }).length, 1);
  assert.equal(service.consumer.queryChannels({ direction: 'output', capabilities: ['generation.sampled-signal'] }).length, 1);
  assert.equal(service.consumer.query({ capabilitySupport: 'adapter', capabilities: ['acquisition.video'] }).length, 0);
  assert.equal(service.consumer.query({ capabilitySupport: 'potential', capabilities: ['acquisition.video'] }).length, 1);
  assert.equal('trusted' in service.consumer, false);
  assert.equal('registerProvider' in service.consumer, false);
  service.dispose(); assert.equal(fake.listening, false);
});

test('missing identifiers never fabricate devices or confirm disappearance', async () => {
  const fake = mediaFixture(); fake.set([endpoint('audioinput', 'a', 'same'), endpoint('audioinput', 'b', 'same')]);
  const service = createApplicationDeviceService(fake.environment);
  await service.consumer.refresh('browser.media'); assert.equal(service.consumer.list().length, 2);
  fake.set([endpoint('audioinput', '', ''), endpoint('audioinput', 'a', 'same')]);
  const result = await service.consumer.refresh('browser.media');
  assert.equal(result.status, 'incomplete'); assert.equal(result.skipped, 0); assert.equal(result.count, 2);
  assert.ok(service.consumer.list().every(item => item.state.availability === 'available'));
  service.dispose();
});

test('unsupported and failed browser APIs report status rather than an empty physical inventory', async () => {
  const unsupported = createMediaDiscovery({ isSecureContext: false });
  assert.equal((await unsupported.enumerate()).status, 'unsupported');
  const fake = mediaFixture();
  fake.media.enumerateDevices = async () => { const error = new Error(); error.name = 'NotAllowedError'; throw error; };
  const media = createMediaDiscovery(fake.environment);
  assert.equal((await media.enumerate()).status, 'permission-denied');
  fake.media.enumerateDevices = async () => { const error = new Error(); error.name = 'AbortError'; throw error; };
  assert.equal((await media.enumerate()).status, 'cancelled');
  fake.media.enumerateDevices = async () => [];
  const empty = await media.enumerate(); assert.equal(empty.status, 'empty'); assert.equal(empty.visibilityComplete, false);
});

test('unidentified-only enumeration is incomplete and discovery snapshots are detached', async () => {
  const fake = mediaFixture(); fake.set([endpoint('audioinput', '', '')]);
  const service = createApplicationDeviceService(fake.environment);
  const incomplete = await service.consumer.refresh('browser.media');
  assert.equal(incomplete.status, 'incomplete'); assert.equal(incomplete.count, 1);
  fake.set([endpoint('audioinput', 'id', 'Label')]);
  await service.consumer.refresh('browser.media');
  const copy = service.consumer.list().find(item => item.descriptor.name === 'Label'); copy.descriptor.name = 'changed';
  assert.ok(service.consumer.list().some(item => item.descriptor.name === 'Label'));
  service.dispose();
});
