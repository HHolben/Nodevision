// Nodevision/ApplicationSystem/public/DeviceManagement/AuthorizedRecordingCatalog.mjs
// Project an already authorized, provider-scoped DMS consumer into recording choices without discovering or granting access.

function project(snapshot) {
  const { descriptor: device, state, descriptorRevision } = snapshot;
  const inputs = device.channels.filter(channel => channel.direction !== 'output' && channel.representation.kind === 'sampled-signal' && channel.capabilities.some(cap => cap.id === 'acquisition.sampled-signal'));
  if (!inputs.length && device.endpoint?.kind !== 'audioinput') return null;
  const supported = inputs.filter(channel => channel.capabilities.some(cap => cap.id === 'acquisition.sampled-signal' && cap.support === 'adapter'));
  const available = supported.filter(channel => state.channels.some(item => item.id === channel.id && item.availability === 'available'));
  let availability = 'available';
  if (state.availability !== 'available' || state.connection === 'disconnected' || state.operation === 'disposed') availability = 'unavailable';
  else if (!inputs.length) availability = 'unsupported';
  else if (!supported.length) availability = 'needs-enrollment';
  else if (!state.capabilities.some(capability => capability.id === 'acquisition.sampled-signal' && capability.status === 'available')) availability = 'unsupported';
  else if (state.connection !== 'connected' || state.operation !== 'ready' || ['owned', 'reserved'].includes(state.resource?.status) || !available.length) availability = 'unavailable';
  return Object.freeze({ id: device.identity.runtimeId, instanceId: `${device.identity.providerId}:${device.identity.runtimeId}:${descriptorRevision}`,
    name: device.name || 'Unnamed input', origin: device.origin, availability, connection: state.connection, operation: state.operation,
    authorization: state.authorization || 'unknown', adapterImplemented: supported.length > 0, channels: Object.freeze(available.map(channel => channel.id)), channelUnits: Object.freeze(available.map(channel => channel.unit)),
    endpointKind: device.endpoint?.kind || null, defaultRole: device.endpoint?.defaultRole || null });
}

export function createAuthorizedRecordingCatalog(consumer) {
  let disposed = false;
  const listeners = new Set();
  const unsubscribe = consumer.subscribe(event => { if (!disposed) for (const listener of [...listeners]) { try { listener(event); } catch { /* One observer cannot block invalidation. */ } } });
  return Object.freeze({
    list() { if (disposed) return []; try { return consumer.list().map(project).filter(Boolean); } catch { return []; } },
    subscribe(listener) { if (disposed || typeof listener !== 'function') throw new TypeError('Active catalog and listener required'); listeners.add(listener); return () => listeners.delete(listener); },
    dispose() { if (disposed) return; disposed = true; unsubscribe(); listeners.clear(); }
  });
}
