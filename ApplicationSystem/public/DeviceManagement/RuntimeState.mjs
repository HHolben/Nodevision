// Nodevision/ApplicationSystem/public/DeviceManagement/RuntimeState.mjs
// This module defines and validates independent runtime device state dimensions and revision transitions without managing devices.

import { choice, list, normalize, object, checkRef, checkTime, checkUnique } from './ContractTools.mjs';

const state = choice('available', 'unavailable', 'unknown', 'unsupported');
const capability = object({ id: 'identifier', status: state, reason: 'string' }, ['id', 'status']);
const channel = object({ id: 'string', availability: state, reason: 'string' }, ['id', 'availability']);
const schema = object({
  schemaVersion: choice('1.0'), runtimeId: 'string', providerId: 'string', revision: 'number', observedAt: 'number',
  availability: state,
  connection: choice('connected', 'disconnected', 'connecting', 'disconnecting', 'unknown', 'unsupported'),
  operation: choice('initializing', 'ready', 'busy', 'faulted', 'inactive', 'disposed', 'unknown', 'unsupported'),
  authorization: choice('authorized', 'denied', 'prompt-required', 'unknown', 'unsupported'),
  capabilities: list(capability), channels: list(channel),
  resource: object({ status: choice('free', 'reserved', 'owned', 'unknown', 'unsupported'), ownerSessionId: 'string', detail: 'string' }, ['status']),
  faults: list(object({ code: 'string', message: 'string', severity: choice('info', 'warning', 'error', 'critical'), since: 'number' }, ['code', 'message', 'severity'])),
  changedAt: 'number'
}, ['schemaVersion', 'runtimeId', 'providerId', 'revision', 'observedAt', 'availability', 'connection', 'operation', 'authorization', 'capabilities', 'channels']);

export function normalizeRuntimeState(input) {
  const value = normalize(input, schema);
  checkRef(value.runtimeId, '$.runtimeId');
  checkRef(value.providerId, '$.providerId');
  if (!Number.isSafeInteger(value.revision) || value.revision < 0) throw new TypeError('$.revision: expected nonnegative safe integer');
  checkTime(value.observedAt, '$.observedAt');
  if (value.changedAt !== undefined) {
    checkTime(value.changedAt, '$.changedAt');
    if (value.changedAt > value.observedAt) throw new TypeError('$.changedAt: later than observation');
  }
  for (const item of value.channels) checkRef(item.id, '$.channels.id');
  checkUnique(value.channels.map(item => item.id), '$.channels');
  checkUnique(value.capabilities.map(item => item.id), '$.capabilities');
  if (value.resource?.ownerSessionId) checkRef(value.resource.ownerSessionId, '$.resource.ownerSessionId');
  if (['reserved', 'owned'].includes(value.resource?.status) && !value.resource.ownerSessionId) throw new TypeError('$.resource: owner session required');
  if (['free', 'unsupported'].includes(value.resource?.status) && value.resource.ownerSessionId) throw new TypeError('$.resource: owner conflicts with status');
  for (const fault of value.faults || []) if (fault.since !== undefined) {
    checkTime(fault.since, '$.faults.since');
    if (fault.since > value.observedAt) throw new TypeError('$.faults.since: later than observation');
  }
  return value;
}

// Revisions are monotonic for one provider/runtime identity; disposal is terminal.
export function validateRuntimeTransition(previous, next) {
  const before = normalizeRuntimeState(previous);
  const after = normalizeRuntimeState(next);
  if (before.runtimeId !== after.runtimeId || before.providerId !== after.providerId) throw new TypeError('runtime transition: identity changed');
  if (after.revision <= before.revision) throw new TypeError('runtime transition: stale revision');
  if (after.observedAt < before.observedAt) throw new TypeError('runtime transition: observation time moved backwards');
  if (before.operation === 'disposed') throw new TypeError('runtime transition: disposed instance is terminal');
  return after;
}
