// Nodevision/ApplicationSystem/Instrumentation/deployment/PhysicalLogindSession.test.mjs
// The parser tests synthetic session results; they do not establish an actual desktop boundary.
import test from 'node:test';
import assert from 'node:assert/strict';
import { validatePhysicalLogindSession } from './PhysicalLogindSession.mjs';

test('only the expected active local Wayland user session is accepted', () => {
  const value = { sessionId: 'c42', uid: 1001, type: 'wayland', class: 'user', seat: 'seat0', active: 1, remote: 0 };
  assert.equal(validatePhysicalLogindSession(value, 1001).sessionId, 'c42');
  for (const changed of [{ uid: 1000 }, { type: 'x11' }, { class: 'greeter' }, { seat: 'seat1' }, { active: 0 }, { remote: 1 }, { sessionId: '../bad' }, { unexpected: true }]) assert.throws(() => validatePhysicalLogindSession({ ...value, ...changed }, 1001));
});
