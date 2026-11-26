// Nodevision/scripts/performance-result-validation.test.mjs
// Verify the shared benchmark runner rejects false success and accepts supported raw output formats.
import test from 'node:test';
import assert from 'node:assert/strict';
import { validatePerformanceResult } from './performance-result-validation.mjs';

const success = {code: 0, signal: null, timedOut: false, overflow: false};
test('accepts complete JSON and JSON Lines but rejects missing or malformed output', () => {
  assert.equal(validatePerformanceResult({...success, stdout: '{"case":1}'}), null);
  assert.equal(validatePerformanceResult({...success, stdout: '{"case":1}\n{"case":2}\n'}), null);
  assert.match(validatePerformanceResult({...success, stdout: ''}), /no raw output/);
  assert.match(validatePerformanceResult({...success, stdout: 'not json'}), /not valid/);
  assert.match(validatePerformanceResult({...success, code: 1, stdout: '{}'}), /failed/);
  assert.match(validatePerformanceResult({...success, timedOut: true, stdout: '{}'}), /failed/);
});
