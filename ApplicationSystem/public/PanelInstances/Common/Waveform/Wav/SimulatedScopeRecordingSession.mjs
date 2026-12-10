// Nodevision/ApplicationSystem/public/PanelInstances/Common/Waveform/Wav/SimulatedScopeRecordingSession.mjs
// This module adapts the shared simulated oscilloscope and calibrated conversion to a simulation-only recording session without granting physical-device authority.
import { createMockOscilloscope } from '../../../../DeviceManagement/MockOscilloscope.mjs';
import { createSampledSignalSession } from '../../../../DeviceManagement/SampledSignalSession.mjs';
import { convertScopeForWav } from './ScopeWavConversion.mjs';

export function createSimulatedScopeRecordingSession({ sampleRate, frames, selectedChannels, frequency, amplitude, unitsPerFullScale, destinationRate, rateMode, onUpdate, onSamples, onMetadata }) {
  if (!Array.isArray(selectedChannels) || !selectedChannels.length || selectedChannels.some(id => ![0, 1].includes(id)) || new Set(selectedChannels).size !== selectedChannels.length || !Number.isFinite(unitsPerFullScale) || unitsPerFullScale <= 0) throw Error('Select scope channels and a positive full-scale voltage.');
  const channels = selectedChannels.map(id => ({ id: `ch${id + 1}`, amplitudeVolts: amplitude, offsetVolts: 0, frequencyHz: frequency, phaseDegrees: id ? 90 : 0 }));
  const scope = createMockOscilloscope({ sampleRate, maxFrames: frames, channels, trigger: { mode: 'immediate' } });
  const config = scope.configuration.acquisition, token = Object.freeze({});
  scope.adapter.validate(config, { descriptor: { origin: 'simulated' } });
  const session = createSampledSignalSession({ config, adapter: scope.adapter, authorize: () => [token], current: value => value === token, watch: () => () => {}, release: () => {}, onUpdate,
    onSamples: onSamples && (batch => onSamples({ ...batch, unit: 'normalized', channels: batch.channels.map(channel => Float64Array.from(channel, value => value / unitsPerFullScale)) })) });
  return Object.freeze({
    get state() { return session.state; }, get reason() { return session.reason; }, get cleanupStatus() { return session.cleanupStatus; }, closed: session.closed,
    start: () => session.start(), stop: () => session.stop(), cancel: () => session.cancel(), dispose: () => session.dispose(),
    takeResult() {
      const result = session.takeResult();
      const waves = result.channels.map((samples, index) => ({ samples, interval: 1 / sampleRate, origin: 0, unit: 'V', channel: channels[index].id.toUpperCase(), metadata: scope.configuration.calibrations[index] }));
      const converted = convertScopeForWav(waves, { unitsPerFullScale, destinationRate, rateMode, synchronization: waves.length > 1 ? 'shared-acquisition' : undefined });
      onMetadata?.({ ...converted.metadata, sourceDevice: 'Simulated oscilloscope', observedAt: new Date().toISOString() });
      return { ...converted.recording, frames: converted.recording.channels[0].length };
    }
  });
}
