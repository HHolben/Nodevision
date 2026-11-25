// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiEditorTracks.mjs
// This module coordinates one MIDI editor's active track and Layers provider. It retains track-specific selection, reuses the canonical document, and synchronizes the mixer and playback engine when track structure changes.
import { insertionBoundary } from './MidiInsertionCursor.mjs';
import { trackChannels } from './MidiPrograms.mjs';

// Route track and Layers changes through the owning editor's existing operations.
export function createMidiEditorTracks(state, actions) {
  const {
    isActive, reportMidiEditError, stopPlayback, selectionSnapshot,
    rebuildScoreView, restoreSelection, renderSheetMusic, syncMIDIToolbarState,
    resetMidiPlaybackEngine, syncMidiDirty,
  } = actions;
  function publishMidiLayers() {
    if (isActive() && state.midiLayers) window.MIDILayersContext = state.midiLayers;
    else if (window.MIDILayersContext === state.midiLayers) delete window.MIDILayersContext;
    window.dispatchEvent(new Event('nv-midi-layers-provider-changed'));
  }
  function openMidiLayers() {
    const editorCell = state.midiRoot?.closest('.panel-cell');
    const layout = editorCell?.closest('[data-nv-mode-layout-id="MidEditorMode"]');
    const target = layout?.querySelector('.panel-cell[data-id="FileManager"]') || [...(layout?.querySelectorAll('.panel-cell') || [])].find(cell => cell !== editorCell);
    if (!target || !window.__nvOpenPanelTab) { reportMidiEditError(new Error('Open a second workspace cell to show MIDI Layers beside the score.')); return; }
    window.__nvOpenPanelTab(target, 'SVGLayersPanel', 'InfoPanel', { __nvPreserveActiveContext: true, preferredContext: 'midi' });
  }
  function selectMidiTrack(track) {
    if (!state.midiDocument.tracks.includes(track) || track === state.scoreTrack) return;
    stopPlayback({ resetIndex: true });
    state.trackSelections.set(state.scoreTrack, selectionSnapshot());
    state.scoreTrack = track; rebuildScoreView();
    state.insertionCursor = insertionBoundary(state.midiDocument, track, 0, trackChannels(track)[0] ?? 0);
    const saved = state.trackSelections.get(track);
    if (saved?.cursor) saved.cursor.track = track.index;
    restoreSelection(saved); renderSheetMusic();
    state.statusDiv.textContent = state.currentNotesData.length ? `Editing track ${track.index + 1}.` : `Track ${track.index + 1} has no paired notes.`;
    syncMIDIToolbarState();
  }
  function synchronizeTracks(preferred) {
    const fallback = state.midiDocument.tracks[Math.min(preferred?.index ?? 0, state.midiDocument.tracks.length - 1)];
    const next = state.midiDocument.tracks.includes(preferred) ? preferred : fallback;
    if (next !== state.scoreTrack) selectMidiTrack(next);
    else if (state.insertionCursor) state.insertionCursor.track = state.scoreTrack.index;
    state.mixerPanel.refreshStructure(); state.midiLayers?.refresh(); resetMidiPlaybackEngine();
    syncMidiDirty(); syncMIDIToolbarState();
  }

  return { publishMidiLayers, openMidiLayers, selectMidiTrack, synchronizeTracks };
}
