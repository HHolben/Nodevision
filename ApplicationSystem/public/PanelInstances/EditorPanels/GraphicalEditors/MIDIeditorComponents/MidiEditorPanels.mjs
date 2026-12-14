// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiEditorPanels.mjs
// This module connects a MIDI editor's instrument mixer, track manager, and Layers context to its canonical document. It routes track and program actions back to the owning editor and leaves those panels independently disposable.
import { createMidiVerseActions } from './MidiVerseLayers.mjs';
import { musicalTracks } from './MidiMultiLayout.mjs';
import { createMidiMixerPanel } from './MidiMixerPanel.mjs';
import { createMidiLayersContext } from './MidiLayersContext.mjs';
import { createMidiTrackManager } from './MidiTrackManager.mjs';

// Construct both interfaces around the same editor-owned document and history.
export function initializeMidiEditorPanels(context, { wrapper, editorArea }, actions) {
  const {
    selectionSnapshot, reportMidiEditError, stopPlayback, syncMidiDirty,
    syncMIDIToolbarState, selectMidiTrack, synchronizeTracks, publishMidiLayers,
    resetMidiPlaybackEngine, setClef, setTrackVisibility, renderSheetMusic,
  } = actions;
  context.mixerPanel = createMidiMixerPanel(context.midiDocument, context.midiHistory, {
    active: () => context.scoreTrack,
    selection: selectionSnapshot,
    error: reportMidiEditError,
    changed: () => { stopPlayback({ resetIndex: false }); syncMidiDirty(); syncMIDIToolbarState(); },
    layersChanged: () => context.midiLayers?.refresh(),
    selectTrack: selectMidiTrack,
  });
  wrapper.insertBefore(context.mixerPanel.element, editorArea);
  const lyricModeLabel = document.createElement('label'), lyricMode = document.createElement('select');
  lyricModeLabel.textContent = 'Note editing: ';
  lyricMode.setAttribute('aria-label', 'Include lyrics in note editing');
  for (const [value, label] of [['notes', 'Notes only'], ['all', 'Notes and all verses'], ['active', 'Notes and active verse']]) lyricMode.add(new Option(label, value));
  lyricMode.value = context.combinedLyricMode || 'notes';
  lyricMode.onchange = () => { context.combinedLyricMode = lyricMode.value; };
  lyricModeLabel.append(lyricMode); wrapper.insertBefore(lyricModeLabel, editorArea);

  const owningDocument = context.midiDocument;
  const manageMidiTrack = createMidiTrackManager(context.midiDocument, context.midiHistory, {
    active: () => context.scoreTrack, selection: selectionSnapshot, error: reportMidiEditError,
    isCurrent: () => wrapper.isConnected && context.midiDocument === owningDocument,
    renamed: () => { context.mixerPanel.refreshStructure(); context.midiLayers.refresh(); syncMidiDirty(); },
    beforeStructure: () => { stopPlayback({ resetIndex: true }); context.trackSelections.set(context.scoreTrack, selectionSnapshot()); },
    changed: synchronizeTracks,
  });
  context.midiVerseActions = createMidiVerseActions(context, { selectionSnapshot, reportMidiEditError, syncMidiDirty, renderSheetMusic, selectMidiTrack });
  context.midiLayers = createMidiLayersContext(context.midiDocument, {
    ...context.midiVerseActions,
    active: () => context.scoreTrack,
    setClef: (track, clef) => setClef(clef, track),
    visible: track => context.trackVisibility.isVisible(track),
    lyricsVisible: track => !context.hiddenLyricTracks?.has(track),
    setLyricsVisible: (track,visible) => { if (visible) context.hiddenLyricTracks.delete(track); else context.hiddenLyricTracks.add(track); renderSheetMusic?.(); },
    setVisible: (track, visible) => setTrackVisibility(track, visible),
    select: track => context.mixerPanel.selectTrack(track),
    assign: (track, channel, program) => context.mixerPanel.assign(track, channel, program),
    rename: track => manageMidiTrack('rename', track),
    remove: track => manageMidiTrack('remove', track),
    add: () => manageMidiTrack('add'),
  });
  context.rendererDiv.hidden = !musicalTracks(context.midiDocument, context.trackVisibility, context.scoreTrack).length;
  publishMidiLayers(); resetMidiPlaybackEngine();
}
