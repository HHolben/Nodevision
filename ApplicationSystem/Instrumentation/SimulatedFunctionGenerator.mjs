// Nodevision/ApplicationSystem/Instrumentation/SimulatedFunctionGenerator.mjs
// This deterministic voltage source is simulation only and never invokes an output device.

export function createSimulatedFunctionGenerator() {
  let configuration, enabled = false, revision = 0, disposed = false;
  function validate(input, channelId) {
    if (!input || typeof input !== 'object' || Object.keys(input).some(key => !['channelId', 'waveform', 'frequencyHz', 'amplitude', 'amplitudeRepresentation', 'offsetVolts', 'phaseDegrees', 'dutyCycle', 'load'].includes(key)) ||
      input.channelId !== channelId || !['sine', 'square', 'triangle', 'sawtooth', 'dc'].includes(input.waveform) || !Number.isFinite(input.frequencyHz) || input.frequencyHz < 0 || input.frequencyHz > 100000 ||
      !Number.isFinite(input.amplitude) || input.amplitude < 0 || input.amplitude > 100 || !['peak', 'peak-to-peak', 'rms'].includes(input.amplitudeRepresentation) ||
      !Number.isFinite(input.offsetVolts) || Math.abs(input.offsetVolts) > 100 || !Number.isFinite(input.phaseDegrees) || !Number.isFinite(input.dutyCycle) || input.dutyCycle <= 0 || input.dutyCycle >= 1 || input.load !== 'ideal-high-impedance') throw TypeError('Invalid simulated generator configuration.');
    if (input.amplitudeRepresentation === 'rms' && !['sine', 'square'].includes(input.waveform)) throw TypeError('RMS amplitude is supported for sine and square only.');
    return Object.freeze({ ...input });
  }
  function sample(config, time) {
    const phase = ((time * config.frequencyHz + config.phaseDegrees / 360) % 1 + 1) % 1;
    const amplitude = config.amplitudeRepresentation === 'peak-to-peak' ? config.amplitude / 2 : config.amplitudeRepresentation === 'rms' && config.waveform === 'sine' ? config.amplitude * Math.SQRT2 : config.amplitude;
    const shape = config.waveform === 'sine' ? Math.sin(2 * Math.PI * phase) : config.waveform === 'square' ? (phase < config.dutyCycle ? 1 : -1) : config.waveform === 'triangle' ? 1 - 4 * Math.abs(phase - .5) : config.waveform === 'sawtooth' ? 2 * phase - 1 : 0;
    return config.offsetVolts + amplitude * shape;
  }
  return Object.freeze({ providerId: 'instrument.virtual-generator', adapterId: 'simulated-output', validate,
    preview(input, channelId, time) { if (disposed || !Number.isFinite(time)) throw Error('Preview unavailable.'); return sample(validate(input, channelId), time); },
    configure(value) { if (disposed || enabled) throw Error('Generator cannot be configured while enabled.'); configuration = value; revision++; },
    enable() { if (disposed || !configuration) throw Error('Generator is not configured.'); enabled = true; revision++; },
    disable() { enabled = false; revision++; },
    snapshot() { if (disposed) throw Error('Generator disposed.'); const value = configuration, active = enabled, version = revision; return Object.freeze({ enabled: active, configuration: value, revision: version, sample(time) { return active ? sample(value, time) : 0; } }); },
    dispose() { enabled = false; disposed = true; revision++; }
  });
}
