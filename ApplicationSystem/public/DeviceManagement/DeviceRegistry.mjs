// Nodevision/ApplicationSystem/public/DeviceManagement/DeviceRegistry.mjs
// This module creates an application-owned device registry with separate trusted administration and read-only consumer interfaces.

import { createRegistryEvents } from './RegistryEvents.mjs';
import { createDeviceOperations } from './RegistryDevices.mjs';
import { createProviderOperations } from './RegistryProviders.mjs';
import { deviceSnapshot } from './RegistrySnapshots.mjs';
import { capabilities, matchesChannel, matchesDevice } from './RegistryQueries.mjs';
import { copyJson } from './ValidateValue.mjs';
import { normalizeRegistryQuery } from './QuerySchema.mjs';
import { assertBoundedData } from './RegistryBounds.mjs';

// The owner must keep the admin interface and returned provider handles away from untrusted documents.
export function createDeviceRegistry() {
  let disposed = false;
  if (!globalThis.crypto?.getRandomValues) throw new Error('secure random source is required for registry identity');
  const nonce = globalThis.crypto.getRandomValues(new Uint32Array(4));
  const identityPrefix = `device-${Array.from(nonce, value => value.toString(16).padStart(8, '0')).join('')}`;
  const context = { records: new Map(), providers: new Map(), events: createRegistryEvents(), nextDeviceId: 0, identityPrefix,
    assertActive() { if (disposed) throw new Error('registry is disposed'); } };
  const devices = createDeviceOperations(context);
  const providers = createProviderOperations(context, devices);
  const snapshot = record => deviceSnapshot(context.records, record, context.providers);
  const reader = Object.freeze({
    get(id) { context.assertActive(); const record = context.records.get(id); return record ? snapshot(record) : null; },
    list() { context.assertActive(); return [...context.records.values()].map(snapshot); },
    query(query = {}) {
      context.assertActive();
      assertBoundedData(query);
      query = normalizeRegistryQuery(query);
      return [...context.records.values()].filter(record => matchesDevice(record, query) && (!['direction', 'representation', 'quantity', 'unit', 'channelAvailability'].some(field => query[field] !== undefined) || record.descriptor.channels.some(channel => matchesChannel(record, channel, query))) && (query.capabilitySupport !== 'available' || snapshot(record).composition.status === 'resolved')).map(record => ({ ...snapshot(record), matchedOptionalCapabilities: (query.optionalCapabilities || []).filter(id => capabilities(record, null, query.capabilitySupport).some(item => item.id === id)) }));
    },
    queryChannels(query = {}) {
      context.assertActive();
      assertBoundedData(query);
      query = normalizeRegistryQuery(query);
      return [...context.records.values()].filter(record => query.capabilitySupport !== 'available' || snapshot(record).composition.status === 'resolved').flatMap(record => record.descriptor.channels
        .filter(channel => matchesChannel(record, channel, query))
        .map(channel => ({ device: snapshot(record), channel: copyJson(snapshot(record).descriptor.channels.find(item => item.id === channel.id)), matchedOptionalCapabilities: (query.optionalCapabilities || []).filter(id => capabilities(record, channel, query.capabilitySupport).some(item => item.id === id)) })));
    },
    getProvider(id) { context.assertActive(); const provider = context.providers.get(id); return provider ? copyJson(provider.info) : null; },
    listProviders() { context.assertActive(); return [...context.providers.values()].map(provider => copyJson(provider.info)); },
    listAdapters(providerId) {
      context.assertActive();
      const provider = context.providers.get(providerId);
      return provider ? [...provider.adapters.values()].map(adapter => copyJson(adapter.info)) : [];
    },
    getAdapter(providerId, adapterId) {
      context.assertActive();
      const adapter = context.providers.get(providerId)?.adapters.get(adapterId);
      return adapter ? copyJson(adapter.info) : null;
    },
    subscribe(listener) { context.assertActive(); return context.events.subscribe(listener); }
  });
  const admin = Object.freeze({
    registerProvider(info, implementations) { return providers.register(info, implementations); },
    dispose() {
      if (disposed) return;
      context.events.assertMutable();
      for (const provider of [...context.providers.values()]) providers.remove(provider);
      disposed = true;
      context.events.emit({ type: 'registry.disposed' });
      context.events.clear();
    }
  });
  return Object.freeze({ reader, admin });
}
