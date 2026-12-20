// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiScoreController.mjs
// This module coordinates one MIDI editor's score formatting, note highlights, and pointer-rendering lifecycle. It retains the owning editor's virtualized systems and delegates selection and viewport updates to its collaborators.
import { VexFlow as VF } from '/lib/vexflow/build/esm/entry/vexflow.js';
import { measureMidiActivation } from '/panels/midiActivationProfile.mjs';
import { midiToStaffPosition, staffPositionToMidi } from './MidiClefs.mjs';
import { renderMultiScore } from './MidiMultiRenderer.mjs';
import { installMultiPointer } from './MidiMultiPointer.mjs';
import { createScoreLayout } from './MidiScoreLayout.mjs';
import { midiToVexKey, rectangleIntersects } from './MidiEditorHelpers.mjs';
import { installMidiScorePointerHandlers } from './MidiScorePointer.mjs';
import { createInteractiveSystems } from './MidiInteractiveSystems.mjs';
import { installInteractivePointer } from './MidiInteractivePointer.mjs';
import { installMidiRangePointer } from './MidiRangePointer.mjs';
import { installMidiLyricPointer } from './MidiLyricPointer.mjs';
import { applyMidiScoreColors } from './MidiScoreColors.mjs';

// Bind score operations to one editor's state; collaborators are resolved when rendering occurs.
export function createMidiScoreController(state, { getSelection, updateInsertionCursor, renderVisibleSystems,
  scoreProfileStart, scoreProfileEnd, getPointerActions, notationDuration, selectMidiTrack }) {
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
          const groups = (state.renderedNoteVisuals?.[index] || [state.renderedNotes[index]]).map(item => item?.getSVGElement?.()).filter(Boolean);
          if (groups.length && note && Number.isFinite(start)) {
            const staff = state.mountedSystems.get(state.activeWrappedRow ?? 0);
            const offset = state.multitrackLayout && staff
              ? (midiToStaffPosition(state.currentClef, start) - midiToStaffPosition(state.currentClef, note.midi)) * (staff.staffBottom - staff.staffTop) / 8
              : (start - note.midi) * 6;
            const system = state.wrappedLayout?.systems[state.activeWrappedRow], tick = note.note?.on.tick ?? 0;
            const axis=system || state.multitrackLayout,deltaX = axis?.xForTick ? axis.xForTick(tick + (state.dragState.deltaTick || 0)) - axis.xForTick(tick) : (state.dragState.deltaTick || 0) * (axis?.pixelsPerTick || 0);
            for (const group of groups) group.style.transform = `translate(${deltaX}px, ${offset}px)`;
          }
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
    const groups = (state.renderedNoteVisuals?.[index] || [state.renderedNotes[index]]).map(item => item?.getSVGElement?.()).filter(Boolean);
    if (!groups.length) return;
    const colored=state.midiAppearance?.scheme && state.midiAppearance.scheme!=='traditional';
    const filter = colored ? (isIndexPlaying(index) ? 'drop-shadow(0 0 2px #1672d4)' : isIndexSelected(index) ? 'drop-shadow(0 0 2px #ff8000)' : '') : isIndexPlaying(index)
      ? "brightness(0) saturate(100%) invert(34%) sepia(92%) saturate(1720%) hue-rotate(190deg) brightness(92%)"
      : (isIndexSelected(index) ? "brightness(0) saturate(100%) invert(55%) sepia(100%) saturate(2086%) hue-rotate(359deg) brightness(102%)" : "");
    for (const group of groups) if (group.style.filter !== filter) group.style.filter = filter;
  }
  function refreshNoteHighlights() {
    updateInsertionCursor();
    for (const index of mountedNoteIndices()) updatePlaybackHighlight(index);
    for (const {id, visual} of state.renderedOtherVisuals || []) {
      const group = visual?.getSVGElement?.();
      if (group) group.style.filter = getSelection().state.ids.has(id) ? (state.midiAppearance?.scheme && state.midiAppearance.scheme!=='traditional' ? 'drop-shadow(0 0 2px #ff8000)' : 'brightness(0) saturate(100%) invert(55%) sepia(100%) saturate(2086%) hue-rotate(359deg) brightness(102%)') : '';
    }
    for (const {rest, visual} of state.renderedRestHitBoxes || []) {
      const group = visual?.getSVGElement?.();
      if (group) group.style.filter = getSelection().state.ids.has(rest.id) ? 'brightness(0) saturate(100%) invert(55%) sepia(100%) saturate(2086%) hue-rotate(359deg) brightness(102%)' : '';
    }
  }


  function* mountedNoteIndices() {
    for (const mounted of state.mountedSystems.values()) yield* mounted.indices;
  }
  function indicesInsideRect(rect) {
    if (state.renderedNoteHitBoxes?.length) return [...new Set(state.renderedNoteHitBoxes.filter(item => rectangleIntersects(rect, item.box)).map(item => item.index))];
    const selected = [];
    for (const i of mountedNoteIndices()) {
      const box = state.renderedNoteBoxes[i];
      if (box && rectangleIntersects(rect, box)) selected.push(i);
    }
    return selected;
  }



  function makeVexNote(entry, index, clef = state.currentClef || "treble") {
    if (entry?.rest) {
      const restNote = new VF.StaveNote({
        clef,
        keys: [midiToVexKey(staffPositionToMidi(clef, 4))],
        duration: String(entry.duration || "q").replace("d", "") + "r",
      });
      if (String(entry.duration).endsWith("d")) VF.Dot.buildAndAttach([restNote], { all: true });
      return restNote;
    }

    const key = entry?.spelling || midiToVexKey(Number.isFinite(entry?.midi) ? entry.midi : 60);
    const style = null;
    const staveNote = new VF.StaveNote({
      clef,
      keys: [key],
      autoStem: true,
      duration: (entry?.duration || "q").replace("d", ""),
    });

    if (String(entry?.duration).endsWith("d")) VF.Dot.buildAndAttach([staveNote], { all: true });
    if (entry?.accidental || !entry?.spelling && key.includes("#")) {
      const accidental = new VF.Accidental(entry?.accidental || "#");
      if (style && typeof accidental.setStyle === "function") accidental.setStyle(style);
      staveNote.addModifier(accidental, 0);
    }
    applyNoteStyle(staveNote, style);
    return staveNote;
  }




  function renderSheetMusicImpl() {
    if (!state.rendererDiv || !state.midiRoot) return;
    if (state.midiLyricEditor && !state.midiLyricEditor.finish(false)) return;

    try {
      const hostWidth = state.rendererDiv.parentElement?.clientWidth || state.midiRoot.clientWidth || 800;
      const oldLayout = state.wrappedLayout, oldTop = Math.max(0, (state.editorAreaDiv?.scrollTop || 0) - (state.rendererDiv.offsetTop || 0));
      const oldRow = oldLayout?.systemForY(oldTop), anchor = oldRow >= 0 ? { tick: oldLayout.systems[oldRow].start, offset: oldTop - oldLayout.systems[oldRow].top } : null;
      if (state.systemScrollFrame !== null) { window.cancelAnimationFrame(state.systemScrollFrame); state.systemScrollFrame = null; }
      state.rendererDiv.innerHTML = "";
      state.cursorElement = null;
      state.rendererDiv.style.position = "relative";
      state.renderedNotes = []; state.renderedNoteXs = []; state.renderedNoteBoxes = []; state.renderedNoteHitBoxes = []; state.renderedRestHitBoxes = []; state.renderedNoteVisuals = []; state.renderedOtherVisuals = []; state.renderedAllHitBoxes = [];
      state.mountedSystems = new Map(); state.activeStave = null;
      state.scoreWidth = Math.max(360, hostWidth - 24);
      state.scoreStaveWidth = Math.max(320, state.scoreWidth - 30);
      state.multitrackLayout = null; state.wrappedLayout = null; state.wrappedRange = null; state.activeWrappedRow = null;
      if (state.midiDocument && state.scorePresentation === 'systems') {
        const layout = createInteractiveSystems(state.midiDocument, state.trackVisibility, state.scoreTrack, state.scoreWidth, state.hiddenLyricTracks, state.scoreZoom, state.midiMouseTool==='midi-range');
        state.wrappedLayout = layout; state.multitrackLayout = layout;
        const rank = tick => state.midiDocument.noteOrder.insertionRank({ track: state.scoreTrack, id: -1, on: { tick, order: -Infinity } });
        state.scoreLayout = { systems: layout.systems.map(system => ({ start: rank(system.start), end: rank(system.end) })), height: layout.height };
        state.rendererDiv.style.width = `${layout.width}px`; state.rendererDiv.style.height = `${layout.height}px`;
        if (anchor && layout.systems.length) {
          const row = layout.systemForTick(Math.min(anchor.tick, Math.max(0, layout.timelineEnd - 0.001)));
          if (row >= 0) state.editorAreaDiv.scrollTop = state.rendererDiv.offsetTop + layout.systems[row].top + Math.min(anchor.offset, layout.systemHeight - 1);
        }
        const pointerActions = getPointerActions();
        clearRenderEventHandlers(); installMidiScorePointerHandlers(state, pointerActions);
        installInteractivePointer(state, selectMidiTrack, pointerActions.midiCommandsActive, pointerActions);
        renderVisibleSystems(); installMidiRangePointer(state,pointerActions); installMidiLyricPointer(state,pointerActions); return;
      }
      if (state.midiDocument && (state.midiDocument.tracks.length > 1 || state.scorePresentation !== 'wrapped')) {
        renderMultiScore(state, makeVexNote, notationDuration, VF, makeVexNote, true);
        const pointerActions = getPointerActions();
        clearRenderEventHandlers(); installMidiScorePointerHandlers(state, pointerActions);
        installMultiPointer(state, selectMidiTrack, pointerActions.midiCommandsActive, pointerActions); installMidiRangePointer(state,pointerActions); installMidiLyricPointer(state,pointerActions); applyMidiScoreColors(state.rendererDiv,state.midiAppearance); refreshNoteHighlights(); return;
      }
      state.rendererDiv.style.width = "100%";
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
