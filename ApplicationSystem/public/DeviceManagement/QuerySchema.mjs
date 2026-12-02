// Nodevision/ApplicationSystem/public/DeviceManagement/QuerySchema.mjs
// This module validates declarative registry queries so unsupported filters cannot silently broaden results.

import { choice, list, normalize, object } from './ContractTools.mjs';

const schema = object({
  providerId: 'string', origins: list(choice('physical', 'virtual', 'simulated', 'unknown')),
  classifications: list('identifier'), transport: 'identifier', capabilities: list('identifier'),
  optionalCapabilities: list('identifier'), capabilitySupport: choice('declared', 'hardware', 'adapter', 'potential', 'available'),
  availability: choice('available', 'unavailable', 'unknown', 'unsupported'),
  connection: choice('connected', 'disconnected', 'connecting', 'disconnecting', 'unknown', 'unsupported'),
  authorizationObservation: choice('authorized', 'denied', 'prompt-required', 'unknown', 'unsupported'),
  direction: choice('input', 'output', 'bidirectional'), representation: 'string', quantity: 'string', unit: 'string',
  channelAvailability: choice('available', 'unavailable', 'unknown', 'unsupported')
});

export function normalizeRegistryQuery(input) {
  return normalize(input, schema);
}
