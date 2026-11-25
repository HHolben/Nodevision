// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiScorePointer.mjs
// This module binds pointer selection, marquee selection, and pitch dragging to one MIDI score renderer. It delegates document transactions and selection updates to the owning editor and preserves its per-instance pointer state.
import { STAFF_GAP } from './MidiScoreLayout.mjs';
import { makeMarqueeElement, updateMarqueeElement, midiFromY, midiToVexKey } from './MidiEditorHelpers.mjs';

// Install handlers on the current score host after its visible systems are mounted.
export function installMidiScorePointerHandlers(state, actions) {
  const {
    midiCommandsActive, mountedNoteIndices, clearNoteSelection, refreshNoteHighlights,
    syncMIDIToolbarState, placeInsertionCursor, addIndexToSelection, selectRangeToIndex,
    isIndexSelected, selectSingleIndex, updateSelectionType, cursorSnapshotAt,
    previewNoteEntry, getSelectedIndices, setSelectionFromIndices, indicesInsideRect,
    updateInsertionCursor, scheduleDragRender, selectionSnapshot, syncMidiDirty,
    reportMidiEditError, invalidateNoteSystems, selection,
  } = actions;
  state.rendererDiv.onpointerdown = (event) => {
    if (!midiCommandsActive() || event.button > 0) return;
    state.midiRoot.focus({ preventScroll:true });
    const svgRect = state.rendererDiv.getBoundingClientRect();
    const localX = event.clientX - svgRect.left;
    const localY = event.clientY - svgRect.top;
    let idx = -1;

    for (const i of mountedNoteIndices()) {
      const bb = state.renderedNoteBoxes[i];
      if (!bb) continue;
      if (localX >= bb.x - 6 && localX <= bb.x + bb.w + 6 && localY >= bb.y - 6 && localY <= bb.y + bb.h + 6) {
        idx = i;
        break;
      }
    }

    // Geometry hit boxes select notes; empty staff space belongs to insertion boundaries.

    // Note hit-testing has priority so dragging notes near the clef still works.
    if (idx < 0 && localX <= 72) {
      const row = Math.floor(localY / STAFF_GAP), mounted = state.mountedSystems.get(row);
      if (!mounted || localY < row * STAFF_GAP + mounted.staffTop - 20 || localY > row * STAFF_GAP + mounted.staffBottom + 30) return;
      clearNoteSelection();
      selection.state.type = "cleff";
      state.dragState = null;
      state.marqueeState = null;
      refreshNoteHighlights();
      syncMIDIToolbarState();
      return;
    }

    if (idx < 0) {
      if (!placeInsertionCursor(localX, localY)) return;
      syncMIDIToolbarState();
      state.marqueeState = {
        startX: localX,
        startY: localY,
        el: makeMarqueeElement(),
      };
      state.rendererDiv.appendChild(state.marqueeState.el);
      if (state.rendererDiv.setPointerCapture && Number.isFinite(event.pointerId)) state.rendererDiv.setPointerCapture(event.pointerId);
      return;
    }

    const additiveSelection = event.ctrlKey || event.metaKey;
    if (additiveSelection) {
      addIndexToSelection(idx);
    } else if (event.shiftKey) {
      selectRangeToIndex(idx);
    } else if (!isIndexSelected(idx)) {
      selectSingleIndex(idx);
    } else {
      selection.state.primary = state.currentNotesData[idx].note.id;
      updateSelectionType();
    }

    const selected = state.currentNotesData[idx];
    state.insertionPitch = selected?.midi ?? state.insertionPitch;
    state.insertionCursor = cursorSnapshotAt(idx + 1);
    previewNoteEntry(selected);
    if (!event.shiftKey && !additiveSelection && selected && !selected.rest && Number.isFinite(selected.midi)) {
      const dragIndices = getSelectedIndices().filter((noteIndex) => {
        const note = state.currentNotesData[noteIndex];
        return note && !note.rest && Number.isFinite(note.midi);
      });
      const indices = dragIndices.length ? dragIndices : [idx];
      state.dragState = {
        indices,
        startY: event.clientY,
        startMidis: new Map(indices.map((noteIndex) => [noteIndex, state.currentNotesData[noteIndex].midi])),
      };
      if (state.rendererDiv.setPointerCapture && Number.isFinite(event.pointerId)) state.rendererDiv.setPointerCapture(event.pointerId);
    } else {
      state.dragState = null;
    }

    refreshNoteHighlights();
    syncMIDIToolbarState();
  };

  state.rendererDiv.onpointermove = (event) => {
    if (state.marqueeState) {
      const svgRect = state.rendererDiv.getBoundingClientRect();
      const localX = event.clientX - svgRect.left;
      const localY = event.clientY - svgRect.top;
      const rect = updateMarqueeElement(state.marqueeState, localX, localY);
      setSelectionFromIndices(indicesInsideRect(rect));
      updateInsertionCursor();
      return;
    }

    if (!state.dragState) return;
    let changed = false;
    let lastMidi = null;
    for (const noteIndex of state.dragState.indices || []) {
      const note = state.currentNotesData[noteIndex];
      const startMidi = state.dragState.startMidis?.get(noteIndex);
      if (!note || note.rest || !Number.isFinite(startMidi)) continue;
      const newMidi = midiFromY(startMidi, event.clientY - state.dragState.startY);
      if (newMidi !== note.midi) {
        note.midi = newMidi;
        lastMidi = newMidi;
        changed = true;
      }
    }
    if (changed) {
      state.dragState.changed = true;
      state.pendingDragMidi = lastMidi;
      scheduleDragRender();
    }
  };

  const finishDragOrMarquee = () => {
    if (state.marqueeState) {
      state.marqueeState.el?.remove?.();
      state.marqueeState = null;
      refreshNoteHighlights();
      syncMIDIToolbarState();
      return;
    }
    if (state.dragRenderFrame !== null) {
      window.cancelAnimationFrame(state.dragRenderFrame);
      state.dragRenderFrame = null;
      if (state.pendingDragMidi !== null && state.statusDiv) {
        const count = getSelectedIndices().length;
        state.statusDiv.innerHTML = `<p style=\"color:#333;\">Moved ${count > 1 ? `${count} notes` : `selected note to ${midiToVexKey(state.pendingDragMidi)}`}.</p>`;
      }
      state.pendingDragMidi = null;
    }
    if (state.dragState) {
      try {
        const changes = state.dragState.indices.filter(index => state.currentNotesData[index].midi !== state.dragState.startMidis.get(index)).map(index => ({ note: state.currentNotesData[index].note, pitch: state.currentNotesData[index].midi }));
        if (changes.length) { state.midiHistory.edit(changes, selectionSnapshot()); syncMidiDirty(); }
      }
      catch (err) { for (const [index, pitch] of state.dragState.startMidis) state.currentNotesData[index].midi = pitch; reportMidiEditError(err); }
    }
    const affected = state.dragState?.changed ? state.dragState.indices : null;
    state.dragState = null;
    if (affected) invalidateNoteSystems(affected);
  };

  state.rendererDiv.onpointerup = finishDragOrMarquee;
  state.rendererDiv.onpointerleave = finishDragOrMarquee;
  state.rendererDiv.onpointercancel = finishDragOrMarquee;
}
