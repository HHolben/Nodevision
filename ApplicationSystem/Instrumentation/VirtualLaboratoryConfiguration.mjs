// Nodevision/ApplicationSystem/Instrumentation/VirtualLaboratoryConfiguration.mjs
// Declarative settings carry no permission, connection, acquisition or output-enable authority.

function object(value, fields) {
  if (!value || typeof value !== 'object' || Array.isArray(value) || Object.keys(value).some(key => !fields.includes(key)) || fields.some(key => !Object.hasOwn(value, key))) throw TypeError('Invalid laboratory settings fields.');
}
function finite(value, low, high) { return typeof value === 'number' && Number.isFinite(value) && value >= low && value <= high; }
export function validateVirtualLaboratoryConfiguration(input) {
  object(input, ['version', 'generator', 'scope']);
  const g = input.generator, s = input.scope;
  object(g, ['waveform', 'frequencyHz', 'amplitude', 'amplitudeRepresentation', 'offsetVolts', 'phaseDegrees', 'dutyPercent']);
  object(s, ['instrument', 'channel', 'sampleRate', 'frames', 'trigger', 'thresholdVolts', 'pretriggerPercent', 'voltsPerDivision']);
  if (input.version !== 1 || !['sine', 'square', 'triangle', 'sawtooth', 'dc'].includes(g.waveform) || !finite(g.frequencyHz, 0, 100000) || !finite(g.amplitude, 0, 100) || !['peak', 'peak-to-peak', 'rms'].includes(g.amplitudeRepresentation) ||
      (g.amplitudeRepresentation === 'rms' && !['sine', 'square'].includes(g.waveform)) || !finite(g.offsetVolts, -100, 100) || !finite(g.phaseDegrees, -360000, 360000) || !finite(g.dutyPercent, 1, 99) ||
      !['mock', 'tek-fake', 'virtual'].includes(s.instrument) || !['ch1', 'ch2', 'both'].includes(s.channel) || (s.channel === 'both' && s.instrument !== 'mock') || !Number.isSafeInteger(s.sampleRate) || !finite(s.sampleRate, 1000, 768000) || !Number.isSafeInteger(s.frames) || !finite(s.frames, 16, 8192) ||
      !['immediate', 'rising', 'falling'].includes(s.trigger) || (s.instrument !== 'virtual' && s.trigger !== 'immediate') || !finite(s.thresholdVolts, -1e6, 1e6) || !finite(s.pretriggerPercent, 0, 99) || !finite(s.voltsPerDivision, 0, 1e6)) throw TypeError('Unsupported laboratory settings.');
  return Object.freeze({ version: 1, generator: Object.freeze({ ...g }), scope: Object.freeze({ ...s }) });
}
