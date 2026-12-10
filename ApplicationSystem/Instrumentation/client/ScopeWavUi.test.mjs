// Nodevision/ApplicationSystem/Instrumentation/client/ScopeWavUi.test.mjs
// A staged scope conversion must not be applied against a changed WAV revision or capture.
import test from 'node:test';
import assert from 'node:assert/strict';
import { assertScopePlanCurrent } from './ScopeWavUi.mjs';

test('staged scope conversion rejects a replaced capture, document, or revision', () => {
  const wav = { revision: 7 }, capture = {}, plan = { wav, capture, revision: 7 };
  assert.doesNotThrow(() => assertScopePlanCurrent(plan, wav, capture));
  assert.throws(() => assertScopePlanCurrent(plan, wav, {}), /changed/);
  assert.throws(() => assertScopePlanCurrent(plan, { revision: 7 }, capture), /changed/);
  wav.revision = 8;
  assert.throws(() => assertScopePlanCurrent(plan, wav, capture), /changed/);
});
