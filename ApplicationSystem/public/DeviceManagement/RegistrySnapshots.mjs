// Nodevision/ApplicationSystem/public/DeviceManagement/RegistrySnapshots.mjs
// This module produces detached public registry snapshots without raw hardware identifiers, provider metadata, or executable resources.

import { copyJson } from './ValidateValue.mjs';
import { compositionStatus } from './RegistryComposition.mjs';
import { unresolvedDefinitionComponents } from './RegistryDefinitions.mjs';

export function deviceSnapshot(records, record, providers) {
  const descriptor = copyJson(record.descriptor);
  delete descriptor.identity.persistentId;
  delete descriptor.identity.persistentScope;
  delete descriptor.identity.providerDeviceId;
  delete descriptor.serialNumber;
  delete descriptor.metadata;
  for (const channel of descriptor.channels) delete channel.metadata;
  const state = copyJson(record.state);
  if (state.resource) delete state.resource.ownerSessionId;
  const composition = compositionStatus(records, record.descriptor);
  const definition = record.definition && providers.get(record.definition.definitionProviderId)?.definitions.get(record.definition.definitionId);
  composition.hasComponents = Boolean(record.descriptor.composition?.components.length || definition?.components?.length);
  composition.unresolved.push(...unresolvedDefinitionComponents(providers, records, record.definition));
  if (composition.unresolved.length) composition.status = 'incomplete';
  return { descriptor, state, descriptorRevision: record.descriptorRevision,
    adapterId: record.adapterId, definition: record.definition ? copyJson(record.definition) : null,
    composition };
}
