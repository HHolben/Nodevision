// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiEditorPanels.mjs
// This module connects a MIDI editor's instrument mixer, track manager, and Layers context to its canonical document. It routes track and program actions back to the owning editor and leaves those panels independently disposable.
import { createMidiMixerPanel } from './MidiMixerPanel.mjs';
import { createMidiLayersContext } from './MidiLayersContext.mjs';
import { createMidiTrackManager } from './MidiTrackManager.mjs';

// Construct both interfaces around the same editor-owned document and history.
export function initializeMidiEditorPanels(context, { wrapper, editorArea }, actions) {
  const {
    selectionSnapshot, reportMidiEditError, stopPlayback, syncMidiDirty,
    syncMIDIToolbarState, selectMidiTrack, synchronizeTracks, publishMidiLayers,
    resetMidiPlaybackEngine,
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
  const manageMidiTrack = createMidiTrackManager(context.midiDocument, context.midiHistory, {
    active: () => context.scoreTrack, selection: selectionSnapshot, error: reportMidiEditError,
    renamed: () => { context.mixerPanel.refreshStructure(); context.midiLayers.refresh(); syncMidiDirty(); },
    beforeStructure: () => { stopPlayback({ resetIndex: true }); context.trackSelections.set(context.scoreTrack, selectionSnapshot()); },
    changed: synchronizeTracks,
  });
  context.midiLayers = createMidiLayersContext(context.midiDocument, {
    active: () => context.scoreTrack,
    select: track => context.mixerPanel.selectTrack(track),
    assign: (track, channel, program) => context.mixerPanel.assign(track, channel, program),
    rename: track => manageMidiTrack('rename', track),
    remove: track => manageMidiTrack('remove', track),
    add: () => manageMidiTrack('add'),
  });
  publishMidiLayers(); resetMidiPlaybackEngine();
}
