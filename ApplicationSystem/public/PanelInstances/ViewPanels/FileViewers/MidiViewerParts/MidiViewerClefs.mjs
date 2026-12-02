// Nodevision/ApplicationSystem/public/PanelInstances/ViewPanels/FileViewers/MidiViewerParts/MidiViewerClefs.mjs
// This module resolves the viewer's track clefs using the canonical MIDI parser and the same notation metadata as the editor. Missing metadata and unsupported parser inputs retain the editor's treble fallback.
import { parseMidiDocument } from '../../../EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiDocument.mjs';
import { resolvedClef } from '../../../EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiClefs.mjs';

export function viewerTrackClefs(buffer) {
  return parseMidiDocument(buffer).tracks.map(resolvedClef);
}
export function viewerNotation(buffer) {
  const doc = parseMidiDocument(buffer);
  return { doc, clefs:doc.tracks.map(resolvedClef), rests:doc.rests.filter(rest => !rest.deleted).map(rest => ({track:rest.track.index,tick:rest.tick,duration:rest.duration})) };
}
