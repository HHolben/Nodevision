// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiSampleCache.mjs
// This module asynchronously decodes and caches instrument samples with a bounded least-recently-used memory budget. Active voices retain their own AudioBuffer references when cache entries are evicted or a library is removed.
export function createMidiSampleCache(limitBytes = 64 * 1024 * 1024) {
  const entries = new Map(), pending = new Map();
  let bytes = 0, hits = 0, decodes = 0, generation = 0;
  function remove(key) { const item = entries.get(key); if (item) { bytes -= item.bytes; entries.delete(key); } }
  return {
    get(key) { const item = entries.get(key); if (!item) return null; entries.delete(key); entries.set(key, item); hits++; return item.buffer; },
    async load(key, blob, ctx) {
      const cached = this.get(key); if (cached) return cached;
      if (pending.has(key)) return pending.get(key);
      const version = generation;
      const promise = (async () => {
        const buffer = await ctx.decodeAudioData(await blob.arrayBuffer()); decodes++;
        const size = buffer.length * buffer.numberOfChannels * 4;
        if (size > limitBytes) throw new Error('Decoded sample exceeds the audio cache limit');
        if (size <= limitBytes && version === generation) {
          while (bytes + size > limitBytes && entries.size) remove(entries.keys().next().value);
          entries.set(key, { buffer, bytes: size }); bytes += size;
        }
        return buffer;
      })();
      pending.set(key, promise);
      try { return await promise; } finally { pending.delete(key); }
    },
    invalidate(prefix) { generation++; for (const key of entries.keys()) if (key.startsWith(prefix)) remove(key); },
    stats() { return { bytes, entries: entries.size, pending: pending.size, hits, decodes, limitBytes }; },
  };
}
