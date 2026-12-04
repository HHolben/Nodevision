// Nodevision/ApplicationSystem/Instrumentation/CapturedVoltageAdapter.mjs
// This adapter delivers an already decoded simulated voltage capture through the existing sampled-signal session.

export function createCapturedVoltageAdapter(waveform, { channelId, providerId = 'instrument.test-scope', adapterId = 'captured-voltage' } = {}) {
  if (!(waveform?.volts instanceof Float64Array) || waveform.unit !== 'V' || !Number.isFinite(waveform.sampleRate) || waveform.sampleRate <= 0 || waveform.sampleRate > 1e12 || !waveform.calibration || waveform.sampleRate !== 1 / waveform.calibration.xIncrement || !Number.isFinite(waveform.calibration.xZero) || !Number.isSafeInteger(waveform.frames) || waveform.volts.length !== waveform.frames || typeof channelId !== 'string' || !channelId) throw TypeError('Capture is incompatible with the sampled-signal session.');
  function verify(config) {
    if (config?.unit !== 'V' || config.mode !== 'finite' || config.encoding !== 'float64' || config.sampleRate !== waveform.sampleRate || config.maxFrames !== waveform.frames || config.channelIds.length !== 1 || config.channelIds[0] !== channelId || (config.timing && (config.timing.interval !== waveform.calibration.xIncrement || config.timing.origin !== waveform.calibration.xZero)) || (!config.timing && (!Number.isSafeInteger(waveform.sampleRate) || waveform.sampleRate < 1 || waveform.sampleRate > 768000))) throw Error('Capture does not match reviewed voltage acquisition.');
  }
  return Object.freeze({ providerId, adapterId, calibration: waveform.calibration,
    validate(config, device) { verify(config); if (device?.descriptor?.origin !== 'simulated') throw Error('Captured test adapter accepts simulated devices only.'); },
    async start({ config, signal, onBatch, onComplete }) {
      verify(config); let stopped = false;
      const stop = () => { stopped = true; };
      queueMicrotask(() => {
        if (stopped || signal.aborted) return;
        onBatch({ sequence: 0, startFrame: 0, sampleRate: config.sampleRate, unit: 'V', encoding: 'float64', channelIds: [channelId], channels: [waveform.volts.slice()] });
        if (!stopped && !signal.aborted) onComplete();
      });
      return { stop };
    }
  });
}
