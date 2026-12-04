// Nodevision/ApplicationSystem/public/DeviceManagement/MediaAuthorization.test.mjs
// This module verifies trusted media authorization, separate platform outcomes, and cleanup of temporary test streams.

import test from 'node:test';
import assert from 'node:assert/strict';
import { createApplicationDeviceService } from './ApplicationDeviceService.mjs';
import { mediaAuthorizationOperation } from './MediaAuthorization.mjs';
import { mediaFixture } from './DiscoveryFixtures.mjs';

function setup() {
  const fake = mediaFixture(); fake.environment.navigator.userActivation = { isActive: true };
  const service = createApplicationDeviceService(fake.environment);
  const admin = service.trusted.permissionAdmin;
  const session = admin.createSession('session'); const principal = admin.createPrincipal(session, 'trusted application');
  return { fake, service, admin, session, principal };
}
function allow(context, kind) {
  const request = context.service.consumer.permissions.request(context.principal, mediaAuthorizationOperation(kind), { duration: 'once' });
  return context.admin.decide(request, 'granted').ruleId;
}

test('audio and video authorization use separate scopes and stop temporary tracks', async () => {
  const c = setup(); const constraints = [], stopped = [];
  c.fake.media.getUserMedia = value => { constraints.push(value); return Promise.resolve({ getTracks: () => [{ stop() { stopped.push(true); } }, { stop() { stopped.push(true); } }] }); };
  assert.equal((await c.service.trusted.authorizeMedia(c.principal, 'audio')).status, 'denied');
  allow(c, 'audio');
  assert.equal((await c.service.trusted.authorizeMedia(c.principal, 'audio')).status, 'platform-granted');
  assert.deepEqual(constraints[0], { audio: true, video: false }); assert.equal(stopped.length, 2);
  assert.equal((await c.service.trusted.authorizeMedia(c.principal, 'video')).status, 'denied');
  allow(c, 'video'); await c.service.trusted.authorizeMedia(c.principal, 'video');
  assert.deepEqual(constraints[1], { audio: false, video: true });
  assert.equal(c.service.consumer.permissions.evaluate(c.principal, mediaAuthorizationOperation('audio')).status, 'denied');
  c.service.dispose();
});

test('user activation, cancellation, unsupported platforms and denial fail closed', async () => {
  const c = setup(); let calls = 0;
  c.fake.media.getUserMedia = () => { calls++; const error = new Error(); error.name = 'NotAllowedError'; return Promise.reject(error); };
  allow(c, 'audio'); c.fake.environment.navigator.userActivation.isActive = false;
  assert.equal((await c.service.trusted.authorizeMedia(c.principal, 'audio')).status, 'interaction-required');
  assert.equal(calls, 0); c.fake.environment.navigator.userActivation.isActive = true;
  assert.equal((await c.service.trusted.authorizeMedia(c.principal, 'audio')).status, 'permission-denied');
  delete c.fake.media.selectAudioOutput;
  assert.equal((await c.service.trusted.authorizeMedia(c.principal, 'output')).status, 'unsupported');
  c.service.dispose();
});

test('late media streams are stopped after revocation or shutdown', async () => {
  const c = setup(); let finish, stopped = 0;
  c.fake.media.getUserMedia = () => new Promise(resolve => { finish = resolve; });
  const rule = allow(c, 'video'); const pending = c.service.trusted.authorizeMedia(c.principal, 'video');
  c.admin.revoke(rule); finish({ getTracks: () => [{ stop() { stopped++; } }] });
  assert.equal((await pending).status, 'invalidated'); assert.equal(stopped, 1);
  c.service.dispose();
});

test('audio output chooser requires its own grant and is called synchronously in user activation', async () => {
  const c = setup(); let called = false;
  c.fake.media.selectAudioOutput = () => { called = true; return Promise.resolve({ deviceId: 'sensitive-output' }); };
  allow(c, 'output');
  const pending = c.service.trusted.authorizeMedia(c.principal, 'output');
  assert.equal(called, true);
  const result = await pending;
  assert.deepEqual(result, { status: 'platform-granted' });
  c.service.dispose();
});

test('late temporary capture is stopped even when the service shuts down', async () => {
  const c = setup(); let finish, stopped = false;
  c.fake.media.getUserMedia = () => new Promise(resolve => { finish = resolve; });
  allow(c, 'audio'); const pending = c.service.trusted.authorizeMedia(c.principal, 'audio');
  c.service.dispose(); finish({ getTracks: () => [{ stop() { stopped = true; } }] });
  assert.equal((await pending).status, 'invalidated'); assert.equal(stopped, true);
});

test('temporary discovery reports failed cleanup and still attempts every track', async () => {
  const c = setup(); let attempts = 0;
  c.fake.media.getUserMedia = () => Promise.resolve({ getTracks: () => [
    { stop() { attempts++; throw Error('stop failed'); } },
    { readyState: 'live', stop() { attempts++; } }
  ] });
  allow(c, 'audio');
  assert.deepEqual(await c.service.trusted.authorizeMedia(c.principal, 'audio'), { status: 'cleanup-failed' });
  assert.equal(attempts, 2); c.service.dispose();
});
