// Nodevision/ApplicationSystem/public/DeviceManagement/MicrophoneEnrollment.test.mjs
// These tests verify trusted enrollment promotes only a specific discovered endpoint without opening acquisition.

import test from 'node:test';
import assert from 'node:assert/strict';
import { createApplicationDeviceService } from './ApplicationDeviceService.mjs';
import { mediaAuthorizationOperation } from './MediaAuthorization.mjs';
import { endpoint, mediaFixture } from './DiscoveryFixtures.mjs';

test('one-use discovery authorization precedes bounded specific-endpoint configuration and stale selections fail', async () => {
  const fake = mediaFixture(); fake.environment.navigator.userActivation = { isActive: true };
  fake.set([endpoint('audioinput', 'specific', 'Microphone'), endpoint('audioinput', 'default', 'Default')]);
  let stopped = 0; fake.media.getUserMedia = async () => ({ getTracks: () => [{ stop() { stopped++; } }] });
  const service = createApplicationDeviceService(fake.environment), admin = service.trusted.permissionAdmin;
  const owner = admin.createSession('test'), principal = admin.createPrincipal(owner, 'recorder');
  try {
    await service.consumer.refresh('browser.media');
    const device = service.consumer.list().find(item => item.descriptor.name === 'Microphone'), id = device.descriptor.identity.runtimeId;
    const defaultId = service.consumer.list().find(item => item.descriptor.name === 'Default').descriptor.identity.runtimeId;
    assert.throws(() => service.trusted.configureMicrophone(principal, id, 2), /enrollment/);
    const request = service.consumer.permissions.request(principal, mediaAuthorizationOperation('audio'), { duration: 'once' });
    admin.decide(request, 'granted'); assert.equal((await service.trusted.authorizeMedia(principal, 'audio')).status, 'platform-granted'); assert.equal(stopped, 1);
    assert.throws(() => service.trusted.configureMicrophone(principal, defaultId, 1), /specific/);
    assert.deepEqual(service.trusted.configureMicrophone(principal, id, 2), ['input-1', 'input-2']);
    const binding = await service.trusted.bindMicrophone(id); assert.deepEqual(binding.selection.channelIds, ['input-1', 'input-2']);
    await service.consumer.refresh('browser.media'); assert.equal(binding.valid, true);
    assert.deepEqual(service.trusted.configureMicrophone(principal, id, 1), ['input-1']); assert.equal(binding.valid, false);
    fake.set([]); await service.consumer.refresh('browser.media'); assert.throws(() => service.trusted.configureMicrophone(principal, id, 1), /stale/);
  } finally { service.dispose(); }
});
