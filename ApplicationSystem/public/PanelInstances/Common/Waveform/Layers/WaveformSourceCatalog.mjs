// Nodevision/ApplicationSystem/public/PanelInstances/Common/Waveform/Layers/WaveformSourceCatalog.mjs
// This module provides a session-owned catalog of waveform document channels and prevents stale source references from resolving after session replacement.
let serial = 0;
export function createWaveformSourceCatalog(document) {
  if (!document?.id || !Array.isArray(document.channels) || !document.channels.length) throw new TypeError('Waveform document required');
  const id = `waveform-session-${++serial}`, documentId = document.id; let channels = document.channels;
  const descriptor = Object.freeze({ id, type: 'waveform-document', name: document.title || document.id, documentId: document.id,
    availability: 'available', origin: document.provenance?.sourceFormat || 'unknown', capabilities: Object.freeze(['read-samples']),
    channels: Object.freeze(channels.map(channel => Object.freeze({ id: channel.id, name: channel.name || channel.id, unit: channel.calibration.unit }))) });
  document = null;
  let disposed = false;
  function assertOpen() { if (disposed) throw new Error('Waveform source catalog is disposed'); }
  return {
    list() { assertOpen(); return [descriptor]; },
    reference(channelId) { assertOpen(); if (!channels.some(channel => channel.id === channelId)) throw new Error('Unresolved waveform source channel'); return Object.freeze({ sourceId: id, documentId, channelId }); },
    resolve(ref) { assertOpen(); if (!ref || ref.sourceId !== id || ref.documentId !== documentId || typeof ref.channelId !== 'string') throw new Error('Invalid waveform source reference'); const channel = channels.find(c => c.id === ref.channelId); if (!channel) throw new Error('Unresolved waveform source channel'); return channel; },
    dispose() { disposed = true; channels = []; },
  };
}
