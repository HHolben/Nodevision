// Nodevision/ApplicationSystem/public/DeviceManagement/InstanceReference.mjs
// This module validates a declarative link between a saved software device definition and a runtime device instance.

import { choice, normalize, object, checkRef } from './ContractTools.mjs';

const schema = object({ schemaVersion: choice('1.0'), definitionId: 'string', definitionProviderId: 'string', runtimeId: 'string', providerId: 'string' }, ['schemaVersion', 'definitionId', 'definitionProviderId', 'runtimeId', 'providerId']);

export function normalizeInstanceReference(input) {
  const value = normalize(input, schema);
  for (const key of ['definitionId', 'definitionProviderId', 'runtimeId', 'providerId']) checkRef(value[key], `$.${key}`);
  return value;
}
