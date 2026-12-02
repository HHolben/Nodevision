// Nodevision/ApplicationSystem/server/middleware/hardwareEndpointGuard.test.mjs
// This module tests authentication and legacy-upload rejection for server hardware route guards without connecting to hardware.

import test from 'node:test';
import assert from 'node:assert/strict';
import { requireHardwareEndpointIdentity, disableLegacyArduinoUpload } from './hardwareEndpointGuard.mjs';

function response() {
  return { code: 0, status(value) { this.code = value; return this; }, json(value) { this.body = value; return this; } };
}

test('hardware endpoint access requires an authenticated server identity', () => {
  let calls = 0;
  const denied = response(); requireHardwareEndpointIdentity({}, denied, () => calls++);
  assert.equal(denied.code, 401); assert.equal(calls, 0);
  requireHardwareEndpointIdentity({ identity: { id: 'user' } }, response(), () => calls++);
  assert.equal(calls, 1);
});

test('obsolete shell upload is disabled even when a user is authenticated', () => {
  const res = response(); disableLegacyArduinoUpload({ identity: { id: 'user' } }, res);
  assert.equal(res.code, 410);
});
