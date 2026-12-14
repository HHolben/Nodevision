// Nodevision/ApplicationSystem/public/DeviceManagement/PortAudioTrustedCapture.mjs
// This module registers reviewed PortAudio capture with the trusted device service.
// Explicit trusted engineering enrollment; registration does not grant capture permission.
import { portAudioObservation } from './PortAudioObservation.mjs';
import { createPortAudioStreamAdapter } from './PortAudioStreamAdapter.mjs';

export function registerPortAudioCapture(trusted, selection, channels, { origin = 'unknown', spawnProcess: defaultSpawn, workerPath } = {}) {
  if (!trusted?.registryAdmin || typeof trusted.openSampledSignalSession !== 'function' || typeof trusted.prepareAcquisitionReview !== 'function' || ![1, 2].includes(channels) || !['unknown', 'simulated'].includes(origin) || typeof defaultSpawn !== 'function') throw TypeError('Trusted DMS service, worker launcher and one or two channels are required');
  const observation = portAudioObservation(selection);
  selection = Object.freeze({ index: selection.index, name: selection.name, host_api: selection.host_api, max_input_channels: selection.max_input_channels,
    max_output_channels: selection.max_output_channels, default_sample_rate: selection.default_sample_rate });
  if (selection.max_input_channels < channels) throw Error('Selected endpoint has insufficient input channels');
  const providerId = 'engineering.portaudio.capture', adapterId = 'pcm-input';
  const provider = trusted.registryAdmin.registerProvider({ id: providerId, name: 'Trusted PortAudio capture', interfaceVersion: '1.0', origins: [origin], transports: [], implementationTypes: [], operations: [], discovery: 'manual' });
  try {
    provider.registerAdapter({ id: adapterId, name: 'PortAudio PCM input', interfaceVersion: '1.0' });
    const inputChannels = Array.from({ length: channels }, (_, index) => ({ id: `input-${index + 1}`, direction: 'input', unit: 'normalized', representation: { kind: 'sampled-signal' }, capabilities: [{ id: 'acquisition.sampled-signal', support: 'adapter' }] }));
    const descriptor = { ...observation.descriptor, origin, identity: { ...observation.descriptor.identity, providerId }, channels: inputChannels };
    const state = { ...observation.state, providerId, availability: 'available', connection: 'connected', operation: 'ready', capabilities: [{ id: 'acquisition.sampled-signal', status: 'available' }], channels: inputChannels.map(channel => ({ id: channel.id, availability: 'available' })) };
    const registration = provider.registerDevice(adapterId, descriptor, state);
    const ids = inputChannels.map(channel => registration.channels[channel.id]);
    let disposed = false, missing = false; const listeners = new Set();
    function captureIds(requested) {
      const selected = requested === undefined ? ids : requested;
      // PortAudio's worker opens the first N device channels; it cannot map an
      // arbitrary channel to mono. Never mislabel a right-channel request as left.
      if (!Array.isArray(selected) || !selected.length || selected.length > ids.length || selected.some((id, index) => id !== ids[index])) throw Error('PortAudio supports the first input channel or both input channels in order');
      return [...selected];
    }
    function invalidate(reason = 'Input became unavailable') {
      if (missing || disposed) return;
      missing = true;
      provider.updateState(registration.runtimeId, { ...state, runtimeId: registration.runtimeId, revision: state.revision + 1, observedAt: Math.max(Date.now(), state.observedAt),
        availability: 'unavailable', connection: 'disconnected', operation: 'inactive', capabilities: [], channels: ids.map(id => ({ id, availability: 'unavailable' })) });
      for (const listener of [...listeners]) { try { listener(String(reason).slice(0, 512)); } catch { /* Observers cannot prevent invalidation. */ } }
    }
    return Object.freeze({
      runtimeId: registration.runtimeId, channelIds: Object.freeze(ids), selectedIndex: selection.index,
      subscribeInvalidation(listener) { if (disposed || typeof listener !== 'function') throw TypeError('Active enrollment and listener required'); listeners.add(listener); return () => listeners.delete(listener); },
      invalidate,
      reconcile(listing, { verifiedBusyInput = false } = {}) {
        if (disposed) throw Error('PortAudio enrollment disposed');
        if (!listing || listing.backend !== 'PortAudio / python-sounddevice' || !Array.isArray(listing.devices) || listing.devices.length > 1024) throw TypeError('MALFORMED_DISCOVERY: A complete PortAudio listing is required');
        const indices = new Set();
        for (const item of listing.devices) {
          if (!item || !Number.isSafeInteger(item.index) || item.index < 0) throw Error('MALFORMED_DISCOVERY: Invalid PortAudio device index in complete listing');
          if (indices.has(item.index)) throw Error('MALFORMED_DISCOVERY: Ambiguous duplicate device index');
          indices.add(item.index);
        }
        const candidate = listing.devices.find(item => item.index === selection.index);
        if (!candidate) invalidate(`ENDPOINT_DISAPPEARED: Selected endpoint index ${selection.index} became unavailable`);
        else if (candidate.name !== selection.name || candidate.host_api !== selection.host_api)
          invalidate(`IDENTITY_MISMATCH: Selected endpoint changed: ${JSON.stringify({ expected: { index: selection.index, name: selection.name, host_api: selection.host_api }, observed: { index: candidate.index, name: candidate.name, host_api: candidate.host_api } })}`);
        else if (listing.devices.some(item => item.index !== selection.index && item.name === selection.name && item.host_api === selection.host_api && item.max_input_channels > 0))
          invalidate('AMBIGUOUS_ENDPOINT: Multiple inputs have the same PortAudio name and backend');
        else if (!Number.isSafeInteger(candidate.max_input_channels) || candidate.max_input_channels < 0 || candidate.max_input_channels > 1024)
          throw Error(`MALFORMED_DISCOVERY: Invalid input capability ${JSON.stringify(candidate.max_input_channels)}`);
        else if (['unavailable', 'disconnected', 'lost'].includes(candidate.availability) || ['disconnected', 'lost'].includes(candidate.connection))
          invalidate(`RUNTIME_UNAVAILABLE: Input availability ${JSON.stringify(candidate.availability)}, connection ${JSON.stringify(candidate.connection)}`);
        else if (candidate.max_input_channels !== selection.max_input_channels && !(candidate.max_input_channels === 0 && verifiedBusyInput === true))
          invalidate(`INPUT_CAPABILITY_CHANGED: Selected endpoint changed: max_input_channels ${selection.max_input_channels} -> ${candidate.max_input_channels}`);
        else if (candidate.max_output_channels !== selection.max_output_channels || candidate.default_sample_rate !== selection.default_sample_rate)
          invalidate('ENDPOINT_CAPABILITY_CHANGED: Output capability or default sample rate changed');
        // A returned or replaced endpoint requires fresh enrollment and grants.
        return !missing;
      },
      createSession({ principal, sampleRate, frames, onUpdate, onSamples, spawnProcess, channelIds } = {}) {
        if (disposed || missing) throw Error('PortAudio enrollment disposed or stale');
        const capture = captureIds(channelIds), adapter = createPortAudioStreamAdapter({ runtimeId: registration.runtimeId, selection, channelIds: capture, spawnProcess: spawnProcess || defaultSpawn, ...(workerPath ? { workerPath } : {}) });
        return trusted.openSampledSignalSession({ principal, runtimeId: registration.runtimeId,
          configuration: { sampleRate, channelIds: capture, unit: 'normalized', mode: 'finite', maxFrames: frames, encoding: 'float32' }, adapter, onUpdate, onSamples });
      },
      prepareReview({ principal, sampleRate, frames, onUpdate, onSamples, spawnProcess, channelIds } = {}) {
        if (disposed || missing) throw Error('PortAudio enrollment disposed or stale');
        const capture = captureIds(channelIds), adapter = createPortAudioStreamAdapter({ runtimeId: registration.runtimeId, selection, channelIds: capture, spawnProcess: spawnProcess || defaultSpawn, ...(workerPath ? { workerPath } : {}) });
        return trusted.prepareAcquisitionReview({ principal, runtimeId: registration.runtimeId,
          configuration: { sampleRate, channelIds: capture, unit: 'normalized', mode: 'finite', maxFrames: frames, encoding: 'float32' }, adapter, onUpdate, onSamples });
      },
      dispose() { if (!disposed) { invalidate(); disposed = true; listeners.clear(); provider.deregister(); } }
    });
  } catch (error) { provider.deregister(); throw error; }
}
