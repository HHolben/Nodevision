// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiMixerState.mjs
// This module owns temporary per-document MIDI mixer settings without modifying canonical MIDI events. It calculates independent track gains with explicit mute precedence and supports multiple simultaneous solo selections.

export function createMidiMixerState(doc, onChange = () => {}) {
  const settings = new Map(doc.tracks.map(track => [track, { volume: 100, mute: false, solo: false }]));
  const listeners = new Set();
  const get = track => {
    if (doc.tracks.includes(track) && !settings.has(track)) settings.set(track, { volume: 100, mute: false, solo: false });
    const value = settings.get(track);
    if (!value) throw new Error('Invalid MIDI mixer track');
    return value;
  };
  return {
    get(track) { return { ...get(track) }; },
    subscribe(listener) {
      if (typeof listener !== 'function') throw new Error('MIDI mixer listener must be a function');
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    gain(track) {
      const value = get(track);
      const anySolo = doc.tracks.some(candidate => get(candidate).solo);
      return value.mute || (anySolo && !value.solo) ? 0 : value.volume / 127;
    },
    set(track, updates) {
      const value = get(track);
      if (updates.volume !== undefined) {
        const volume = Number(updates.volume);
        if (!Number.isInteger(volume) || volume < 0 || volume > 127) throw new Error('MIDI mixer volume must be an integer from 0 to 127');
        value.volume = volume;
      }
      if (updates.mute !== undefined) value.mute = Boolean(updates.mute);
      if (updates.solo !== undefined) value.solo = Boolean(updates.solo);
      onChange(track);
      for (const listener of listeners) listener(track.index);
    },
  };
}
