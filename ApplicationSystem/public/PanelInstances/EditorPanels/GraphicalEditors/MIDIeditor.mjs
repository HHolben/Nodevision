// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditor.mjs
// This module composes a separate graphical MIDI editor instance for each host. It connects canonical documents, score interaction, playback, and workspace lifecycle without sharing document state.
import { createMidiLyricEditor } from './MIDIeditorComponents/MidiLyricEditor.mjs';
import { createMidiClipboard, installMidiClipboard } from './MIDIeditorComponents/MidiClipboard.mjs';

import { updateToolbarState } from "/panels/createToolbar.mjs";
import { createMidiMelodyCapture } from "./MIDIeditorComponents/MidiMelodyCapture.mjs";
import { createMidiEditorSave } from "./MIDIeditorComponents/MidiEditorSave.mjs";
import { createMidiNotePreview } from "./MIDIeditorComponents/MidiNotePreview.mjs";
import { createMidiEditorSelection } from "./MIDIeditorComponents/MidiEditorSelection.mjs";
import { createMidiToolbarAction } from "./MIDIeditorComponents/MidiToolbarActions.mjs";
import { createMidiEditorKeyboard } from "./MIDIeditorComponents/MidiEditorKeyboard.mjs";
import { createMidiEditorCommands } from "./MIDIeditorComponents/MidiEditorCommands.mjs";
import { createMidiScoreSystems } from "./MIDIeditorComponents/MidiScoreSystems.mjs";
import { createMidiEditorCursor } from "./MIDIeditorComponents/MidiEditorCursor.mjs";
import { createMidiEditorTransport } from "./MIDIeditorComponents/MidiEditorTransport.mjs";
import { createMidiScoreViewport } from "./MIDIeditorComponents/MidiScoreViewport.mjs";
import { createMidiScoreController } from "./MIDIeditorComponents/MidiScoreController.mjs";
import { createMidiEditorRenderer } from "./MIDIeditorComponents/MidiEditorRenderer.mjs";
import { createMidiEditorDocument } from "./MIDIeditorComponents/MidiEditorDocument.mjs";
import { createMidiEditorTracks } from "./MIDIeditorComponents/MidiEditorTracks.mjs";
import { createMidiEditorState } from "./MIDIeditorComponents/MidiEditorState.mjs";
import { RHYTHMS } from "./MIDIeditorComponents/MidiRhythm.mjs";
import { resolveRest } from "./MIDIeditorComponents/MidiInferredRests.mjs";
import { createMidiSlurCommand } from './MIDIeditorComponents/MidiSlurCommands.mjs';

// The workspace may keep several MIDI tabs alive at once. Each instance owns
// its document, history, rendering, and callbacks; only the foreground instance
// publishes the legacy global toolbar/save APIs.
let activeMidiInstance = null;
let activeMidiCursor = null;
function activateMidiInstance(token) {
  if (activeMidiInstance !== token) { activeMidiCursor?.remove(); activeMidiCursor = null; }
  activeMidiInstance = token;
}
const midiHostInstances = new WeakMap();
function createMidiEditorInstance() {
  // Each editor owns its document, score and audio state.
  const instanceToken = {};

  const editorState = createMidiEditorState();

  const { stopNotePreview, previewNoteEntry } = createMidiNotePreview(editorState.playbackState);

  const melodyCapture = createMidiMelodyCapture({
    getCaptureHost: () => editorState.melodyCaptureHost, getPreviewHost: () => editorState.melodyPreviewHost,
    getTempo: () => editorState.playbackTempoBpm, getStatus: () => editorState.statusDiv,
    reportMidiEditError: (...args) => reportMidiEditError(...args),
  });

  const { syncMidiDirty, scoreProfileStart, scoreProfileEnd, notationDuration, rebuildScoreView,
    extractNotesForEditor, durationTicks, reportMidiEditError } = createMidiEditorDocument(editorState, {
    isActive: () => activeMidiInstance === instanceToken,
    updateSelectionType: (...args) => updateSelectionType(...args),
  });

  const { clearRenderEventHandlers, scheduleDragRender, isIndexSelected, updatePlaybackHighlight,
    refreshNoteHighlights, mountedNoteIndices, indicesInsideRect, makeVexNote, renderSheetMusic } = createMidiScoreController(editorState, {
    getSelection: () => selection, updateInsertionCursor: (...args) => updateInsertionCursor(...args),
    renderVisibleSystems: (...args) => renderVisibleSystems(...args), scoreProfileStart, scoreProfileEnd,
    getPointerActions: () => scorePointerActions, notationDuration, selectMidiTrack: (...args) => selectMidiTrack(...args),
  });

  // Bind selection, cursor and virtualized score controllers to this instance.
  const selection = createMidiEditorSelection({ getDocument: () => editorState.midiDocument, getTrack: () => editorState.scoreTrack,
    getNotes: () => editorState.currentNotesData, getCursor: () => editorState.insertionCursor, setCursor: value => { editorState.insertionCursor = value; } });
  const { getSelectedIndices, selectionSnapshot, restoreSelection, updateSelectionType,
    clearNoteSelection, selectSingleIndex, addIndexToSelection, selectRangeToIndex, setSelectionFromIndices } = selection;

  const { cursorSnapshotAt, updateInsertionCursor, moveInsertionCursor, jumpInsertionCursor, placeInsertionCursor, scrollCaretIntoView } = createMidiEditorCursor(editorState, {
    isActive: () => activeMidiInstance === instanceToken,
    setActiveCursor: value => { activeMidiCursor = value; },
    selection, scrollNoteIntoView: (...args) => scrollNoteIntoView(...args),
    clearNoteSelection, refreshNoteHighlights,
  });

  const { renderVisibleSystems, invalidateNoteSystems } = createMidiScoreSystems(editorState, {
    scoreProfileStart, scoreProfileEnd, makeVexNote, notationDuration, updatePlaybackHighlight, updateInsertionCursor, refreshNoteHighlights, renderSheetMusic: (...args) => renderSheetMusic(...args)
  });

  function midiCommandsActive() {
    return activeMidiInstance === instanceToken && editorState.midiRoot?.isConnected && window.NodevisionState?.currentMode === 'MIDIediting';
  }

  const { noteIsVisible, viewportAnchor, restoreViewportAnchor, incrementalBatchIsPractical, updateStructureView,
    updateDurationSystems, scheduleVisibleSystems, scrollNoteIntoView } = createMidiScoreViewport(editorState, {
    scoreProfileStart, scoreProfileEnd, notationDuration, updateSelectionType, renderVisibleSystems, renderSheetMusic: (...args) => renderSheetMusic(...args),
  });

  const scorePointerActions = {
    midiCommandsActive, mountedNoteIndices, clearNoteSelection, refreshNoteHighlights,
    syncMIDIToolbarState, placeInsertionCursor, addIndexToSelection, selectRangeToIndex,
    isIndexSelected, selectSingleIndex, updateSelectionType, cursorSnapshotAt,
    previewNoteEntry, getSelectedIndices, setSelectionFromIndices, indicesInsideRect,
    updateInsertionCursor, scheduleDragRender, selectionSnapshot, syncMidiDirty,
    reportMidiEditError, invalidateNoteSystems, selection, restoreSelection,
    stopPlayback: (...args) => stopPlayback(...args),
    insertRest: () => insertRest(),
    rebuildAfterDrag: () => { const saved = selectionSnapshot(); rebuildScoreView(); restoreSelection(saved); renderSheetMusic(); },
  };

  // Bind editing, transport and workspace operations after their dependencies exist.
  const { stopPlayback, playScore, restartScore, pauseScore, setTempo, resetMidiPlaybackEngine } = createMidiEditorTransport(editorState, {
    isActive: () => activeMidiInstance === instanceToken, getSelectedIndices, updatePlaybackHighlight, syncMIDIToolbarState, reportMidiEditError,
  });

  const { insertNote, backspaceNote, deleteAtCursor, rippleDelete, transposeSelectedNotes, insertRest, deleteSelectedNotes, setSelectedDuration, setClef } = createMidiEditorCommands(editorState, {
    selection, viewportAnchor, noteIsVisible, durationTicks,
    selectionSnapshot, cursorSnapshotAt, reportMidiEditError, updateStructureView,
    restoreSelection, refreshNoteHighlights, scrollNoteIntoView, syncMidiDirty,
    syncMIDIToolbarState, getSelectedIndices, stopPlayback, incrementalBatchIsPractical,
    rebuildScoreView, renderSheetMusic, restoreViewportAnchor, updateDurationSystems, scrollCaretIntoView, previewNoteEntry,
  });
  const slurSelection=createMidiSlurCommand(editorState,{selection,selectionSnapshot,renderSheetMusic,syncMidiDirty,syncMIDIToolbarState,reportMidiEditError});

  const { publishMidiLayers, openMidiLayers, selectMidiTrack, setTrackVisibility, refreshTrackVisibility, synchronizeTracks } = createMidiEditorTracks(editorState, {
    isActive: () => activeMidiInstance === instanceToken, reportMidiEditError, stopPlayback, selectionSnapshot,
    rebuildScoreView, restoreSelection, renderSheetMusic, syncMIDIToolbarState, resetMidiPlaybackEngine, syncMidiDirty,
  });

  const lyricEditor = createMidiLyricEditor(editorState, { isActive:midiCommandsActive, getSelectedIndices,
    selectionSnapshot, syncMidiDirty, syncMIDIToolbarState, renderSheetMusic, reportMidiEditError, selectMidiTrack });
  editorState.midiLyricEditor = lyricEditor;
  const handleMIDIAction = createMidiToolbarAction({ midiCommandsActive, openMidiLayers, getMixerPanel: () => editorState.mixerPanel,
    insertNote, insertRest, setSelectedDuration, setClef, getTrack: () => editorState.scoreTrack, melodyCapture,
    setScorePresentation: value => {
      if (value==='wrapped' && ['midi-lyrics','midi-range'].includes(editorState.midiMouseTool) && !window.NodevisionMIDITools?.setMouseTool('midi-compose')) return;
      if(value==='wrapped' && editorState.midiDocument?.notes.some(note=>!note.on.deleted && !note.off.deleted && !RHYTHMS.some(([,beats])=>beats*editorState.midiDocument.division===note.off.tick-note.on.tick))) {
        value='systems';if(editorState.statusDiv)editorState.statusDiv.textContent='Using systems view to show tied and tuplet note durations accurately.';
      }
      editorState.scorePresentation = value; renderSheetMusic();
    }, openLyrics:()=>{if(window.NodevisionMIDITools?.setMouseTool('midi-lyrics'))lyricEditor.open();} });

  function selectionDuration() {
    const events = [...selection.state.ids].map(id => editorState.midiDocument?.noteOrder.byId(id) || resolveRest(editorState.midiDocument,id)).filter(Boolean);
    const durations = new Set(events.map(event => event.event || event.inferred ? (RHYTHMS.some(([value])=>value===event.duration) ? event.duration : '') : RHYTHMS.find(([, beats]) => beats * editorState.midiDocument.division === event.off.tick - event.on.tick)?.[0] ?? ''));
    return events.length ? (durations.size === 1 ? [...durations][0] : '') : (editorState.entryDuration || 'q');
  }
  function syncMIDIToolbarState(extraState = {}) {
    if (activeMidiInstance !== instanceToken) return;
    const profileStart = scoreProfileStart();
    updateSelectionType();
    const selected = selection.state.index >= 0 ? editorState.currentNotesData[selection.state.index] : null;
    const duration = selectionDuration();
    if (duration) editorState.entryDuration = duration;
    window.dispatchEvent(new CustomEvent('nodevision-midi-entry-duration', { detail:duration }));
    window.dispatchEvent(new CustomEvent('nodevision-midi-composition-mode', { detail:editorState.compositionMode }));
    const selectedType = selection.state.type || (selected ? (selected.rest ? "rest" : "note") : null);
    const next = {
      ...extraState,
      currentMode: "MIDIediting",
      activeActionHandler: handleMIDIAction,
      midiHasSelection: Boolean(selectedType),
      midiSelectedType: selectedType,
      midiSelectionCount: selection.state.ids.size,
      midiTempoBpm: editorState.playbackTempoBpm,
    };
    const current = window.NodevisionState;
    if (!current || Object.entries(next).some(([key, value]) => current[key] !== value)) updateToolbarState(next, { rebuildDropdowns: false });

    scoreProfileEnd("toolbarSelection", profileStart);
  }

  const { getEditorMIDI, saveMIDIFile } = createMidiEditorSave({
    getDocument: () => editorState.midiDocument, getHistory: () => editorState.midiHistory,
    getFilePath: () => editorState.currentFilePath, syncMidiDirty, prepareSave: () => lyricEditor.finish(),
    getDiskRevision: () => editorState.midiDiskRevision, setDiskRevision: value => { editorState.midiDiskRevision = value; },
    getReloadElement: () => editorState.midiRoot,
  });

  const clipboard = createMidiClipboard(editorState, { isActive: midiCommandsActive, getSelectedIndices, selectionSnapshot, cursorSnapshotAt,
    deleteSelectedNotes, rebuildScoreView, renderSheetMusic, restoreSelection, syncMidiDirty, syncMIDIToolbarState, reportMidiEditError, stopPlayback });
  const { registerMIDIHotkeys } = createMidiEditorKeyboard(editorState, {
    isActive: () => activeMidiInstance === instanceToken,
    stopPlayback, viewportAnchor, syncMidiDirty, syncMIDIToolbarState,
    synchronizeTracks, selectMidiTrack, refreshTrackVisibility, notationDuration, restoreSelection, invalidateNoteSystems,
    updateDurationSystems, refreshNoteHighlights, incrementalBatchIsPractical, updateStructureView,
    rebuildScoreView, renderSheetMusic, restoreViewportAnchor, reportMidiEditError,
    saveMIDIFile, getSelectedIndices, deleteSelectedNotes, backspaceNote, deleteAtCursor, rippleDelete, transposeSelectedNotes,
    moveInsertionCursor, jumpInsertionCursor,
  });

  const { renderEditor } = createMidiEditorRenderer(editorState, {
    isActiveInstance: () => activeMidiInstance === instanceToken,
    setActiveInstance: value => activateMidiInstance(value ? instanceToken : null),
    backspaceNote, deleteAtCursor, rippleDelete, transposeSelectedNotes, clearNoteSelection, clearRenderEventHandlers, deleteSelectedNotes,
    extractNotesForEditor, getEditorMIDI, handleMIDIAction, insertNote, insertRest, setSelectedDuration, selectionDuration, slurSelection,
    invalidateNoteSystems, melodyCapture, midiCommandsActive, pauseScore,
    installClipboard: root => installMidiClipboard(root, clipboard),
    playScore, publishMidiLayers, registerMIDIHotkeys, renderSheetMusic,
    renderVisibleSystems, reportMidiEditError, resetMidiPlaybackEngine, restartScore,
    saveMIDIFile, scheduleVisibleSystems, selectMidiTrack, selectionSnapshot,
    setClef, setTrackVisibility, setTempo, stopNotePreview, stopPlayback, syncMIDIToolbarState,
    syncMidiDirty, synchronizeTracks, updateInsertionCursor, cursorSnapshotAt, refreshNoteHighlights, scrollCaretIntoView, scrollNoteIntoView,
  });

  return { renderEditor };
}

export async function renderEditor(filePath, container) {
  if (!container) throw new Error("Container required");
  midiHostInstances.get(container)?.cleanup?.();
  const entry = { cleanup: null };
  midiHostInstances.set(container, entry);
  const cleanup = await createMidiEditorInstance().renderEditor(filePath, container);
  if (midiHostInstances.get(container) !== entry) {
    cleanup?.();
    return;
  }
  entry.cleanup = cleanup;
  return () => {
    if (midiHostInstances.get(container) === entry) midiHostInstances.delete(container);
    cleanup?.();
  };
}
