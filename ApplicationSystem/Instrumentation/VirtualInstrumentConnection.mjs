// Nodevision/ApplicationSystem/Instrumentation/VirtualInstrumentConnection.mjs
// A connection explicitly snapshots an enabled simulated generator for a simulated scope acquisition.

import { captureSimulatedSignal } from './SimulatedTrigger.mjs';

export function createVirtualInstrumentConnection({ source, sourceDevice, sourceChannel, destinationDevice, destinationChannel }) {
  if (typeof source?.snapshot !== 'function' || ![sourceDevice, sourceChannel, destinationDevice, destinationChannel].every(value => typeof value === 'string' && value)) throw TypeError('Virtual connection endpoints are required.');
  let connected = true;
  const identity = Object.freeze({ sourceDevice, sourceChannel, destinationDevice, destinationChannel, unit: 'V' });
  return Object.freeze({ identity, get connected() { return connected; },
    snapshot() { if (!connected) throw Error('Virtual connection is disconnected.'); const snapshot = source.snapshot(); if (!snapshot.enabled) throw Error('Simulated generator output is disabled.'); return snapshot; },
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
