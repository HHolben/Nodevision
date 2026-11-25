// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiPrograms.mjs
// This module prepares reversible initial channel program changes in a canonical MIDI document. It preserves later changes and other events while exposing shared channels and percussion to callers for an informed user interface.

// Channel state spans tracks for formats zero and one, but not format two.
export function channelTracks(doc, channel, track) {
  return doc.tracks.filter(candidate => (doc.format !== 2 || candidate === track) && candidate.events.some(event =>
    !event.deleted && event.data[0] < 0xf0 && (event.data[0] & 15) === channel));
}

export function trackChannels(track) {
  return [...new Set(track.events.filter(event => !event.deleted && event.data[0] < 0xf0)
    .map(event => event.data[0] & 15))].sort((a, b) => a - b);
}

// A new event precedes all existing same-tick events in its own track.
export function prepareInitialProgramChange(doc, track, channel, program) {
  if (!doc.tracks.includes(track)) throw new Error('Invalid MIDI track');
  if (!Number.isInteger(channel) || channel < 0 || channel > 15 || !Number.isInteger(program) || program < 0 || program > 127) throw new Error('Invalid MIDI channel or program');
  if (channel === 9) throw new Error('Channel 10 is reserved for General MIDI percussion');
  const firstNote = track.events.reduce((order, event) => !event.deleted && event.tick === 0 && event.data[0] === (0x90 | channel) && event.data[2] > 0 ? Math.min(order, event.order) : order, Infinity);
  const matching = track.events.filter(event => !event.deleted && event.tick === 0 && event.order < firstNote && event.data[0] === (0xc0 | channel)).sort((a, b) => a.order - b.order);
  const firstOrder = track.events.reduce((order, event) => event.tick === 0 ? Math.min(order, event.order) : order, 0);
  const event = matching.at(-1) || { id: doc.nextId++, tick: 0, order: firstOrder - 1, data: [0xc0 | channel, program], deleted: true };
  if (matching.length && event.data[1] === program) return null;
  const inserted = !matching.length;
  const before = { deleted: !!event.deleted, program: event.data[1] };
  const after = { deleted: false, program };
  return {
    apply(expected, target) {
      if (!!event.deleted !== expected.deleted || event.data[1] !== expected.program) throw new Error('MIDI history no longer matches the program event');
      if (inserted && !track.events.includes(event)) track.events.push(event);
      event.deleted = target.deleted;
      event.data[1] = target.program;
      track.modified = doc.modified = true;
    },
    before, after, event, track, sharedTracks: channelTracks(doc, channel, track),
  };
}
