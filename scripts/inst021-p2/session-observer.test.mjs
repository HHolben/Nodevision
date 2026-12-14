// Nodevision/scripts/inst021-p2/session-observer.test.mjs
// Verify that an initially inactive desktop is not mistaken for a switch.
import test from 'node:test';
import assert from 'node:assert/strict';
import { sessionObservation } from './session-observer.mjs';

test('a switch requires a previously active protected session and lock needs a real locked observation', () => {
  const state = sessionObservation();
  state.observe({ active: false, lockedHint: false });
  assert.deepEqual(state.snapshot(), { activeSeen: false, switched: false, locked: false });
  state.observe({ active: true, lockedHint: true });
  assert.deepEqual(state.snapshot(), { activeSeen: false, switched: false, locked: false });
  state.observe({ active: true, lockedHint: false });
  state.observe({ active: false, lockedHint: true });
  assert.deepEqual(state.snapshot(), { activeSeen: true, switched: true, locked: true });
  state.reset();
  assert.deepEqual(state.snapshot(), { activeSeen: false, switched: false, locked: false });
  state.observe({ active: false, lockedHint: true });
  assert.deepEqual(state.snapshot(), { activeSeen: false, switched: false, locked: false });
  assert.throws(() => state.observe({ active: 'yes', lockedHint: false }));
});
