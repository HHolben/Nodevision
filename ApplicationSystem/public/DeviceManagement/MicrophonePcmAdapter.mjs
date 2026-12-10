// Nodevision/ApplicationSystem/public/DeviceManagement/MicrophonePcmAdapter.mjs
// This trusted-service adapter acquires normalized microphone PCM through a non-monitoring AudioWorklet graph.

import { startMicrophonePcmGraph } from './MicrophonePcmGraph.mjs';
import { MICROPHONE_WARMUP_MS } from './MicrophoneGraphWarmup.mjs';

export function createMicrophonePcmAdapter({ providerId, adapterId, runtimeId, deviceId, channelIds, processing = {}, graphMode = 'standard', environment = globalThis } = {}) {
  if (![providerId, adapterId, runtimeId, deviceId].every(value => typeof value === 'string' && value) || !Array.isArray(channelIds) || !channelIds.length || channelIds.length > 32 || new Set(channelIds).size !== channelIds.length || channelIds.some(id => typeof id !== 'string' || !id)) throw new TypeError('Invalid microphone identity or channel mapping');
  if (!processing || Object.keys(processing).some(key => !['echoCancellation', 'noiseSuppression', 'autoGainControl'].includes(key)) || Object.values(processing).some(value => typeof value !== 'boolean')) throw new TypeError('Invalid microphone processing options');
  if (!['standard', 'silent-warmup'].includes(graphMode)) throw new TypeError('Invalid microphone graph mode');
  const ids = [...channelIds];
  const audioProcessing = Object.freeze({ echoCancellation: false, noiseSuppression: false, autoGainControl: false, ...processing });
  let report = Object.freeze({ state: 'idle', cleanup: 'not-started' });
  const update = value => { report = Object.freeze({ ...report, ...value }); };
  return Object.freeze({
    providerId, adapterId,
    get requestedProcessing() { return audioProcessing; },
    get requestedGraph() { return Object.freeze({ mode: graphMode, warmupMs: graphMode === 'silent-warmup' ? MICROPHONE_WARMUP_MS : 0 }); },
    get status() { return report; },
    validate(config, device) {
      if (device.descriptor.identity.providerId !== providerId || device.descriptor.identity.runtimeId !== runtimeId || device.adapterId !== adapterId || config.unit !== 'normalized' || config.encoding !== 'float32' || config.channelIds.length !== ids.length || config.channelIds.some((id, i) => id !== ids[i])) throw new Error('Microphone requires its registered channels in order and normalized float32 samples');
    },
    start({ config, signal, onBatch, onError }) {
      if (report.state !== 'idle') throw new Error('Microphone adapter instances are single-use');
      update({ state: 'starting' });
      return startMicrophonePcmGraph({ config, signal, onBatch, onError, deviceId, audioProcessing, graphMode, environment, update });
    }
  });
}
