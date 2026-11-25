// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiInstruments.mjs
// This module defines the initial General MIDI instruments and distinguishes their display numbers from the program bytes stored in MIDI events. Its identifiers describe fallback synthesis routes and do not claim to provide recorded instrument samples.

// General MIDI numbers shown to musicians are one greater than MIDI bytes.
export const MIDI_INSTRUMENTS = Object.freeze([
  { id: 'piano', name: 'Acoustic Grand Piano', programByte: 0, family: 'Piano', range: [21, 108], audio: 'piano' },
  { id: 'glockenspiel', name: 'Glockenspiel', programByte: 9, family: 'Chromatic Percussion', range: [67, 103], audio: 'glockenspiel' },
  { id: 'marimba', name: 'Marimba', programByte: 12, family: 'Chromatic Percussion', range: [36, 96], audio: 'marimba' },
  { id: 'cello', name: 'Cello', programByte: 42, family: 'Strings', range: [36, 76], audio: 'cello' },
  { id: 'choir', name: 'Choir Aahs', programByte: 52, family: 'Ensemble', range: [48, 84], audio: 'choir' },
].map(instrument => Object.freeze({ ...instrument, gmNumber: instrument.programByte + 1, range: Object.freeze(instrument.range) })));

export function instrumentForProgram(programByte) {
  return MIDI_INSTRUMENTS.find(instrument => instrument.programByte === programByte) || null;
}
