// Nodevision/ApplicationSystem/public/DeviceManagement/NativeRecordingCatalog.mjs
// This module projects a trusted native inventory into reviewed WAV recording profiles.
import { createNativeRecordingProvider } from './NativeRecordingProvider.mjs';

// A host owns this client and must authenticate both ends before constructing the catalog.
// The ordinary browser workspace does not create or expose a physical native client.
export function createNativeRecordingCatalog({ client, releaseResults = false } = {}) {
  if (typeof client?.inventory !== 'function' || typeof client?.close !== 'function' || typeof releaseResults !== 'boolean') throw TypeError('An editor-owned trusted native client is required.');
  let entries = [], disposed = false, generation = 0; const listeners = new Set();
  const notify = () => { for (const listener of [...listeners]) { try { listener(); } catch {} } };
  const catalog = Object.freeze({ list: () => disposed ? [] : [...entries], subscribe(listener) { if (disposed || typeof listener !== 'function') throw TypeError('An active native catalog and listener are required.'); listeners.add(listener); return () => listeners.delete(listener); } });
  return Object.freeze({ catalog,
    async refresh() {
      if (disposed) throw Error('Native catalog is disposed.'); const token = ++generation; let inventory;
      try { inventory = await client.inventory(); } catch (error) { if (!disposed && token === generation) { entries = []; notify(); } throw error; }
      if (disposed || token !== generation) throw Error('Native inventory was superseded.');
      if (!Array.isArray(inventory) || inventory.length > 4096) { entries = []; notify(); throw Error('Invalid native recording inventory.'); }
      const ids = new Set();
      let projected;
      try { projected = inventory.filter(item => item?.availability === 'available' && item.adapterImplemented === true && Array.isArray(item.channels) && item.channels.length > 0).map(item => {
        if (typeof item.id !== 'string' || !item.id || typeof item.instanceId !== 'string' || !item.instanceId || typeof item.name !== 'string' || !item.name || ids.has(item.id) || item.channels.length > 32 || item.channels.some(id => typeof id !== 'string' || !id) || new Set(item.channels).size !== item.channels.length || !Array.isArray(item.channelUnits) || item.channelUnits.length !== item.channels.length || item.channelUnits.some(unit => unit !== item.channelUnits[0]) || !['normalized', 'V'].includes(item.channelUnits[0])) throw Error('Invalid native recording capability.');
        ids.add(item.id); return Object.freeze({ ...item, channels: Object.freeze([...item.channels]), channelUnits: Object.freeze([...item.channelUnits]) });
      }); } catch (error) { entries = []; notify(); throw error; }
      entries = projected;
      notify(); return catalog.list();
    },
    resolve(id, instanceId) {
      const choice = entries.find(item => item.id === id && item.instanceId === instanceId && item.availability === 'available');
      if (!choice || disposed) return null; const kind = choice.channelUnits[0] === 'V' ? 'scope' : 'microphone';
      return Object.freeze({ mode: 'reviewed', kind, defaultChannels: kind === 'microphone' && choice.channels.length === 2 ? [0, 1] : undefined,
        createProvider: (selected, document) => createNativeRecordingProvider({ client, selection: selected, ...(releaseResults ? { getReleaseDestination: () => ({ documentId: document.id, revision: document.revision }) } : {}) }),
        configure(settings, selected) {
          if (selected.source !== choice.id || selected.instanceId !== choice.instanceId || !selected.channels.length || selected.channels.some(index => !Number.isSafeInteger(index) || index < 0 || index >= choice.channels.length) || new Set(selected.channels).size !== selected.channels.length) throw Error('Native input selection changed.');
          return { ...settings, channels: selected.channels.length, channelIds: selected.channels.map(index => choice.channels[index]), unit: choice.channelUnits[0] };
        } });
    },
    dispose() { if (disposed) return; disposed = true; generation++; entries = []; notify(); listeners.clear(); client.close(); }
  });
}
