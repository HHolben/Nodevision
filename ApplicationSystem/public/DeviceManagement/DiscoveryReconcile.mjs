// Nodevision/ApplicationSystem/public/DeviceManagement/DiscoveryReconcile.mjs
// This module reconciles provider-local discovery observations into the device registry without merging identities across providers.

import { normalizeDeviceDescriptor } from './Descriptor.mjs';
import { externalId } from './RegistryIdentity.mjs';

export function createDiscoveryReconciler(handle, adapterId, clock = Date.now) {
  const records = new Map();
  function nextState(record, availability) {
    return { ...record.state, revision: record.state.revision + 1, observedAt: Math.max(record.state.observedAt, clock()), availability };
  }
  function register(item) {
    const state = { schemaVersion: '1.0', providerId: item.descriptor.identity.providerId, runtimeId: item.descriptor.identity.runtimeId,
      revision: 1, observedAt: clock(), availability: 'available', connection: 'unknown', operation: 'unknown', authorization: 'unknown', capabilities: [],
      channels: item.descriptor.channels.map(channel => ({ id: channel.id, availability: 'unknown' })) };
    const result = handle.registerDevice(adapterId, item.descriptor, state);
    const descriptor = { ...item.descriptor, identity: { ...item.descriptor.identity, runtimeId: result.runtimeId },
      channels: item.descriptor.channels.map(channel => ({ ...channel, id: result.channels[channel.id] })) };
    const currentState = { ...state, runtimeId: result.runtimeId, channels: state.channels.map(channel => ({ ...channel, id: result.channels[channel.id] })) };
    records.set(item.localId, { runtimeId: result.runtimeId, descriptor, state: currentState, channels: result.channels, revision: 1, missing: false });
  }
  function update(item, record) {
    if (record.missing) {
      handle.deregisterDevice(record.runtimeId);
      records.delete(item.localId);
      register(item);
      return;
    }
    const descriptor = { ...item.descriptor, identity: { ...item.descriptor.identity, runtimeId: record.runtimeId },
      channels: item.descriptor.channels.map(channel => ({ ...channel, id: record.channels[channel.id] || channel.id })) };
    if (JSON.stringify(descriptor) !== JSON.stringify(record.descriptor)) {
      handle.replaceDescriptor(record.runtimeId, descriptor, record.revision + 1);
      record.descriptor = descriptor;
      record.revision++;
    }
  }
  return {
    reconcile(observations, complete) {
      const seen = new Set(); let invalid = 0; let accepted = 0;
      for (const item of observations) {
        try {
          externalId(item.localId, 'discovery identity');
          if (seen.has(item.localId)) throw new TypeError('duplicate discovery identity');
          seen.add(item.localId);
          const descriptor = normalizeDeviceDescriptor(item.descriptor);
          if (descriptor.identity.providerDeviceId !== item.localId) throw new TypeError('discovery identity mismatch');
          const validated = { localId: item.localId, descriptor };
          const record = records.get(item.localId);
          if (record) update(validated, record); else register(validated);
          accepted++;
        } catch { invalid++; }
      }
      if (complete && !invalid) for (const [localId, record] of records) {
        if (seen.has(localId) || record.missing) continue;
        const state = nextState(record, 'unavailable');
        handle.updateState(record.runtimeId, state);
        record.state = state;
        record.missing = true;
      }
      return { accepted, invalid };
    },
    clear() { records.clear(); }
  };
}
