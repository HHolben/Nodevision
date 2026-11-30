// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiClefs.mjs
// This module defines pitched clefs and converts natural written staff positions to MIDI pitches. Sharps use the lower natural letter for the inverse mapping, matching the score renderer's spelling policy.
export const CLEFS = Object.freeze({
  treble: { name: 'Treble', glyph: '𝄞', reference: 67, line: 2, bottom: 64 },
  bass: { name: 'Bass', glyph: '𝄢', reference: 53, line: 4, bottom: 43 },
  alto: { name: 'Alto', glyph: '𝄡', reference: 60, line: 3, bottom: 53 },
  tenor: { name: 'Tenor', glyph: '𝄡', reference: 60, line: 4, bottom: 50 },
});
export const CLEF_OPTIONS = ['auto', ...Object.keys(CLEFS)];
const naturals = [0, 2, 4, 5, 7, 9, 11];
function stepOf(midi) {
  const octave = Math.floor(midi / 12), pitch = ((midi % 12) + 12) % 12;
  let letter = 0; while (letter < 6 && naturals[letter + 1] <= pitch) letter++;
  return octave * 7 + letter;
}
export function staffPositionToMidi(clef, position) {
  const base = CLEFS[clef]; if (!base || !Number.isInteger(position)) throw new Error('Invalid clef or staff position');
  const step = stepOf(base.bottom) + position, octave = Math.floor(step / 7), letter = ((step % 7) + 7) % 7;
  return octave * 12 + naturals[letter];
}
export function midiToStaffPosition(clef, midi) {
  if (!CLEFS[clef] || !Number.isInteger(midi)) throw new Error('Invalid clef or MIDI pitch');
  return stepOf(midi) - stepOf(CLEFS[clef].bottom);
}
export function resolvedClef(track) { return trackClef(track) === 'auto' ? 'treble' : trackClef(track); }
export function trackClef(track) { return readClef(track) || 'auto'; }
// Late import is safe because metadata validation does not depend on these mappings.
import { readClef } from './MidiNotationMetadata.mjs';

// Dragging keeps the initial sharp spelling while moving through diatonic staff positions.
export function midiFromStaffDrag(clef, midi, deltaY, stepHeight) {
  if (!(stepHeight > 0)) throw new Error('Invalid MIDI staff geometry');
  const position = midiToStaffPosition(clef, midi);
  const accidental = midi - staffPositionToMidi(clef, position);
  const target = position + Math.round(-deltaY / stepHeight);
  return Math.max(0, Math.min(127, staffPositionToMidi(clef, target) + accidental));
}
