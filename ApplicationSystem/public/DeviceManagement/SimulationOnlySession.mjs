// Nodevision/ApplicationSystem/public/DeviceManagement/SimulationOnlySession.mjs
// This module exposes a fixed hardware-free simulated acquisition session without issuing device permissions or accepting executable adapters.

import { createSampledSignalSession } from './SampledSignalSession.mjs';
import { validateAcquisitionConfig } from './SampledSignalContract.mjs';
import { createSimulatedSampledSignalAdapter } from './SimulatedSampledSignalAdapter.mjs';

// This local token protects only this synthetic generator and is not a DMS grant.
export function createSimulationOnlySession(input = {}) {
  if (!input || typeof input !== 'object' || Object.keys(input).some(key => !['sampleRate', 'channels', 'frames', 'shape', 'frequency', 'amplitude', 'onUpdate', 'onSamples'].includes(key))) throw new TypeError('Invalid simulation-only options');
  const { sampleRate, channels, frames, shape, frequency, amplitude, onUpdate, onSamples } = input;
  if (!Number.isSafeInteger(channels) || channels < 1 || channels > 8 || !Number.isFinite(amplitude) || amplitude < 0 || amplitude > 1 || !Number.isFinite(frequency) || frequency < 0) throw new TypeError('Invalid simulated signal settings');
  const config = validateAcquisitionConfig({ sampleRate, channelIds: Array.from({ length: channels }, (_, i) => `sim-${i + 1}`), unit: 'normalized', mode: 'finite', maxFrames: frames });
  const adapter = createSimulatedSampledSignalAdapter({ providerId: 'simulation.local', adapterId: 'simulation.local', batchSize: 512,
    signals: config.channelIds.map(() => ({ shape, amplitude, frequency, offset: shape === 'constant' ? amplitude : 0 })) });
  adapter.validate(config, { descriptor: { origin: 'simulated' } });
  const token = Object.freeze({});
  return createSampledSignalSession({ config, adapter, authorize: () => [token], current: value => value === token,
    watch: () => () => {}, release: () => {}, onUpdate, onSamples });
}
