// Nodevision/ApplicationSystem/Instrumentation/MockOscilloscope.mjs
// This module adapts deterministic simulated voltage waveforms to the existing sampled-signal session contract.

import { createSimulatedSampledSignalAdapter } from '../public/DeviceManagement/SimulatedSampledSignalAdapter.mjs';
import { validateSimulatedOscilloscope } from './InstrumentAcquisitionContract.mjs';

export function createMockOscilloscope(input) {
  const configuration = validateSimulatedOscilloscope(input);
  const providerId = 'instrument.mock-scope', adapterId = 'simulated-voltage';
  const inner = createSimulatedSampledSignalAdapter({ providerId, adapterId, signals: configuration.channels.map(channel => ({ shape: 'sine', amplitude: channel.amplitudeVolts, frequency: channel.frequencyHz, offset: channel.offsetVolts, phaseDegrees: channel.phaseDegrees })) });
  const expected = configuration.acquisition;
  function verify(actual) {
    if (!actual || actual.unit !== 'V' || actual.mode !== expected.mode || actual.encoding !== expected.encoding || actual.sampleRate !== expected.sampleRate || actual.maxFrames !== expected.maxFrames || actual.channelIds.length !== expected.channelIds.length || actual.channelIds.some((id, index) => id !== expected.channelIds[index])) throw new Error('Oscilloscope configuration does not match the reviewed voltage acquisition');
  }
  const adapter = Object.freeze({ providerId, adapterId,
    validate(actual, device) {
      verify(actual);
      inner.validate(actual, device);
    },
    start(options) { verify(options?.config); return inner.start(options); }
  });
  return Object.freeze({ identity: Object.freeze({ manufacturer: 'Nodevision', model: 'Simulated oscilloscope', transport: 'simulation', origin: 'simulated' }),
    capabilities: Object.freeze({ acquisition: 'sampled-signal', unit: 'V', triggerModes: Object.freeze(['immediate']) }), configuration, adapter });
}
