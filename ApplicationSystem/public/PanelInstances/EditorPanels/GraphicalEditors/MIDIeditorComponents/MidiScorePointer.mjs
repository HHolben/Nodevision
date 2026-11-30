// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiScorePointer.mjs
// This module binds pointer selection, marquee selection, and pitch dragging to one MIDI score renderer. It delegates document transactions and selection updates to the owning editor and preserves its per-instance pointer state.
import { midiFromStaffDrag } from './MidiClefs.mjs';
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
    state.keyboardSelection = null;
    state.midiRoot.focus({ preventScroll:true });
    const svgRect = state.rendererDiv.getBoundingClientRect();
    const localX = event.clientX - svgRect.left;
    const localY = event.clientY - svgRect.top;
    let idx = -1;

    let nearestHead = Infinity;
    for (const item of state.renderedNoteHitBoxes || []) {
      const bb = item.box;
      if (localX >= bb.x - 3 && localX <= bb.x + bb.w + 3 && localY >= bb.y - 3 && localY <= bb.y + bb.h + 3) {
        const distance = Math.hypot(localX - bb.x - bb.w / 2, localY - bb.y - bb.h / 2);
        if (distance < nearestHead) { nearestHead = distance; idx = item.index; }
      }
    }

    for (const i of idx < 0 && !state.renderedNoteHitBoxes?.length ? mountedNoteIndices() : []) {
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
    const crossTrack = [...selection.state.ids].some(id => state.midiDocument.noteOrder.byId(id)?.track !== state.scoreTrack);
    if (!event.shiftKey && !additiveSelection && selected && !selected.rest && Number.isFinite(selected.midi)) {
      const dragIndices = getSelectedIndices().filter((noteIndex) => {
        const note = state.currentNotesData[noteIndex];
        return note && !note.rest && Number.isFinite(note.midi);
      });
      const indices = dragIndices.length ? dragIndices : [idx];
      const crossNotes = crossTrack ? [...selection.state.ids].map(id => state.midiDocument.noteOrder.byId(id)).filter(Boolean) : null;
      if (crossNotes?.some(note => !state.trackVisibility.isVisible(note.track))) { reportMidiEditError(Error('Show selected tracks before moving their notes.')); return; }
      state.dragState = {
        indices, crossNotes, anchorMidi:selected.midi, deltaPitch:0,
        startY: event.clientY, startX: event.clientX, deltaTick: 0,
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
    if (state.multitrackLayout?.pixelsPerTick > 0 && Number.isFinite(event.clientX) && Number.isFinite(state.dragState.startX)) {
      const quantum = Math.max(1, Math.round(state.midiDocument.division / 4));
      const earliest = state.dragState.crossNotes ? Math.min(...state.dragState.crossNotes.map(note => note.on.tick)) : Math.min(...state.dragState.indices.map(i => state.currentNotesData[i].note.on.tick));
      const delta = Math.max(-earliest, Math.round((event.clientX - state.dragState.startX) / state.multitrackLayout.pixelsPerTick / quantum) * quantum);
      if (delta !== state.dragState.deltaTick) { state.dragState.deltaTick = delta; changed = true; }
    }
    let lastMidi = null;
    if (state.dragState.crossNotes) {
      const staff=state.mountedSystems.get(0), start=state.dragState.anchorMidi;
      const pitch=staff ? midiFromStaffDrag(state.currentClef,start,event.clientY-state.dragState.startY,(staff.staffBottom-staff.staffTop)/8) : midiFromY(start,event.clientY-state.dragState.startY);
      const delta=pitch-start; if (delta !== state.dragState.deltaPitch) { state.dragState.deltaPitch=delta; changed=true; }
    }
    for (const noteIndex of state.dragState.indices || []) {
      const note = state.currentNotesData[noteIndex];
      const startMidi = state.dragState.startMidis?.get(noteIndex);
      if (!note || note.rest || !Number.isFinite(startMidi)) continue;
      const deltaY = event.clientY - state.dragState.startY, staff = state.mountedSystems.get(0);
      const newMidi = state.dragState.crossNotes ? startMidi + state.dragState.deltaPitch : state.multitrackLayout && staff
        ? midiFromStaffDrag(state.currentClef, startMidi, deltaY, (staff.staffBottom - staff.staffTop) / 8)
        : midiFromY(startMidi, deltaY);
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
        const changes = state.dragState.crossNotes
          ? state.dragState.crossNotes.map(note => ({note,pitch:note.on.data[1]+state.dragState.deltaPitch,tick:note.on.tick+state.dragState.deltaTick}))
          : state.dragState.indices.filter(index => state.dragState.deltaTick || state.currentNotesData[index].midi !== state.dragState.startMidis.get(index)).map(index => ({ note: state.currentNotesData[index].note, pitch: state.currentNotesData[index].midi, tick: state.currentNotesData[index].note.on.tick + state.dragState.deltaTick }));
        if (changes.length) { state.midiHistory.edit(changes, selectionSnapshot(), undefined, { mode:state.combinedLyricMode, activeVerse:state.midiVerseActions?.activeVerse }); syncMidiDirty(); }
      }
      catch (err) { for (const [index, pitch] of state.dragState.startMidis) state.currentNotesData[index].midi = pitch; reportMidiEditError(err); }
    }
    const affected = state.dragState?.changed ? state.dragState.indices : null;
    state.dragState = null;
    if (affected && state.dragState === null && actions.rebuildAfterDrag) actions.rebuildAfterDrag();
    else if (affected) invalidateNoteSystems(affected);
  };

  state.rendererDiv.onpointerup = finishDragOrMarquee;
  state.rendererDiv.onpointerleave = finishDragOrMarquee;
  state.rendererDiv.onpointercancel = finishDragOrMarquee;
}
