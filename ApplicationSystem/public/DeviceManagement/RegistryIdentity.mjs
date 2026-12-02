// Nodevision/ApplicationSystem/public/DeviceManagement/RegistryIdentity.mjs
// This module maps legacy provider identifiers and channel identifiers into safe registry-scoped references without changing external values.

import { copyJson } from './ValidateValue.mjs';
import { normalizeDeviceDescriptor } from './Descriptor.mjs';
import { normalizeRuntimeState } from './RuntimeState.mjs';

export function externalId(value, path) {
  if (typeof value !== 'string' || !value.trim() || value.length > 512 || /[\x00-\x1f\x7f]/.test(value)) {
    throw new TypeError(`${path}: expected a bounded, nonempty external identifier without control characters`);
  }
  return value;
}

function safeChannel(value) {
  return /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/.test(value);
}

export function prepareRegistration(provider, descriptorInput, stateInput, runtimeId) {
  const descriptor = normalizeDeviceDescriptor(descriptorInput);
  const oldIdentity = descriptor.identity;
  if (oldIdentity.providerId !== provider.externalId && oldIdentity.providerId !== provider.id) throw new TypeError('descriptor: provider identity mismatch');
  const localId = externalId(oldIdentity.providerDeviceId ?? oldIdentity.runtimeId, 'provider device identity');
  externalId(oldIdentity.runtimeId, 'descriptor runtime identity');
  const state = copyJson(stateInput);
  if (state?.runtimeId !== oldIdentity.runtimeId || state?.providerId !== oldIdentity.providerId) throw new TypeError('state: input identity does not match descriptor');
  const original = descriptor.channels.map(item => externalId(item.id, 'channel identity'));
  const occupied = new Set(original.filter(safeChannel));
  const channelMap = new Map();
  let index = 0;
  for (const id of original) {
    let mapped = id;
    if (!safeChannel(id)) {
      do { mapped = `channel-${++index}`; } while (occupied.has(mapped));
      occupied.add(mapped);
    }
    channelMap.set(id, mapped);
  }
  for (const channel of descriptor.channels) channel.id = channelMap.get(channel.id);
  if (!Array.isArray(state.channels)) throw new TypeError('state.channels: expected array');
  for (const channel of state.channels) {
    if (!channelMap.has(channel.id)) throw new TypeError('state: undeclared channel');
    channel.id = channelMap.get(channel.id);
  }
  descriptor.identity = { ...oldIdentity, providerId: provider.id, runtimeId };
  state.providerId = provider.id;
  state.runtimeId = runtimeId;
  return { descriptor: normalizeDeviceDescriptor(descriptor), state: normalizeRuntimeState(state), localId, channelMap };
}
