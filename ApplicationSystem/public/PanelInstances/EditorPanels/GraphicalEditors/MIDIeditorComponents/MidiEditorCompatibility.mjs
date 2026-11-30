// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiEditorCompatibility.mjs
// This module protects the graphical score editor from interpreting unsupported MIDI timing and track formats as a synchronized musical score. The canonical parser remains available for lossless inspection and round trips of these files.

// Format 2 contains independent sequences; SMPTE division expresses real time.
export function assertMidiScoreCompatibility(doc) {
  if (doc.format === 2) throw new Error('MIDI Format 2 contains independent sequences and is not supported by the graphical score editor.');
  if (doc.division & 0x8000) throw new Error('SMPTE-based MIDI timing is not supported by the graphical score editor.');
}
