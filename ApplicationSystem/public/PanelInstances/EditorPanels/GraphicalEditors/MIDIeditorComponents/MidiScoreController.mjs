// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiScoreController.mjs
// This module coordinates one MIDI editor's score formatting, note highlights, and pointer-rendering lifecycle. It retains the owning editor's virtualized systems and delegates selection and viewport updates to its collaborators.
import { VexFlow as VF } from '/lib/vexflow/build/esm/entry/vexflow.js';
import { measureMidiActivation } from '/panels/midiActivationProfile.mjs';
import { createScoreLayout } from './MidiScoreLayout.mjs';
import { midiToVexKey, rectangleIntersects } from './MidiEditorHelpers.mjs';
import { installMidiScorePointerHandlers } from './MidiScorePointer.mjs';

// Bind score operations to one editor's state; collaborators are resolved when rendering occurs.
export function createMidiScoreController(state, { getSelection, updateInsertionCursor, renderVisibleSystems,
  scoreProfileStart, scoreProfileEnd, getPointerActions }) {
  function clearRenderEventHandlers() {
    if (!state.rendererDiv) return;
    state.rendererDiv.onpointerdown = null;
    state.rendererDiv.onpointermove = null;
    state.rendererDiv.onpointerup = null;
    state.rendererDiv.onpointerleave = null;
    state.rendererDiv.onpointercancel = null;
  }

  function scheduleDragRender() {
    if (state.dragRenderFrame !== null) return;
    state.dragRenderFrame = window.requestAnimationFrame(() => {
      state.dragRenderFrame = null;
      if (state.dragState) {
        for (const index of state.dragState.indices) {
          const note = state.currentNotesData[index], start = state.dragState.startMidis.get(index);
          const group = state.renderedNotes[index]?.getSVGElement?.();
          if (group && note && Number.isFinite(start)) group.style.transform = `translateY(${(start - note.midi) * 6}px)`;
        }
      }
      if (state.pendingDragMidi !== null && state.statusDiv) {
        state.statusDiv.innerHTML = `<p style=\"color:#333;\">Selected note moved to ${midiToVexKey(state.pendingDragMidi)}.</p>`;
        state.pendingDragMidi = null;
      }
    });
  }

  function isIndexSelected(index) {
    return getSelection().state.ids.has(state.currentNotesData[index]?.note.id);
  }

  function isIndexPlaying(index) {
    return state.playbackState.status === "playing" && state.playbackNoteIds.has(state.currentNotesData[index]?.note.id);
  }

  function applyNoteStyle(vexNote, style) {
    if (!style || !vexNote) return;
    vexNote.setStyle(style);
  }

  // VexFlow retains a group for each note. Highlight that group without formatting
  // and rebuilding every staff on each playback timer callback.
  function updatePlaybackHighlight(index) {
    const group = state.renderedNotes[index]?.getSVGElement?.();
    if (!group) return;
    const filter = isIndexPlaying(index)
      ? "brightness(0) saturate(100%) invert(34%) sepia(92%) saturate(1720%) hue-rotate(190deg) brightness(92%)"
      : (isIndexSelected(index) ? "brightness(0) saturate(100%) invert(55%) sepia(100%) saturate(2086%) hue-rotate(359deg) brightness(102%)" : "");
    if (group.style.filter !== filter) group.style.filter = filter;
  }
  function refreshNoteHighlights() {
    updateInsertionCursor();
    for (const index of mountedNoteIndices()) updatePlaybackHighlight(index);
  }


  function* mountedNoteIndices() {
    for (const mounted of state.mountedSystems.values()) yield* mounted.indices;
  }
  function indicesInsideRect(rect) {
    const selected = [];
    for (const i of mountedNoteIndices()) {
      const box = state.renderedNoteBoxes[i];
      if (box && rectangleIntersects(rect, box)) selected.push(i);
    }
    return selected;
  }



  function makeVexNote(entry, index) {
    if (entry?.rest) {
      const restNote = new VF.StaveNote({
        clef: state.currentClef || "treble",
        keys: ["b/4"],
        duration: String(entry.duration || "q") + "r",
      });
      return restNote;
    }

    const key = midiToVexKey(Number.isFinite(entry?.midi) ? entry.midi : 60);
    const style = null;
    const staveNote = new VF.StaveNote({
      clef: state.currentClef || "treble",
      keys: [key],
      duration: entry?.duration || "q",
    });

    if (key.includes("#")) {
      const accidental = new VF.Accidental("#");
      if (style && typeof accidental.setStyle === "function") accidental.setStyle(style);
      staveNote.addModifier(accidental, 0);
    }
    applyNoteStyle(staveNote, style);
    return staveNote;
  }




  function renderSheetMusicImpl() {
    if (!state.rendererDiv || !state.midiRoot) return;

    try {
      const hostWidth = state.rendererDiv.parentElement?.clientWidth || state.midiRoot.clientWidth || 800;
      if (state.systemScrollFrame !== null) { window.cancelAnimationFrame(state.systemScrollFrame); state.systemScrollFrame = null; }
      state.rendererDiv.innerHTML = "";
      state.cursorElement = null;
      state.rendererDiv.style.position = "relative";
      state.rendererDiv.style.width = "100%";
      state.renderedNotes = []; state.renderedNoteXs = []; state.renderedNoteBoxes = [];
      state.mountedSystems = new Map(); state.activeStave = null;
      state.scoreWidth = Math.max(360, hostWidth - 24);
      state.scoreStaveWidth = Math.max(320, state.scoreWidth - 30);
      const nextFormatWidth = Math.max(180, state.scoreStaveWidth - 78);
      if (!state.scoreLayout || nextFormatWidth !== state.scoreFormatWidth) {
        const layoutStart = scoreProfileStart();
        state.scoreLayout = createScoreLayout(state.currentNotesData, nextFormatWidth);
        scoreProfileEnd("layout", layoutStart);
      }
      state.scoreFormatWidth = nextFormatWidth;
      state.rendererDiv.style.height = `${state.scoreLayout.height}px`;
      renderVisibleSystems();

      clearRenderEventHandlers();

      installMidiScorePointerHandlers(state, getPointerActions());
    } catch (err) {
      console.warn("Failed to render MIDI sheet music:", err);
      if (state.statusDiv) {
        state.statusDiv.innerHTML = `<p style='color:#b00020;'>Render error: ${err?.message || err}</p>`;
      }
    }
  }

  function renderSheetMusic() { return measureMidiActivation("midi:renderSheetMusic", renderSheetMusicImpl); }


  return { clearRenderEventHandlers, scheduleDragRender, isIndexSelected, updatePlaybackHighlight,
    refreshNoteHighlights, mountedNoteIndices, indicesInsideRect, makeVexNote, renderSheetMusic };
}
