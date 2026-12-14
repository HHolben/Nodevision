// Nodevision/ApplicationSystem/public/DeviceManagement/DiscoveryReconcile.mjs
// This module reconciles provider-local discovery observations into the device registry without merging identities across providers.

import { normalizeDeviceDescriptor } from './Descriptor.mjs';
import { externalId } from './RegistryIdentity.mjs';

export function createDiscoveryReconciler(handle, adapterId, clock = Date.now) {
  const records = new Map(); let observed = new Set();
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
      channels: record.enrolledChannels || item.descriptor.channels.map(channel => ({ ...channel, id: record.channels[channel.id] || channel.id })) };
    if (JSON.stringify(descriptor) !== JSON.stringify(record.descriptor)) {
      handle.replaceDescriptor(record.runtimeId, descriptor, record.revision + 1);
      record.descriptor = descriptor;
      record.revision++;
    }
  }
  return {
    observedRuntimeIds() { return new Set(observed); },
    // This lookup is held by the trusted discovery owner; public registry snapshots remain redacted.
    localIdentity(runtimeId) {
      for (const [localId, record] of records) if (record.runtimeId === runtimeId && !record.missing) return localId;
      return null;
    },
    configureMicrophone(runtimeId, count) {
      if (![1, 2].includes(count)) throw new TypeError('Select one or two microphone channels');
      const entry = [...records.entries()].find(([, record]) => record.runtimeId === runtimeId && !record.missing);
      if (!entry) throw new Error('Selected microphone is stale');
      const [localId, record] = entry; let pair;
      try { pair = JSON.parse(localId); } catch { throw new Error('Selected microphone identity is invalid'); }
      if (pair?.[0] !== 'audioinput' || !pair[1] || ['default', 'communications'].includes(pair[1]) || record.state.availability !== 'available') throw new Error('Select an available specific microphone');
      if (record.enrolledChannels?.length === count) return record.enrolledChannels.map(channel => channel.id);
      const channels = Array.from({ length: count }, (_, index) => ({ id: `input-${index + 1}`, direction: 'input', unit: 'normalized', representation: { kind: 'sampled-signal' }, capabilities: [{ id: 'acquisition.sampled-signal', support: 'adapter' }] }));
      const descriptor = { ...record.descriptor, channels };
      const state = { ...nextState(record, 'available'), connection: 'connected', operation: 'ready', capabilities: [{ id: 'acquisition.sampled-signal', status: 'available' }], channels: channels.map(channel => ({ id: channel.id, availability: 'available' })) };
      handle.replaceDescriptor(runtimeId, descriptor, record.revision + 1, state);
      record.descriptor = descriptor; record.state = state; record.revision++; record.enrolledChannels = channels;
      return channels.map(channel => channel.id);
    },
    reconcile(observations, complete) {
      const seen = new Set(), current = new Set(); let invalid = 0; let accepted = 0;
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
          current.add(records.get(item.localId).runtimeId);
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
      observed = current; return { accepted, invalid };
    },
    clear() { records.clear(); observed.clear(); }
  };
}
