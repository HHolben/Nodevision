// Nodevision/ApplicationSystem/public/DeviceManagement/SimulatedSampledSignalAdapter.mjs
// This module produces deterministic simulated sampled-signal batches without invoking browser media or physical hardware APIs.

export function createSimulatedSampledSignalAdapter({ providerId, adapterId, signals, batchSize = 256, frameOffset = 0 } = {}) {
  if (typeof providerId !== 'string' || !providerId || typeof adapterId !== 'string' || !adapterId || !Array.isArray(signals) || !signals.length || signals.length > 32 || !Number.isSafeInteger(batchSize) || batchSize < 1 || batchSize > 16384 || !Number.isSafeInteger(frameOffset) || frameOffset < 0) throw new TypeError('Invalid simulated signal configuration');
  const specs = signals.map(signal => {
    const { shape, amplitude = 0, frequency = 0, offset = 0, phaseDegrees = 0 } = signal || {};
    if (!['silence', 'sine', 'square', 'constant'].includes(shape) || ![amplitude, frequency, offset, phaseDegrees].every(Number.isFinite) || frequency < 0 || Math.abs(amplitude) > 1e6 || Math.abs(offset) > 1e6 || Math.abs(phaseDegrees) > 360000) throw new TypeError('Invalid simulated signal');
    return Object.freeze({ shape, amplitude, frequency, offset, phaseDegrees });
  });
  return Object.freeze({
    providerId, adapterId,
    validate(config, device) {
      if (device.descriptor.origin !== 'simulated' || config.channelIds.length !== specs.length || !Number.isSafeInteger(config.maxFrames) || config.maxFrames < 1 || frameOffset > Number.MAX_SAFE_INTEGER - (config.maxFrames - 1) || specs.some(spec => spec.frequency > config.sampleRate / 2)) throw new Error('Simulated adapter requires a compatible simulated device');
    },
    async start({ config, signal, onBatch, onComplete }) {
      if (!Number.isSafeInteger(config.maxFrames) || config.maxFrames < 1 || frameOffset > Number.MAX_SAFE_INTEGER - (config.maxFrames - 1)) throw RangeError('Simulated frame position exceeds safe integer limits.');
      let frame = 0, sequence = 0, timer, stopped = false;
      const stop = () => { stopped = true; clearTimeout(timer); signal.removeEventListener('abort', stop); };
      const tick = () => {
        if (stopped || signal.aborted) return;
        const count = Math.min(batchSize, config.maxFrames - frame), Type = config.encoding === 'float32' ? Float32Array : Float64Array;
        const channels = specs.map(spec => Type.from({ length: count }, (_, i) => {
          const phase = (frameOffset + frame + i) * spec.frequency / config.sampleRate + spec.phaseDegrees / 360;
          if (spec.shape === 'silence') return 0;
          if (spec.shape === 'constant') return spec.offset;
          return spec.offset + spec.amplitude * (spec.shape === 'sine' ? Math.sin(2 * Math.PI * phase) : ((phase % 1) + 1) % 1 < .5 ? 1 : -1);
        }));
        onBatch({ sequence, startFrame: frame, sampleRate: config.sampleRate, channelIds: config.channelIds, unit: config.unit, encoding: config.encoding, channels });
        frame += count; sequence++;
        if (stopped || signal.aborted) return;
        if (frame === config.maxFrames) { onComplete(); stop(); } else timer = setTimeout(tick, 0);
      };
      signal.addEventListener('abort', stop, { once: true });
      if (!signal.aborted) timer = setTimeout(tick, 0);
      return { stop };
    }
  });
}
