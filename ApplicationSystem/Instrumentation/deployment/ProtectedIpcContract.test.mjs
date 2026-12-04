// Nodevision/ApplicationSystem/Instrumentation/deployment/ProtectedIpcContract.test.mjs
// No request can carry commands, module paths, credentials, recording data or device operations.

import test from 'node:test';
import assert from 'node:assert/strict';
import { parseProtectedStatusRequest, encodeProtectedStatusResponse } from './ProtectedIpcContract.mjs';
const encode = value => new TextEncoder().encode(JSON.stringify(value));
const request = { version: 1, id: 'a'.repeat(32), operation: 'status' };
test('bounded status request accepts only the exact inert schema', () => {
  assert.deepEqual(parseProtectedStatusRequest(encode(request)), request);
  for (const value of [{ ...request, operation: 'execute' }, { ...request, path: '/tmp/x' }, { ...request, operation: 'acquire' }, { ...request, id: 'x' }]) assert.throws(() => parseProtectedStatusRequest(encode(value)));
  assert.throws(() => parseProtectedStatusRequest(new Uint8Array(4097))); assert.throws(() => parseProtectedStatusRequest(new Uint8Array([255])));
});
test('status responses cannot claim physical activation', () => {
  assert.equal(JSON.parse(new TextDecoder().decode(encodeProtectedStatusResponse({ id: request.id, physical: 'disabled' }))).physical, 'disabled');
  assert.throws(() => encodeProtectedStatusResponse({ id: request.id, physical: 'enabled' }));
});
