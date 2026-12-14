// Nodevision/ApplicationSystem/public/PanelInstances/Common/Waveform/Wav/RecordingSourceSelection.mjs
// This module owns one WAV editor's selected simulated recording source and channels without granting device access or holding acquisition samples.

import { simulatedRecordingCatalog } from '../../../../DeviceManagement/SimulatedRecordingSources.mjs';

export function createRecordingSourceSelection({ catalog = simulatedRecordingCatalog } = {}) {
  const discoveryOnly = item => item?.discoveryOnly === true && item.endpointKind === 'audioinput' && item.availability === 'needs-enrollment' && item.connection !== 'disconnected';
  const usable = item => Boolean(item?.instanceId && Array.isArray(item.channels) && (discoveryOnly(item) ? item.channels.length === 0 : item.availability === 'available' && item.channels.length && item.channels.every(channel => typeof channel === 'string' && channel) && new Set(item.channels).size === item.channels.length));
  const defaults = catalog.list().filter(item => item.id === 'generator'), initial = defaults.length === 1 && usable(defaults[0]) ? defaults[0] : null;
  let source = initial?.id || null, instance = initial?.instanceId || null, channels = initial ? [0] : [], channelIds = initial ? [initial.channels[0]] : [], locked = false, disposed = false, generation = 0;
  const listeners = new Set();
  const notify = event => { for (const listener of listeners) { try { listener(event); } catch { /* One observer cannot prevent source invalidation for other owners. */ } } };
  const current = () => { const matches = catalog.list().filter(item => item.id === source); return matches.length === 1 && matches[0].instanceId === instance && usable(matches[0]) ? matches[0] : null; };
  const mutable = () => { if (disposed || locked) throw Error('Recording source selection is unavailable during acquisition.'); };
  function reconcile() {
    const selected = current();
    if (source && (!usable(selected) || channels.some((index, position) => selected.channels[index] !== channelIds[position]))) {
      const previous = source;
      // Retain the same passive browser input after its authorization is revoked,
      // but invalidate its channels and any active acquisition. A new instance
      // or a disconnected input must still clear the selection completely.
      if (!discoveryOnly(selected)) source = instance = null;
      channels = channelIds = []; generation++; notify({ type: 'invalidated', previous }); return true;
    }
    return false;
  }
  const unsubscribe = catalog.subscribe(() => { if (!disposed && !reconcile()) notify({ type: 'catalog' }); });
  return Object.freeze({
    sources: () => catalog.list(), snapshot() { if (!disposed) reconcile(); return { source, instanceId: instance, channels: [...channels], locked, disposed, generation }; },
    select(id) { mutable(); const matches = catalog.list().filter(item => item.id === id), next = matches.length === 1 ? matches[0] : null; if (!usable(next)) throw Error('Recording source is unavailable.'); if (source !== id || instance !== next.instanceId) { source = id; instance = next.instanceId; channels = discoveryOnly(next) ? [] : [0]; channelIds = channels.map(index => next.channels[index]); generation++; notify({ type: 'selected' }); } },
    clear() { mutable(); if (source) { source = instance = null; channels = channelIds = []; generation++; notify({ type: 'cleared' }); } },
    selectChannels(indices) {
      mutable(); const unique = [...new Set(indices)];
      const selected = current(); if (!usable(selected) || !unique.length || unique.some(index => !Number.isInteger(index) || index < 0 || index >= selected.channels.length)) throw Error('Select at least one available input channel.');
      channels = unique.sort((a, b) => a - b); channelIds = channels.map(index => selected.channels[index]); generation++; notify();
    },
    setLocked(value) { if (!disposed && locked !== Boolean(value)) { locked = Boolean(value); notify(); } },
    subscribe(listener) { listeners.add(listener); return () => listeners.delete(listener); },
    dispose() { disposed = true; unsubscribe(); listeners.clear(); }
  });
}
