// Nodevision/ApplicationSystem/public/DeviceManagement/RegistryDevices.mjs
// This module commits provider-scoped device registration, state updates, descriptor replacement, and deregistration.

import { prepareRegistration, externalId } from './RegistryIdentity.mjs';
import { checkConsistency, prepareUpdate } from './RegistryConsistency.mjs';
import { validateComposition } from './RegistryComposition.mjs';
import { deviceSnapshot } from './RegistrySnapshots.mjs';
import { normalizeInstanceReference } from './InstanceReference.mjs';
import { assertBoundedData } from './RegistryBounds.mjs';

function checkBounds(descriptor, state) {
  if (descriptor.channels.length > 256 || descriptor.capabilities.length > 256 || (descriptor.composition?.components.length || 0) > 256 || JSON.stringify([descriptor, state]).length > 1048576) {
    throw new RangeError('device descriptor or state exceeds registry limits');
  }
}

export function createDeviceOperations(context) {
  const { records, events } = context;
  function assertActive(provider) {
    context.assertActive();
    if (context.providers.get(provider.id) !== provider) throw new Error('provider is not registered');
  }
  function owned(provider, id) {
    assertActive(provider);
    const record = records.get(id);
    if (!record || record.provider !== provider) throw new Error('device not found for provider');
    return record;
  }
  function notify(type, record) {
    events.emit({ type, device: deviceSnapshot(records, record, context.providers) });
  }
  function register(provider, adapterId, descriptor, state, definitionId) {
    events.assertMutable();
    assertActive(provider);
    if (!provider.adapters.has(adapterId)) throw new Error('adapter is not registered for provider');
    if (records.size >= 4096) throw new Error('registry device limit reached');
    assertBoundedData(descriptor);
    assertBoundedData(state);
    const runtimeId = `${context.identityPrefix}-${++context.nextDeviceId}`;
    const prepared = prepareRegistration(provider, descriptor, state, runtimeId);
    if (!provider.info.origins.includes(prepared.descriptor.origin)) throw new TypeError('provider does not support device origin');
    if ([...records.values()].some(item => item.provider === provider && item.localId === prepared.localId)) throw new Error('provider device identity already registered');
    checkBounds(prepared.descriptor, prepared.state);
    checkConsistency(prepared.descriptor, prepared.state);
    validateComposition(records, runtimeId, prepared.descriptor);
    let definition = null;
    if (definitionId !== undefined) {
      const saved = provider.definitions.get(definitionId);
      if (!saved) throw new Error('definition is not registered');
      if (saved.origin !== prepared.descriptor.origin) throw new Error('definition origin mismatch');
      definition = normalizeInstanceReference({ schemaVersion: '1.0', definitionId, definitionProviderId: provider.id, runtimeId, providerId: provider.id });
    }
    const record = { ...prepared, provider, adapterId, definition, descriptorRevision: 1 };
    records.set(runtimeId, record);
    notify('device.registered', record);
    return { runtimeId, channels: Object.fromEntries(prepared.channelMap) };
  }
  function update(provider, id, descriptor, state, revision) {
    events.assertMutable();
    const record = owned(provider, id);
    if (descriptor) assertBoundedData(descriptor);
    if (state) assertBoundedData(state);
    const next = prepareUpdate(record, descriptor, state, revision);
    checkBounds(next.descriptor, next.state);
    validateComposition(records, id, next.descriptor);
    Object.assign(record, next);
    notify(descriptor ? 'device.descriptor-changed' : 'device.state-changed', record);
    return deviceSnapshot(records, record, context.providers);
  }
  function remove(provider, id) {
    events.assertMutable();
    const record = owned(provider, id);
    records.delete(id);
    notify('device.deregistered', record);
  }
  function byLocalId(provider, id) {
    assertActive(provider);
    externalId(id, 'provider device identity');
    const record = [...records.values()].find(item => item.provider === provider && item.localId === id);
    return record ? deviceSnapshot(records, record, context.providers) : null;
  }
  return { register, update, remove, byLocalId };
}
