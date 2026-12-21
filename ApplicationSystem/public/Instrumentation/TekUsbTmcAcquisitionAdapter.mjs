// Nodevision/ApplicationSystem/public/Instrumentation/TekUsbTmcAcquisitionAdapter.mjs
// This module adapts authorized Tektronix waveform reads to sampled-signal sessions.
// Nodevision/ApplicationSystem/Instrumentation/TekUsbTmcAcquisitionAdapter.mjs
// Trusted-only bridge from an authorized Tek session to an independently reviewed sampled-signal acquisition.
import { readTekDpo2004bWaveform } from './TekDpo2000bReader.mjs';
import { createEngineeringWaveform } from './EngineeringWaveform.mjs';

export function createTekUsbTmcAcquisitionAdapter({ providerId, adapterId, runtimeId, channelId, channel, service, binding, servicePrincipal, expectedOrigin = 'physical', expectedInspection } = {}) {
  if (![providerId, adapterId, runtimeId, channelId].every(value => typeof value === 'string' && value) || !/^CH[1-4]$/.test(channel || '') ||
      channelId.toUpperCase() !== channel || !['physical', 'simulated'].includes(expectedOrigin) || typeof service?.open !== 'function' || !binding || typeof binding !== 'object' || !servicePrincipal || typeof servicePrincipal !== 'object') throw TypeError('A trusted Tek endpoint binding, canonical channel and service principal are required.');
  let started = false, capture, reviewed, openedSession;
  const same = (a, b) => a.sampleRate === b.sampleRate && a.maxFrames === b.maxFrames && a.unit === b.unit && a.mode === b.mode && a.encoding === b.encoding && a.channelIds.length === 1 && a.channelIds[0] === b.channelIds[0] && a.timing?.interval === b.timing?.interval && a.timing?.origin === b.timing?.origin;
  function validate(config, device) {
    const descriptor = device?.descriptor, identity = descriptor?.identity;
    if (descriptor?.origin !== expectedOrigin || identity?.providerId !== providerId || identity?.runtimeId !== runtimeId || device?.adapterId !== adapterId ||
        descriptor?.manufacturer?.toUpperCase() !== 'TEKTRONIX' || descriptor?.model?.toUpperCase() !== 'DPO2004B' ||
        config?.unit !== 'V' || config?.mode !== 'finite' || config?.encoding !== 'float64' || !config?.timing ||
        !Array.isArray(config.channelIds) || config.channelIds.length !== 1 || config.channelIds[0] !== channelId ||
        !descriptor.channels?.some(item => item.id === channelId && item.direction === 'input' && item.unit === 'V' && item.capabilities?.some(capability => capability.id === 'acquisition.sampled-signal'))) throw Error('Tek acquisition does not match the reviewed physical channel and timing.');
    if (reviewed && !same(config, reviewed)) throw Error('Tek acquisition settings changed after review.');
    reviewed ||= Object.freeze({ ...config, channelIds: Object.freeze([...config.channelIds]), timing: Object.freeze({ ...config.timing }) });
  }
  const adapter = Object.freeze({ providerId, adapterId, validate,
    async start({ config, signal, onBatch, onComplete, onError }) {
      if (started) throw Error('A Tek acquisition adapter is single-use.');
      started = true;
      if (!reviewed || !config || !Array.isArray(config.channelIds) || !same(config, reviewed)) throw Error('Tek acquisition settings changed after review.');
      if (typeof signal?.aborted !== 'boolean' || typeof signal?.addEventListener !== 'function' || ![onBatch, onComplete, onError].every(value => typeof value === 'function')) throw TypeError('Acquisition cancellation and callbacks are required.');
      if (signal.aborted) throw Error('Tek acquisition cancelled.');
      const session = await service.open({ binding, principal: servicePrincipal, signal, expectedRuntimeId: runtimeId, expectedChannelId: channelId });
      if (!session || typeof session.dispose !== 'function' || typeof session.request !== 'function') {
        try { await session?.dispose?.(); } catch { /* The service contract is already invalid. */ }
        throw Object.assign(new Error('Tek service returned an invalid session; cleanup is unconfirmed.'), { cleanupFailed: true });
      }
      openedSession = session;
      if (signal.aborted) {
        try { await session.dispose(); } catch (error) { throw Object.assign(new Error('Tek cleanup is unconfirmed.', { cause: error }), { cleanupFailed: true }); }
        throw Error('Tek acquisition cancelled.');
      }
      (async () => {
        try {
          const result = await readTekDpo2004bWaveform(session, { channel, signal, expectedInspection }), wave = result.waveform;
          if (signal.aborted) return;
          // The validated interval is authoritative. Its reciprocal may round one
          // representable number away from the reviewed rate (for example 4 ns).
          if (wave.channel !== channel || wave.frames !== config.maxFrames ||
              wave.calibration.xIncrement !== config.timing.interval || wave.calibration.xZero !== config.timing.origin) throw Error('Instrument waveform differs from the reviewed channel, frame count or timing.');
          capture = { result, id: globalThis.crypto.randomUUID(), observedAt: new Date().toISOString() };
          onBatch({ sequence: 0, startFrame: 0, sampleRate: config.sampleRate, unit: 'V', encoding: 'float64', channelIds: [channelId], channels: [wave.volts.slice()] });
          if (!signal.aborted) onComplete();
        } catch (error) { if (!signal.aborted) onError(error); }
      })();
      return Object.freeze({ stop: () => session.dispose() });
    }
  });
  // Only trusted host code may supply the owning reviewed acquisition, never an IPC request.
  function getCapture(acquisition) {
    if (!capture || acquisition?.state !== 'completed' || acquisition?.cleanupStatus !== 'adapter-stop-completed' || openedSession?.cleanupStatus !== 'closed' || openedSession?.authorizationCurrent !== true) throw Error('No reviewed Tek capture is available.');
    const wave = capture.result.waveform;
    return Object.freeze({ identity: capture.result.identity, acquisitionCount: capture.result.acquisitionCount,
      waveform: Object.freeze({ ...wave, raw: wave.raw.slice(), volts: wave.volts.slice() }) });
  }
  return Object.freeze({ adapter, getCapture,
    getScopeCapture(acquisition) {
      const result = getCapture(acquisition), wave = result.waveform, calibration = wave.calibration;
      const engineering = createEngineeringWaveform({ samples: wave.volts, interval: calibration.xIncrement, origin: calibration.xZero, channel: wave.channel, metadata: { calibration } });
      return Object.freeze({ id: capture.id, observedAt: capture.observedAt, source: `${expectedOrigin === 'simulated' ? 'Simulated ' : ''}Tektronix DPO2004B read-only acquisition`,
        waves: Object.freeze([engineering]), synchronization: undefined, calibration, identity: result.identity, raw: wave.raw, acquisitionCount: result.acquisitionCount });
    }
  });
}
