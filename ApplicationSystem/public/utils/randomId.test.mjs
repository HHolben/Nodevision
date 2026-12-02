// Nodevision/ApplicationSystem/public/utils/randomId.test.mjs
// Verify secure random identifiers when randomUUID is unavailable on HTTP LAN origins.

import test from 'node:test';
import assert from 'node:assert/strict';
import { randomId } from './randomId.mjs';

test('random identifiers use secure random bytes when randomUUID is unavailable', () => {
  assert.equal(randomId({ randomUUID: () => 'existing' }), 'existing');
  assert.equal(randomId({ getRandomValues: bytes => bytes.fill(0) }), '00000000-0000-4000-8000-000000000000');
  assert.throws(() => randomId({}), /Secure random identifiers/);
});
