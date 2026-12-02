// Nodevision/ApplicationSystem/public/DeviceManagement/RuntimeState.test.mjs
// This module tests hardware-free runtime state dimensions, transitions, and stale update rejection.

import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeRuntimeState, validateRuntimeTransition } from './RuntimeState.mjs';
import { stateFixture } from './ContractFixtures.mjs';

const update = (state, changes) => ({ ...state, revision: state.revision + 1, observedAt: state.observedAt + 1, ...changes });

test('independent state dimensions express available unauthorized, disconnected, and faulted devices', () => {
  const microphone = stateFixture(0, { authorization: 'denied' });
  const speaker = stateFixture(1, { connection: 'connected', operation: 'ready', authorization: 'authorized' });
  const scope = stateFixture(3, { availability: 'unavailable', connection: 'disconnected' });
  const motor = stateFixture(6, { connection: 'connected', operation: 'faulted', faults: [{ code: 'overload', message: 'Overload', severity: 'error', since: 900 }] });
  for (const value of [microphone, speaker, scope, motor]) assert.equal(normalizeRuntimeState(value).runtimeId, value.runtimeId);
  assert.equal(normalizeRuntimeState(microphone).connection, 'disconnected');
  const unknown = stateFixture(0, { availability: 'unknown', connection: 'unsupported', operation: 'unsupported', authorization: 'unknown' });
  assert.equal(normalizeRuntimeState(unknown).connection, 'unsupported');
});

test('appearance, connection, readiness, capability changes, loss, recovery and disposal are snapshots', () => {
  let state = stateFixture(3, { availability: 'unavailable', operation: 'unknown' });
  const steps = [
    { availability: 'available' }, { connection: 'connecting', operation: 'initializing' },
    { connection: 'connected', operation: 'ready' },
    { channels: [{ id: 'ch1', availability: 'unavailable' }, { id: 'ch2', availability: 'unavailable' }], capabilities: [{ id: 'acquisition.sampled-signal', status: 'unavailable' }] },
    { operation: 'faulted' }, { operation: 'ready', channels: [{ id: 'ch1', availability: 'available' }] },
    { availability: 'unavailable', connection: 'disconnected', operation: 'inactive' }, { operation: 'disposed' }
  ];
  for (const changes of steps) state = validateRuntimeTransition(state, update(state, changes));
  assert.throws(() => validateRuntimeTransition(state, update(state, { operation: 'ready' })), /terminal/);
});

test('Arduino capability changes are explicit and stale or foreign updates fail', () => {
  const before = stateFixture(5, { capabilities: [{ id: 'acquisition.discrete', status: 'available' }] });
  const after = update(before, { capabilities: [{ id: 'transmission.discrete', status: 'available' }] });
  assert.equal(validateRuntimeTransition(before, after).capabilities[0].id, 'transmission.discrete');
  assert.throws(() => validateRuntimeTransition(after, before), /stale/);
  assert.throws(() => validateRuntimeTransition(before, update(before, { providerId: 'other' })), /identity/);
  assert.throws(() => validateRuntimeTransition(before, update(before, { observedAt: 999 })), /backwards/);
  assert.throws(() => normalizeRuntimeState({ ...before, revision: -1 }), /revision/);
  assert.throws(() => normalizeRuntimeState({ ...before, resource: { status: 'owned' } }), /owner/);
  assert.throws(() => normalizeRuntimeState({ ...before, channels: [before.channels[0], before.channels[0]] }), /duplicate/);
});
