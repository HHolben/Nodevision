// Nodevision/ApplicationSystem/public/DeviceManagement/RegistryQueries.mjs
// This module filters registered devices and channels using declared capabilities and independently observed runtime state.

export function capabilities(record, channel, mode) {
  const declarations = channel ? channel.capabilities : [...record.descriptor.capabilities, ...record.descriptor.channels.flatMap(item => item.capabilities)];
  if (mode === 'available' && channel && !record.state.channels.some(item => item.id === channel.id && item.availability === 'available')) return [];
  if (mode === 'available') return declarations.filter(item => item.support === 'adapter' && record.state.capabilities.some(state => state.id === item.id && state.status === 'available'));
  return mode === 'hardware' || mode === 'adapter' || mode === 'potential' ? declarations.filter(item => item.support === mode) : declarations;
}

function includesAll(items, required = []) {
  return required.every(id => items.some(item => item.id === id));
}

export function matchesDevice(record, query = {}) {
  const descriptor = record.descriptor;
  const state = record.state;
  if (query.providerId && descriptor.identity.providerId !== query.providerId) return false;
  if (query.origins && !query.origins.includes(descriptor.origin)) return false;
  if (query.classifications && !query.classifications.every(id => descriptor.classifications.includes(id))) return false;
  if (query.transport && !descriptor.transports?.includes(query.transport)) return false;
  if (query.availability && state.availability !== query.availability) return false;
  if (query.connection && state.connection !== query.connection) return false;
  if (query.authorizationObservation && state.authorization !== query.authorizationObservation) return false;
  return includesAll(capabilities(record, null, query.capabilitySupport), query.capabilities);
}

export function matchesChannel(record, channel, query = {}) {
  if (!matchesDevice(record, { ...query, capabilities: undefined })) return false;
  if (query.direction && channel.direction !== query.direction && channel.direction !== 'bidirectional') return false;
  if (query.representation && channel.representation.kind !== query.representation) return false;
  if (query.quantity && channel.quantity !== query.quantity) return false;
  if (query.unit && channel.unit !== query.unit) return false;
  if (query.channelAvailability && !record.state.channels.some(item => item.id === channel.id && item.availability === query.channelAvailability)) return false;
  return includesAll(capabilities(record, channel, query.capabilitySupport), query.capabilities);
}
