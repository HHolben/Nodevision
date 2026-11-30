// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiTrackVisibility.mjs
// This module reads per-track notation visibility from the canonical MIDI document without consulting playback mixer state. Ordinary MIDI tracks without recognized notation metadata default to visible.
import { readVisibility } from './MidiNotationMetadata.mjs';
export function createMidiTrackVisibility() {
  return { isVisible: track => !!track && readVisibility(track) !== 'hidden' };
}
