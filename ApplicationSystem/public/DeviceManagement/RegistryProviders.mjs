// Nodevision/ApplicationSystem/public/DeviceManagement/RegistryProviders.mjs
// This module validates trusted provider declarations and manages provider-scoped adapter and implementation registrations.

import { checkRef, choice, list, normalize, object } from './ContractTools.mjs';
import { externalId } from './RegistryIdentity.mjs';
import { normalizeDeviceDefinition } from './Definition.mjs';
import { copyJson } from './ValidateValue.mjs';
import { assertBoundedData } from './RegistryBounds.mjs';
import { validateDefinitionGraph } from './RegistryDefinitions.mjs';

const schema = object({ id: 'string', externalId: 'string', name: 'string', interfaceVersion: choice('1.0'), origins: list(choice('physical', 'virtual', 'simulated', 'unknown')), transports: list('identifier'), implementationTypes: list('identifier'), operations: list('identifier'), discovery: choice('none', 'manual', 'automatic', 'unknown'), lifecycle: 'string' }, ['id', 'name', 'interfaceVersion', 'origins', 'transports', 'implementationTypes', 'operations', 'discovery']);
const adapterSchema = object({ id: 'string', name: 'string', interfaceVersion: choice('1.0') }, ['id', 'name', 'interfaceVersion']);

export function createProviderOperations(context, devices) {
  const { providers, records, events } = context;
  function register(input, implementations = {}) {
    events.assertMutable(); context.assertActive();
    assertBoundedData(input);
    const info = normalize(input, schema);
    checkRef(info.id, 'provider.id');
    const external = externalId(info.externalId ?? info.id, 'provider.externalId');
    if (providers.size >= 256) throw new Error('provider limit reached');
    if ([...providers.values()].some(item => [item.id, item.externalId].includes(info.id) || [item.id, item.externalId].includes(external))) throw new Error('provider identity already registered');
    if (new Set(info.implementationTypes).size !== info.implementationTypes.length) throw new Error('duplicate implementation type');
    const implementationMap = new Map();
    for (const type of info.implementationTypes) {
      if (!Object.hasOwn(implementations, type) || typeof implementations[type] !== 'function') throw new TypeError(`trusted implementation missing: ${type}`);
      implementationMap.set(type, implementations[type]);
    }
    if (Object.keys(implementations).some(type => !implementationMap.has(type))) throw new TypeError('undeclared trusted implementation');
    delete info.externalId;
    if (info.implementationTypes.length > 256) throw new RangeError('implementation type limit reached');
    const provider = { id: info.id, externalId: external, info, implementations: implementationMap, adapters: new Map(), definitions: new Map() };
    providers.set(info.id, provider);
    events.emit({ type: 'provider.registered', provider: copyJson(info) });
    return handle(provider);
  }
  function active(provider) {
    context.assertActive();
    if (providers.get(provider.id) !== provider) throw new Error('provider is not registered');
  }
  function removeAdapter(provider, id) {
    events.assertMutable(); active(provider);
    const adapter = provider.adapters.get(id);
    if (!adapter) return false;
    for (const record of [...records.values()]) if (record.provider === provider && record.adapterId === id) devices.remove(provider, record.descriptor.identity.runtimeId);
    provider.adapters.delete(id);
    try { events.protect(() => adapter.dispose?.()); } catch { /* Cleanup errors do not retain the adapter or its devices. */ }
    return true;
  }
  function remove(provider, failed = false) {
    events.assertMutable(); active(provider);
    for (const id of [...provider.adapters.keys()]) removeAdapter(provider, id);
    providers.delete(provider.id);
    provider.implementations.clear(); provider.definitions.clear();
    events.emit({ type: failed ? 'provider.failed' : 'provider.deregistered', provider: copyJson(provider.info) });
  }
  function handle(provider) {
    return Object.freeze({
      registerAdapter(input, dispose) {
        events.assertMutable(); active(provider);
        if (provider.adapters.size >= 256) throw new RangeError('adapter limit reached');
        assertBoundedData(input);
        const adapter = normalize(input, adapterSchema); checkRef(adapter.id, 'adapter.id');
        if (dispose !== undefined && typeof dispose !== 'function') throw new TypeError('adapter dispose must be a function');
        if (provider.adapters.has(adapter.id)) throw new Error('adapter already registered');
        provider.adapters.set(adapter.id, { info: adapter, dispose });
      },
      deregisterAdapter(id) { return removeAdapter(provider, id); },
      registerDevice(adapterId, descriptor, state, definitionId) { return devices.register(provider, adapterId, descriptor, state, definitionId); },
      updateState(id, state) { return devices.update(provider, id, null, state); },
      replaceDescriptor(id, descriptor, revision, state) { return devices.update(provider, id, descriptor, state, revision); },
      deregisterDevice(id) { return devices.remove(provider, id); },
      lookupLocal(id) { return devices.byLocalId(provider, id); },
      registerDefinition(input) {
        events.assertMutable(); active(provider);
        if (provider.definitions.size >= 4096) throw new RangeError('definition limit reached');
        assertBoundedData(input);
        const definition = normalizeDeviceDefinition(input);
        if (!provider.info.origins.includes(definition.origin)) throw new Error('provider does not support definition origin');
        if (definition.providerId !== provider.id || !provider.implementations.has(definition.typeId)) throw new Error('definition has no trusted provider implementation');
        if (provider.definitions.has(definition.definitionId)) throw new Error('definition already registered');
        validateDefinitionGraph(providers, definition);
        provider.definitions.set(definition.definitionId, definition);
      },
      resolveImplementation(type) { active(provider); if (!provider.implementations.has(type)) throw new Error('unknown trusted implementation'); return provider.implementations.get(type); },
      deregister() { if (providers.get(provider.id) === provider) remove(provider); },
      fail() { if (providers.get(provider.id) === provider) remove(provider, true); }
    });
  }
  return { register, remove };
}
