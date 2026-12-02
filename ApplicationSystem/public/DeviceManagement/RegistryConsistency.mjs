// Nodevision/ApplicationSystem/public/DeviceManagement/RegistryConsistency.mjs
// This module validates registry device snapshots, descriptor replacement, and runtime-state consistency.

import { normalizeDeviceDescriptor } from './Descriptor.mjs';
import { normalizeRuntimeState, validateRuntimeTransition } from './RuntimeState.mjs';

export function checkConsistency(descriptor, state) {
  if (descriptor.identity.runtimeId !== state.runtimeId || descriptor.identity.providerId !== state.providerId) throw new TypeError('state: device or provider identity mismatch');
  const channels = new Set(descriptor.channels.map(channel => channel.id));
  const capabilities = new Set([...descriptor.capabilities, ...descriptor.channels.flatMap(channel => channel.capabilities)].map(item => item.id));
  for (const channel of state.channels) if (!channels.has(channel.id)) throw new TypeError(`state: undeclared channel ${channel.id}`);
  for (const capability of state.capabilities) if (!capabilities.has(capability.id)) throw new TypeError(`state: undeclared capability ${capability.id}`);
  if (state.operation === 'disposed') throw new TypeError('disposed state cannot remain registered');
}

export function prepareUpdate(record, descriptorInput, stateInput, descriptorRevision) {
  const descriptor = descriptorInput ? normalizeDeviceDescriptor(descriptorInput) : record.descriptor;
  const state = stateInput ? validateRuntimeTransition(record.state, stateInput) : normalizeRuntimeState(record.state);
  if (descriptorInput) {
    if (!Number.isSafeInteger(descriptorRevision) || descriptorRevision <= record.descriptorRevision) throw new TypeError('descriptor: stale revision');
    if (descriptor.identity.runtimeId !== record.descriptor.identity.runtimeId || descriptor.identity.providerId !== record.descriptor.identity.providerId || descriptor.identity.providerDeviceId !== record.descriptor.identity.providerDeviceId || descriptor.identity.persistentId !== record.descriptor.identity.persistentId || descriptor.identity.persistentScope !== record.descriptor.identity.persistentScope || descriptor.origin !== record.descriptor.origin) throw new TypeError('descriptor: identity and origin cannot change');
  }
  checkConsistency(descriptor, state);
  return { descriptor, state, descriptorRevision: descriptorInput ? descriptorRevision : record.descriptorRevision };
}
