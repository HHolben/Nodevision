// Nodevision/ApplicationSystem/public/DeviceManagement/PermissionScope.mjs
// This module validates permission targets against registry identities and preserves exact operation and channel boundaries.

import { choice, normalize, object, checkRef } from './ContractTools.mjs';
import { PERMISSION_OPERATIONS } from './Vocabulary.mjs';

const schema = object({ target: choice('device', 'provider'), runtimeId: 'string', providerId: 'string', channelId: 'string',
  capability: 'identifier', operation: choice(...PERMISSION_OPERATIONS), accessMode: choice('read', 'write', 'execute', 'subscribe', 'discover') },
['target', 'capability', 'operation', 'accessMode']);

export function normalizeOperation(input, registry) {
  const scope = normalize(input, schema);
  if (scope.target === 'provider') {
    if (scope.operation !== 'discovery' || scope.runtimeId || scope.channelId || !scope.providerId) throw new TypeError('provider target is restricted to discovery');
    checkRef(scope.providerId, 'providerId');
    if (!registry.getProvider(scope.providerId)) throw new TypeError('unknown provider');
    scope.origin = 'unknown';
    return scope;
  }
  if (!scope.runtimeId || scope.providerId) throw new TypeError('device target requires runtimeId only');
  checkRef(scope.runtimeId, 'runtimeId');
  const device = registry.get(scope.runtimeId);
  if (!device) throw new TypeError('unknown device');
  if (device.state.availability === 'unavailable') throw new TypeError('device unavailable');
  if (device.composition.hasComponents && !['inspection', 'monitoring'].includes(scope.operation)) throw new TypeError('composite operations require future component authorization');
  const channel = scope.channelId && device.descriptor.channels.find(item => item.id === scope.channelId);
  if (scope.channelId && !channel) throw new TypeError('unknown channel');
  const declarations = channel ? channel.capabilities : [...device.descriptor.capabilities, ...device.descriptor.channels.flatMap(item => item.capabilities)];
  if (!declarations.some(item => item.id === scope.capability)) throw new TypeError('capability not declared for target');
  scope.channelRequired = !scope.channelId && !device.descriptor.capabilities.some(item => item.id === scope.capability);
  scope.providerId = device.descriptor.identity.providerId;
  scope.origin = device.descriptor.origin;
  scope.descriptorRevision = device.descriptorRevision;
  return scope;
}

export function scopeMatches(rule, operation) {
  return rule.target === operation.target && rule.providerId === operation.providerId && rule.runtimeId === operation.runtimeId &&
    rule.origin === operation.origin && rule.capability === operation.capability && rule.operation === operation.operation &&
    rule.accessMode === operation.accessMode && (!rule.channelId || rule.channelId === operation.channelId);
}
