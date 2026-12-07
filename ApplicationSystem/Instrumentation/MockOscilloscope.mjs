// Nodevision/ApplicationSystem/Instrumentation/MockOscilloscope.mjs
// This module adapts deterministic simulated voltage waveforms to the existing sampled-signal session contract.

import { createSimulatedSampledSignalAdapter } from '../public/DeviceManagement/SimulatedSampledSignalAdapter.mjs';
import { validateSimulatedOscilloscope } from './InstrumentAcquisitionContract.mjs';

export function createMockOscilloscope(input) {
  const configuration = validateSimulatedOscilloscope(input);
  const providerId = 'instrument.mock-scope', adapterId = 'simulated-voltage';
  const signals = configuration.channels.map(channel => ({ shape: 'sine', amplitude: channel.amplitudeVolts, frequency: channel.frequencyHz, offset: channel.offsetVolts, phaseDegrees: channel.phaseDegrees }));
  const makeAdapter = frameOffset => createSimulatedSampledSignalAdapter({ providerId, adapterId, signals, frameOffset });
  const inner = makeAdapter(0);
  const expected = configuration.acquisition;
  function verify(actual) {
    if (!actual || actual.unit !== 'V' || actual.mode !== expected.mode || actual.encoding !== expected.encoding || actual.sampleRate !== expected.sampleRate || actual.maxFrames !== expected.maxFrames || actual.channelIds.length !== expected.channelIds.length || actual.channelIds.some((id, index) => id !== expected.channelIds[index]) || actual.timing?.interval !== expected.timing?.interval || actual.timing?.origin !== expected.timing?.origin) throw new Error('Oscilloscope configuration does not match the reviewed voltage acquisition');
  }
  const adapter = Object.freeze({ providerId, adapterId,
    validate(actual, device) {
      verify(actual);
      inner.validate(actual, device);
    },
    start(options) {
      verify(options?.config);
      const trigger = configuration.trigger;
      if (trigger.mode === 'immediate') return inner.start(options);
      const first = signals[0], sample = frame => first.offset + first.amplitude * Math.sin(2 * Math.PI * (frame * first.frequency / expected.sampleRate + first.phaseDegrees / 360));
      let previous = sample(trigger.pretriggerFrames - 1), crossing = -1;
      for (let frame = trigger.pretriggerFrames; frame < trigger.pretriggerFrames + trigger.timeoutFrames; frame++) {
        const current = sample(frame);
        if (trigger.mode === 'rising' ? previous < trigger.thresholdVolts && current >= trigger.thresholdVolts : previous >= trigger.thresholdVolts && current < trigger.thresholdVolts) { crossing = frame; break; }
        previous = current;
      }
      if (crossing < 0) throw Error('Simulated trigger timed out.');
      return makeAdapter(crossing - trigger.pretriggerFrames).start(options);
    }
  });
  return Object.freeze({ identity: Object.freeze({ manufacturer: 'Nodevision', model: 'Simulated oscilloscope', transport: 'simulation', origin: 'simulated' }),
    capabilities: Object.freeze({ acquisition: 'sampled-signal', unit: 'V', triggerModes: Object.freeze(['immediate', 'rising', 'falling']) }), configuration, adapter });
}
