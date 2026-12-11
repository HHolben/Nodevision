// Trusted sampled-signal adapter; endpoint opening and authorization are injected by the host.
import { readRigolDho800Waveform } from './RigolDho800Reader.mjs';

export function createRigolDho800AcquisitionAdapter({ providerId, adapterId, runtimeId, channelId, channel, model, serial, service, binding, servicePrincipal, expectedOrigin = 'physical' } = {}) {
  if (![providerId, adapterId, runtimeId, channelId].every(value => typeof value === 'string' && value) || !/^CH[1-4]$/.test(channel || '') || channelId.toUpperCase() !== channel ||
      !['DHO804', 'DHO814'].includes(model) || !/^[A-Za-z0-9._-]{1,64}$/.test(serial || '') || !['physical', 'simulated'].includes(expectedOrigin) || typeof service?.open !== 'function' || !binding || !servicePrincipal) throw TypeError('A trusted Rigol endpoint, identity and channel are required.');
  let reviewed, started = false, capture, opened;
  const same = (a, b) => a.sampleRate === b.sampleRate && a.maxFrames === b.maxFrames && a.unit === b.unit && a.mode === b.mode && a.encoding === b.encoding &&
    a.channelIds.length === 1 && a.channelIds[0] === b.channelIds[0] && a.timing?.interval === b.timing?.interval && a.timing?.origin === b.timing?.origin;
  const adapter = Object.freeze({ providerId, adapterId,
    validate(config, device) {
      const descriptor = device?.descriptor, identity = descriptor?.identity;
      if (descriptor?.origin !== expectedOrigin || identity?.providerId !== providerId || identity?.runtimeId !== runtimeId || device?.adapterId !== adapterId ||
          descriptor?.manufacturer?.toUpperCase() !== 'RIGOL TECHNOLOGIES' || descriptor?.model?.toUpperCase() !== model ||
          config?.unit !== 'V' || config?.mode !== 'finite' || config?.encoding !== 'float64' || !config.timing || !Array.isArray(config.channelIds) || config.channelIds.length !== 1 || config.channelIds[0] !== channelId ||
          !descriptor.channels?.some(item => item.id === channelId && item.direction === 'input' && item.unit === 'V' && item.capabilities?.some(capability => capability.id === 'acquisition.sampled-signal'))) throw Error('Rigol acquisition does not match the reviewed endpoint and timing.');
      if (reviewed && !same(config, reviewed)) throw Error('Rigol acquisition settings changed after review.');
      reviewed ||= Object.freeze({ ...config, channelIds: Object.freeze([...config.channelIds]), timing: Object.freeze({ ...config.timing }) });
    },
    async start({ config, signal, onBatch, onComplete, onError }) {
      if (started || !reviewed || !same(config, reviewed)) throw Error('Rigol acquisition is unavailable or differs from review.');
      if (typeof signal?.aborted !== 'boolean' || ![onBatch, onComplete, onError].every(value => typeof value === 'function')) throw TypeError('Acquisition cancellation and callbacks are required.');
      started = true; if (signal.aborted) throw Error('Rigol acquisition cancelled.');
      const session = await service.open({ binding, principal: servicePrincipal, signal, expectedRuntimeId: runtimeId, expectedChannelId: channelId });
      if (!session || typeof session.request !== 'function' || typeof session.dispose !== 'function') {
        try { await session?.dispose?.(); } catch { /* Cleanup remains unconfirmed. */ }
        throw Object.assign(new Error('Rigol service returned an invalid session; cleanup is unconfirmed.'), { cleanupFailed: true });
      }
      opened = session;
      if (signal.aborted) { try { await session.dispose(); } catch { throw Object.assign(new Error('Rigol cleanup is unconfirmed.'), { cleanupFailed: true }); } throw Error('Rigol acquisition cancelled.'); }
      (async () => {
        try {
          const result = await readRigolDho800Waveform(session, { channel, model, serial, signal }), wave = result.waveform;
          if (signal.aborted) return;
          if (wave.frames !== config.maxFrames || wave.sampleRate !== config.sampleRate || wave.calibration.xIncrement !== config.timing.interval || wave.calibration.xZero !== config.timing.origin) throw Error('Rigol waveform differs from the reviewed frame count or timing.');
          capture = result;
          onBatch({ sequence: 0, startFrame: 0, sampleRate: config.sampleRate, unit: 'V', encoding: 'float64', channelIds: [channelId], channels: [wave.volts.slice()] });
          if (!signal.aborted) onComplete();
        } catch (error) { if (!signal.aborted) onError(error); }
      })();
      return Object.freeze({ stop: () => session.dispose() });
    }
  });
  return Object.freeze({ adapter,
    getCapture(acquisition) {
      if (!capture || acquisition?.state !== 'completed' || acquisition?.cleanupStatus !== 'adapter-stop-completed' || opened?.cleanupStatus !== 'closed' || opened?.authorizationCurrent !== true) throw Error('No reviewed Rigol capture is available.');
      return Object.freeze({ identity: capture.identity, waveform: Object.freeze({ ...capture.waveform, raw: capture.waveform.raw.slice(), volts: capture.waveform.volts.slice() }) });
    }
  });
}
