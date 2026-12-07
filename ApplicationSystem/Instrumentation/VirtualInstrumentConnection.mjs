// Nodevision/ApplicationSystem/Instrumentation/VirtualInstrumentConnection.mjs
// A connection explicitly snapshots an enabled simulated generator for a simulated scope acquisition.

import { captureSimulatedSignal } from './SimulatedTrigger.mjs';
import { negotiateTypedSignalRoute } from './TypedSignalContract.mjs';

export function createVirtualInstrumentConnection({ source, sourceDevice, sourceChannel, destinationDevice, destinationChannel, owner = null, authorized = () => true }) {
  if (typeof source?.snapshot !== 'function' || ![sourceDevice, sourceChannel, destinationDevice, destinationChannel].every(value => typeof value === 'string' && value)) throw TypeError('Virtual connection endpoints are required.');
  if (typeof authorized !== 'function') throw TypeError('Virtual connection authorization must be callable.');
  const channel = (device, channelId, direction) => ({ device, channel: channelId, direction, representation: 'sampled-signal', unit: 'V', min: -1e6, max: 1e6 });
  const contract = negotiateTypedSignalRoute(channel(sourceDevice, sourceChannel, 'output'), channel(destinationDevice, destinationChannel, 'input'));
  let connected = true;
  const identity = Object.freeze({ sourceDevice, sourceChannel, destinationDevice, destinationChannel, unit: 'V' });
  return Object.freeze({ identity, owner, contract, get connected() { return connected; },
    snapshot() {
      if (!connected) throw Error('Virtual connection is disconnected.');
      let allowed = false; try { allowed = authorized() === true; } catch { /* Authorization errors fail closed. */ }
      if (!allowed) { connected = false; throw Error('Virtual connection authorization ended.'); }
      const snapshot = source.snapshot(); if (!snapshot.enabled) throw Error('Simulated generator output is disabled.');
      return Object.freeze({ ...snapshot, sample: time => contract.convert(snapshot.sample(time)) });
    },
    disconnect() { connected = false; }
  });
}

export function createVirtualScopeAdapter({ connection, providerId, adapterId, channelId, sampleRate, frames, trigger = { mode: 'immediate' } }) {
  let capture;
  return Object.freeze({ providerId, adapterId,
    validate(config, device) {
      if (device.descriptor.origin !== 'simulated' || config.unit !== 'V' || config.mode !== 'finite' || config.encoding !== 'float32' || config.sampleRate !== sampleRate || config.maxFrames !== frames || config.channelIds.length !== 1 || config.channelIds[0] !== channelId || !connection.connected) throw Error('Virtual scope request differs from reviewed connection.');
    },
    get capture() { return capture; },
    async start({ config, signal, onBatch, onComplete, onError }) {
      let stopped = false;
      queueMicrotask(() => {
        try {
          if (stopped || signal.aborted) return;
          const snapshot = connection.snapshot();
          if (snapshot.configuration.frequencyHz > sampleRate / 2) throw Error('Sample rate is too low for the simulated generator frequency.');
          capture = captureSimulatedSignal(snapshot, { sampleRate, frames, trigger });
          const samples = capture.samples;
          if (stopped || signal.aborted) return;
          onBatch({ sequence: 0, startFrame: 0, sampleRate, unit: 'V', encoding: 'float32', channelIds: [channelId], channels: [samples] });
          if (!stopped && !signal.aborted) onComplete();
        } catch (error) { if (!stopped && !signal.aborted) onError(error); }
      });
      return { stop() { stopped = true; } };
    }
  });
}
