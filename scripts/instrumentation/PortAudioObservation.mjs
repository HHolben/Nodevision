// Convert a standalone PortAudio listing into conservative DMS observations; this grants no device access.
import { normalizeDeviceDescriptor } from '../../ApplicationSystem/public/DeviceManagement/Descriptor.mjs';

export function portAudioObservation(item) {
  if (!item || !Number.isSafeInteger(item.index) || item.index < 0 || typeof item.name !== 'string' || !item.name.trim() || item.name.length > 256 ||
      typeof item.host_api !== 'string' || !item.host_api.trim() || item.host_api.length > 128 || !Number.isSafeInteger(item.max_input_channels) || item.max_input_channels < 0 || item.max_input_channels > 1024 ||
      !Number.isSafeInteger(item.max_output_channels) || item.max_output_channels < 0 || item.max_output_channels > 1024 || (!item.max_input_channels && !item.max_output_channels) ||
      !Number.isFinite(item.default_sample_rate) || item.default_sample_rate <= 0) throw TypeError('Invalid PortAudio observation.');
  // PortAudio indices are ephemeral. Include the observed name so a changed endpoint at the
  // same index is never silently treated as the old endpoint; this is still not stable identity.
  const providerId = 'engineering.portaudio', localId = JSON.stringify([item.host_api, item.index, item.name]);
  const channels = [];
  if (item.max_input_channels) channels.push({ id: 'input', direction: 'input', representation: { kind: 'sampled-signal' }, capabilities: [{ id: 'acquisition.sampled-signal', support: 'potential' }] });
  if (item.max_output_channels) channels.push({ id: 'output', direction: 'output', representation: { kind: 'sampled-signal' }, capabilities: [{ id: 'generation.sampled-signal', support: 'potential' }] });
  const classifications = [...(item.max_input_channels ? ['device.audio.input'] : []), ...(item.max_output_channels ? ['device.audio.output'] : [])];
  const descriptor = normalizeDeviceDescriptor({ schemaVersion: '1.0', identity: { providerId, runtimeId: 'observation', providerDeviceId: localId }, name: item.name,
    origin: 'unknown', classifications, capabilities: [], channels,
    metadata: { backend: item.host_api, defaultSampleRate: item.default_sample_rate, maxInputChannels: item.max_input_channels, maxOutputChannels: item.max_output_channels,
      limitations: 'Enumeration does not establish physical origin, endpoint stability, rates, channel availability or acquisition permission.' } });
  const state = { schemaVersion: '1.0', providerId, runtimeId: 'observation', revision: 1, observedAt: Date.now(), availability: 'unknown', connection: 'unknown',
    operation: 'unknown', authorization: 'unknown', capabilities: [], channels: channels.map(channel => ({ id: channel.id, availability: 'unknown' })) };
  return Object.freeze({ localId, descriptor, state });
}
