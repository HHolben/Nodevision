// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiEditorTracks.mjs
// This module coordinates one MIDI editor's active track and Layers provider. It retains track-specific selection, reuses the canonical document, and synchronizes the mixer and playback engine when track structure changes.
import { musicalTracks } from './MidiMultiLayout.mjs';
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
  function selectMidiTrack(track, { preservePlayback = true } = {}) {
    if (!state.midiDocument.tracks.includes(track)) return;
    if (!state.trackVisibility.isVisible(track)) setTrackVisibility(track, true);
    if (track === state.scoreTrack) return;
    state.keyboardSelection = null;
    if (!preservePlayback) stopPlayback({ resetIndex: true });
    const tick = state.insertionCursor?.tick ?? 0;
    state.trackSelections.set(state.scoreTrack, selectionSnapshot());
    state.scoreTrack = track; if (state.rendererDiv) state.rendererDiv.hidden = false; rebuildScoreView();
    const rank = state.midiDocument.noteOrder.insertionRank({ track, id: -1, on: { tick, order: -Infinity } });
    state.insertionCursor = { ...insertionBoundary(state.midiDocument, track, rank, trackChannels(track)[0] ?? 0), tick };

    const saved = state.trackSelections.get(track);
    if (saved?.cursor) saved.cursor.track = track.index;
    restoreSelection(saved); renderSheetMusic();
    state.statusDiv.textContent = state.currentNotesData.length ? `Editing track ${track.index + 1}.` : `Track ${track.index + 1} has no paired notes.`;
    state.midiLayers?.refresh(); state.mixerPanel?.refresh(); syncMIDIToolbarState();
  }
  function setTrackVisibility(track, visible) {
    if (!state.midiDocument?.tracks.includes(track)) return;
    if (!state.midiHistory.setVisibility(track, visible, selectionSnapshot())) return;
    refreshTrackVisibility(); syncMidiDirty();
  }
  function refreshTrackVisibility() {
    const wasHidden = Boolean(state.rendererDiv?.hidden);
    const available = musicalTracks(state.midiDocument, state.trackVisibility, state.scoreTrack)[0];
    const hasActive = state.trackVisibility.isVisible(state.scoreTrack);
    if (!hasActive && available) selectMidiTrack(available, { preservePlayback: true });
    else if (available && state.midiDocument.tracks.length > 1) renderSheetMusic();
    const any = Boolean(available);
    if (state.rendererDiv) state.rendererDiv.hidden = !any;
    if (state.statusDiv && !any) state.statusDiv.textContent = 'No musical tracks are visible. Show or select a track in Layers to edit its score.';
    else if (state.statusDiv && wasHidden) state.statusDiv.textContent = `Editing track ${state.scoreTrack.index + 1}.`;
    state.midiLayers?.refresh();
  }
  function synchronizeTracks(preferred) {
    const tracks = state.midiDocument.tracks, eligible = musicalTracks(state.midiDocument, state.trackVisibility, state.scoreTrack);
    const visible = track => eligible.includes(track);
    const next = visible(preferred) ? preferred : visible(state.scoreTrack) ? state.scoreTrack : tracks.find(visible);
    if (next && next !== state.scoreTrack) selectMidiTrack(next);
    else if (!next && !tracks.includes(state.scoreTrack)) {
      state.scoreTrack = tracks[0]; rebuildScoreView();
      state.insertionCursor = insertionBoundary(state.midiDocument, state.scoreTrack, 0, trackChannels(state.scoreTrack)[0] ?? 0);
      restoreSelection(null); renderSheetMusic();
    } else { if (state.insertionCursor) state.insertionCursor.track = state.scoreTrack.index; if (tracks.length > 1 || state.multitrackLayout) renderSheetMusic(); }
    if (state.rendererDiv) state.rendererDiv.hidden = !next;
    state.mixerPanel.refreshStructure(); state.midiLayers?.refresh(); resetMidiPlaybackEngine();
    syncMidiDirty(); syncMIDIToolbarState();
  }

  return { publishMidiLayers, openMidiLayers, selectMidiTrack, setTrackVisibility, refreshTrackVisibility, synchronizeTracks };
}
