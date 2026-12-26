// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiEditorRenderer.mjs
// This module mounts one MIDI editor host, coordinates its asynchronous document load, and disposes its resources. It delegates editing, rendering, playback, and workspace activation to instance-owned collaborators.
import { beginMidiLoad } from '/utils/midiLoadDiagnostics.mjs';
import { normalizeNotebookRelativePath } from '/utils/notebookPath.mjs';
import { ensureMidEditorModeLayout } from '/panels/workspace.mjs';
import { updateToolbarState } from '/panels/createToolbar.mjs';
import { clampNumber } from './MidiEditorHelpers.mjs';
import { createMidiEditorRoot, createMidiEditorElements } from './MidiEditorDom.mjs';
import { createMidiEditorHostContext } from './MidiEditorHostContext.mjs';
import { createMidiTrackVisibility } from './MidiTrackVisibility.mjs';
import { initializeMidiEditorPanels } from './MidiEditorPanels.mjs';
import { loadMidiEditorDocument } from './MidiEditorLoad.mjs';
import { installMeasureNavigation } from './MidiMeasureNavigation.mjs';
import { installTimeSignatureControls } from './MidiTimeSignatureControls.mjs';
import { readMidiAppearance, normalizeMidiAppearance, MIDI_APPEARANCE_KEY, USER_PREFERENCES_KEY } from '../../../ControlPanels/MidiKeyboardAppearance.mjs';
import { applyMidiScoreColors } from './MidiScoreColors.mjs';
import { registerPanelActiveTool } from '../../../../CursorFamilies/PanelActiveTool.mjs';
import { midiTimingAt, beatUnitLabel, customDurationTicks, quantizeHeldDuration } from './MidiTempo.mjs';

// Mount and dispose a specific generation without allowing stale loads to replace a newer host.
export function createMidiEditorRenderer(editorState, actions) {
  const {
    isActiveInstance, setActiveInstance, backspaceNote, clearNoteSelection,
    clearRenderEventHandlers, deleteSelectedNotes, deleteAtCursor, rippleDelete, transposeSelectedNotes, extractNotesForEditor, getEditorMIDI,
    handleMIDIAction, insertNote, invalidateNoteSystems, melodyCapture,
    midiCommandsActive, pauseScore, playScore, publishMidiLayers, installClipboard, insertRest, setSelectedDuration, selectionDuration, slurSelection,
    registerMIDIHotkeys, renderSheetMusic, renderVisibleSystems, reportMidiEditError,
    resetMidiPlaybackEngine, restartScore, saveMIDIFile, scheduleVisibleSystems,
    selectMidiTrack, setTrackVisibility, selectionSnapshot, setClef, setTempo, stopNotePreview,
    stopPlayback, syncMIDIToolbarState, syncMidiDirty, synchronizeTracks,
    updateInsertionCursor, cursorSnapshotAt, refreshNoteHighlights, scrollCaretIntoView, scrollNoteIntoView,
  } = actions;
  async function renderEditor(filePath, container) {
    const foreground = !window.__nvPanelTabContentIsActive || window.__nvPanelTabContentIsActive(container);
    let needsForegroundLayout = !foreground;
    if (foreground) {
      setActiveInstance(true);
      window.getEditorMIDI = getEditorMIDI;
      window.saveMIDIFile = saveMIDIFile;
    }
    if (!container) throw new Error("Container required");
    editorState.activeMidiCleanup?.();
    if (editorState.keydownHandler) document.removeEventListener("keydown", editorState.keydownHandler);
    if (editorState.resizeHandler) window.removeEventListener("resize", editorState.resizeHandler);
    editorState.keydownHandler = null; editorState.resizeHandler = null;
    const generation = ++editorState.midiRenderGeneration;
    container.innerHTML = "";
    const normalizedPath = normalizeNotebookRelativePath(filePath);
    editorState.currentFilePath = normalizedPath;
    editorState.midiMouseTool = 'midi-compose'; editorState.midiRange = null; editorState.midiRangePasteAtCursor = false;
    editorState.currentMidiBuffer = null;
    editorState.midiAppearance = readMidiAppearance();
    editorState.currentNotesData = [];
    editorState.midiDocument = null;
    editorState.midiHistory = null;
    if (editorState.systemScrollFrame !== null) { window.cancelAnimationFrame(editorState.systemScrollFrame); editorState.systemScrollFrame = null; }
    editorState.scoreLayout = null; editorState.multitrackLayout = null; editorState.wrappedLayout = null; editorState.keyboardSelection = null; editorState.mountedSystems = new Map();
    editorState.trackVisibility = createMidiTrackVisibility();
    editorState.scoreTrack = null; editorState.insertionCursor = null; editorState.cursorElement = null;
    clearNoteSelection();
    editorState.dragState = null;
    editorState.marqueeState = null;
    editorState.currentClef = "treble";
    editorState.midiIsDirty = false;
    editorState.playbackTempoBpm = clampNumber(editorState.playbackTempoBpm, 20, 400, 120);
    stopPlayback({ resetIndex: true });

    if (foreground) {
      window.NodevisionState.currentMode = "MIDIediting";
      window.NodevisionState.activeActionHandler = handleMIDIAction;
    }
    const currentTiming=()=>midiTimingAt(editorState.midiDocument,editorState.insertionCursor?.tick ?? 0,editorState.midiHistory?.revision);
    const midiTools = {
      play: playScore,
      pause: pauseScore,
      restart: restartScore,
      stop: () => stopPlayback({ resetIndex: true }),
      setTempo,
      getTempo: () => editorState.playbackTempoBpm,
      insertMidiNote: (midi, duration) => {
        if(!midiCommandsActive() || editorState.compositionMode!=='note')return false;
        if(typeof duration==='number' && editorState.scorePresentation==='wrapped') {editorState.scorePresentation='systems';renderSheetMusic();}
        return insertNote(midi,duration);
      },
      setEntryDuration: duration => { if (midiCommandsActive()) { setSelectedDuration(duration); syncMIDIToolbarState(); } },
      getEntryDuration: () => midiCommandsActive() ? selectionDuration() : 'q',
      getDurationInputMethod: () => editorState.durationInputMethod,
      getCustomDuration: () => editorState.customDurationBeats,
      getDurationTiming: () => {
        const info=currentTiming();
        return {...info,beatLabel:beatUnitLabel(info.meter),division:editorState.midiDocument?.division};
      },
      setDurationInputMethod: method => {
        if(!midiCommandsActive() || !['standard','custom','timed'].includes(method))return false;
        if(method==='timed' && currentTiming().reason)return false;
        editorState.durationInputMethod=method;window.dispatchEvent(new Event('nodevision-midi-duration-method'));return true;
      },
      setCustomDuration: value => {
        if(!midiCommandsActive())return false;
        try {customDurationTicks(value,editorState.midiDocument,currentTiming().meter);editorState.customDurationBeats=Number(value);window.dispatchEvent(new Event('nodevision-midi-duration-method'));return true;}
        catch(error){reportMidiEditError(error);return false;}
      },
      customDurationTicks: () => customDurationTicks(editorState.customDurationBeats,editorState.midiDocument,currentTiming().meter),
      quantizeHeldDuration: ms => {const timing=currentTiming();if(timing.reason)throw Error(timing.reason);return quantizeHeldDuration(ms,timing.tempo,editorState.midiDocument.division);},
      getCompositionMode: () => editorState.compositionMode,
      setCompositionMode: mode => {
        if (!midiCommandsActive() || !['note','rest'].includes(mode)) return false;
        editorState.compositionMode = mode;
        window.dispatchEvent(new CustomEvent('nodevision-midi-composition-mode', {detail:mode}));
        return true;
      },
      insertRest: duration => midiCommandsActive() && insertRest(duration),
      slurSelection: () => midiCommandsActive() && slurSelection(),
      deleteSelected: () => midiCommandsActive() && deleteAtCursor(false),
      backspace: () => midiCommandsActive() && backspaceNote(),
      eraseForward: () => midiCommandsActive() && deleteAtCursor(false),
      eraseBackward: () => midiCommandsActive() && deleteAtCursor(true),
      removeTimeForward: () => midiCommandsActive() && rippleDelete(false),
      removeTimeBackward: () => midiCommandsActive() && rippleDelete(true),
      moveSelectedNotesUp: () => midiCommandsActive() && transposeSelectedNotes(1),
      moveSelectedNotesDown: () => midiCommandsActive() && transposeSelectedNotes(-1),
      getMouseTool: () => editorState.midiMouseTool,
      setMouseTool: tool => {
        if(!midiCommandsActive()||!['midi-compose','midi-range','midi-lyrics'].includes(tool))return false;
        if(editorState.midiMouseTool==='midi-lyrics' && tool!=='midi-lyrics' && !editorState.midiLyricEditor?.finish())return false;
        const rangeLayoutChanged=(editorState.midiMouseTool==='midi-range') !== (tool==='midi-range');
        editorState.midiMouseTool=tool;
        if(tool!=='midi-range'){editorState.midiRange=null;editorState.rendererDiv?.querySelectorAll('[data-midi-range-overlay]').forEach(el=>el.remove());}
        const needsTimeline=(tool==='midi-lyrics'||tool==='midi-range') && editorState.scorePresentation==='wrapped';
        if(needsTimeline)editorState.scorePresentation='timeline';
        if(rangeLayoutChanged||needsTimeline)renderSheetMusic();
        editorState.rendererDiv?.setAttribute('data-midi-mouse-tool',tool);
        if(editorState.rendererDiv)editorState.rendererDiv.style.cursor=tool==='midi-lyrics'?'text':'';
        window.dispatchEvent(new CustomEvent('nv-contextual-cursor-family-changed',{detail:{providerId:'midi-cursor-tools',toolId:tool}}));return true;
      },
      isActive: midiCommandsActive,
      ownsFocus: target => midiCommandsActive() && editorState.midiRoot.contains(target),
      status: () => ({ ...editorState.playbackState, ...editorState.playbackEngine?.status(), tempoBpm: editorState.playbackTempoBpm }),
      mixer: () => editorState.mixerPanel?.state || null,
      seek: tick => editorState.playbackEngine?.seek(tick),
      preview: midi => editorState.playbackEngine?.preview(midi, editorState.scoreTrack?.index ?? 0, editorState.insertionCursor?.channel ?? 0),
    };
    if (foreground) window.NodevisionMIDITools = midiTools;
    syncMIDIToolbarState(foreground ? { fileIsDirty: false } : {});

    const wrapper = createMidiEditorRoot(container);
    editorState.midiRoot = wrapper;
    const unregisterTool=registerPanelActiveTool(wrapper,{currentMode:'MIDIediting',filePath:normalizedPath,getSelectedTool:()=>editorState.midiMouseTool,activateTool:tool=>midiTools.setMouseTool(tool)});
    const appearanceChanged = event => {
      editorState.midiAppearance = event?.detail?.preferences ? normalizeMidiAppearance(event.detail.preferences[MIDI_APPEARANCE_KEY]) : readMidiAppearance();
      applyMidiScoreColors(editorState.rendererDiv,editorState.midiAppearance); refreshNoteHighlights();
    };
    const appearanceStorageChanged = event => { if (event.key===USER_PREFERENCES_KEY || event.key===null) appearanceChanged(); };
    window.addEventListener('nodevision-user-preferences-changed',appearanceChanged);
    window.addEventListener('storage',appearanceStorageChanged);
    installClipboard?.(wrapper);

    const hostContext = createMidiEditorHostContext(editorState, { wrapper, generation, midiTools }, {
      isActiveInstance,
      setActiveInstance,
      getNeedsForegroundLayout: () => needsForegroundLayout, setNeedsForegroundLayout: value => { needsForegroundLayout = value; },
      invalidateNoteSystems, stopPlayback, stopNotePreview, publishMidiLayers, handleMIDIAction, getEditorMIDI,
      saveMIDIFile, renderSheetMusic, renderVisibleSystems, updateInsertionCursor, syncMIDIToolbarState,
    });
    container.__nvMidiEditorContext = hostContext;

    installMeasureNavigation(wrapper, editorState, { clearNoteSelection, cursorSnapshotAt, refreshNoteHighlights, updateInsertionCursor, scrollCaretIntoView, scrollNoteIntoView, renderSheetMusic });
    installTimeSignatureControls(wrapper, editorState, { selectionSnapshot, stopPlayback, renderSheetMusic, syncMidiDirty, syncMIDIToolbarState, reportMidiEditError });
    const elements = createMidiEditorElements(wrapper, scheduleVisibleSystems);
    const editorArea = elements.editorArea;
    editorState.editorAreaDiv = editorArea; editorState.rendererDiv = elements.rendererDiv; editorState.statusDiv = elements.statusDiv;
    editorState.melodyCaptureHost = elements.melodyCaptureHost; editorState.melodyPreviewHost = elements.melodyPreviewHost;

    // GraphicalEditor invokes the returned cleanup when this host is replaced.
    const operation = beginMidiLoad("editor");
    const loadController = new AbortController();
    let resizeObserver = null;
    const cleanup = () => {
      loadController.abort();
      editorState.midiTimingControlsCleanup?.();editorState.midiTimingControlsCleanup=null;
      resizeObserver?.disconnect();
      window.removeEventListener('nodevision-user-preferences-changed',appearanceChanged);
      window.removeEventListener('storage',appearanceStorageChanged);
      unregisterTool();
      if (editorState.midiRoot !== wrapper || generation !== editorState.midiRenderGeneration) return;
      if (container.__nvMidiEditorContext === hostContext) delete container.__nvMidiEditorContext;
      if (isActiveInstance()) setActiveInstance(false);
      editorState.midiRenderGeneration += 1;
      editorState.activeMidiCleanup = null;
      stopPlayback({ resetIndex: true, rerender: false });
      editorState.playbackEngine?.dispose(); editorState.playbackEngine = null;
      const audioContext = editorState.playbackState.ctx;
      editorState.playbackState.ctx = null; editorState.playbackState.gain = null;
      if (audioContext && audioContext.state !== "closed") audioContext.close().catch(() => {});
      stopNotePreview();
      melodyCapture.dispose();
      if (editorState.dragRenderFrame !== null) window.cancelAnimationFrame(editorState.dragRenderFrame);
      if (editorState.systemScrollFrame !== null) window.cancelAnimationFrame(editorState.systemScrollFrame);
      if (editorState.noteScrollFrame !== null) window.cancelAnimationFrame(editorState.noteScrollFrame);
      editorState.dragRenderFrame = null; editorState.systemScrollFrame = null; editorState.noteScrollFrame = null;
      editorArea.removeEventListener("scroll", scheduleVisibleSystems);
      if (editorState.keydownHandler) document.removeEventListener("keydown", editorState.keydownHandler);
      if (editorState.resizeHandler) window.removeEventListener("resize", editorState.resizeHandler);
      editorState.keydownHandler = null; editorState.resizeHandler = null;
      clearRenderEventHandlers();
      if (window.NodevisionMIDITools === midiTools) delete window.NodevisionMIDITools;
      window.dispatchEvent(new Event('nodevision-midi-context-changed'));
      if (window.getEditorMIDI === getEditorMIDI) delete window.getEditorMIDI;
      if (window.saveMIDIFile === saveMIDIFile) delete window.saveMIDIFile;
      if (window.NodevisionState?.activeActionHandler === handleMIDIAction) {
        window.NodevisionState.activeActionHandler = null;
        if (window.NodevisionState.currentMode === "MIDIediting") updateToolbarState({ currentMode: "Default" });
      }
      if (window.MIDILayersContext === editorState.midiLayers) { delete window.MIDILayersContext; window.dispatchEvent(new Event('nv-midi-layers-provider-changed')); }
      editorState.mixerPanel?.dispose(); editorState.midiLayers?.dispose();
      editorState.currentMidiBuffer = null; editorState.midiDocument = null; editorState.midiHistory = null; editorState.mixerPanel = null; editorState.midiLayers = null; editorState.trackSelections.clear();
      editorState.currentNotesData = []; editorState.scoreTrack = null; editorState.scoreLayout = null; editorState.multitrackLayout = null; editorState.keyboardSelection = null;
      editorState.renderedNotes = []; editorState.renderedNoteXs = []; editorState.renderedNoteBoxes = []; editorState.mountedSystems.clear();
      editorState.activeStave = null; editorState.dragState = null; editorState.marqueeState = null;
      clearNoteSelection();
      editorState.midiRoot = null; editorState.rendererDiv = null; editorState.editorAreaDiv = null; editorState.statusDiv = null;
      editorState.cursorElement?.remove(); editorState.cursorElement = null; editorState.insertionCursor = null;
      editorState.melodyCaptureHost = null; editorState.melodyPreviewHost = null;
    };
    editorState.activeMidiCleanup = cleanup;
    hostContext.destroy = cleanup;

    const initializePanels = () => initializeMidiEditorPanels(editorState, { wrapper, editorArea }, {
      selectionSnapshot, reportMidiEditError, stopPlayback, syncMidiDirty, syncMIDIToolbarState, selectMidiTrack, synchronizeTracks, publishMidiLayers, resetMidiPlaybackEngine, setClef, setTrackVisibility, renderSheetMusic
    });
    const loadResult = await loadMidiEditorDocument(editorState,
      { normalizedPath, loadController, operation, generation, wrapper, container, cleanup },
      { extractNotesForEditor, initializePanels, renderSheetMusic, syncMIDIToolbarState });
    if (loadResult === "stale") return;
    if (loadResult === "error") return cleanup;

    registerMIDIHotkeys(normalizedPath);

    try {
      const editorCell = container?.closest?.(".panel-cell");
      if (editorCell && isActiveInstance() && (!window.__nvPanelTabContentIsActive || window.__nvPanelTabContentIsActive(container))) {
        operation?.record("mode-layout-start");
        await ensureMidEditorModeLayout({ editorCell, operation });
        operation?.record("mode-layout-end");
      }
    } catch (err) {
      console.warn("MIDI editor: failed to apply MIDI editor mode layout:", err);
    }

    if (generation !== editorState.midiRenderGeneration || editorState.midiRoot !== wrapper || !container.isConnected || !container.contains(wrapper)) { cleanup(); return; }
    if (editorState.resizeHandler) {
      window.removeEventListener("resize", editorState.resizeHandler);
    }
    editorState.resizeHandler = () => {
      if (!editorState.midiRoot?.isConnected) return;
      if (!isActiveInstance()) { needsForegroundLayout = true; return; }
      const hostWidth = editorState.rendererDiv?.parentElement?.clientWidth || editorState.midiRoot.clientWidth || 800;
      if (Math.max(360, hostWidth - 24) !== editorState.scoreWidth) renderSheetMusic();
      else if (editorState.editorAreaDiv.clientHeight !== editorState.lastViewportHeight) renderVisibleSystems();
    };
    window.addEventListener("resize", editorState.resizeHandler);
    if (typeof ResizeObserver === 'function') { resizeObserver = new ResizeObserver(editorState.resizeHandler); resizeObserver.observe(editorArea); }
    return cleanup;
  }

  return { renderEditor };
}
