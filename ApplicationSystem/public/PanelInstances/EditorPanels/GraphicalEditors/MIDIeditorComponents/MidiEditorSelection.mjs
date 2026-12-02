// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiEditorSelection.mjs
// This module maintains one MIDI editor's selected note identities, range anchor, and selection snapshots. It resolves ranks against the owning document and keeps the musical cursor supplied by that editor separate from note selection.
import { resolveRest, orderedMusicalEvents } from './MidiInferredRests.mjs';

// Access the current document and track through the instance that owns this selection.
export function createMidiEditorSelection({ getDocument, getTrack, getNotes, getCursor, setCursor }) {
  const state = { index: -1, ids: new Set(), primary: null, anchor: null, type: null };
  function getSelectedIndices() {
    if (!getDocument() || !getTrack()) return [];
    const indices = [];
    for (const id of state.ids) {
      const note = getDocument().noteOrder.byId(id);
      if (note?.track !== getTrack()) continue;
      const rank = getDocument().noteOrder.rank(note);
      if (rank >= 0) indices.push(rank);
    }
    return indices.sort((a, b) => a - b);
  }
  function selectionSnapshot() {
    return { ids: [...state.ids], primary: state.primary, anchor: state.anchor, cursor: getCursor() && { ...getCursor() } };
  }
  function restoreSelection(snapshot) {
    if (snapshot?.cursor) setCursor({ ...snapshot.cursor });
    state.ids = new Set(snapshot?.ids || []);
    state.primary = snapshot?.primary ?? null;
    state.anchor = snapshot?.anchor ?? null;
    updateSelectionType();
  }
  function updateSelectionType() {
    const rest = resolveRest(getDocument(),state.primary);
    if (rest && state.ids.has(rest.id)) { state.index = -1; state.type = 'rest'; return; }
    const note = getDocument()?.noteOrder.byId(state.primary);
    state.index = note?.track === getTrack() && state.ids.has(state.primary) ? getDocument().noteOrder.rank(note) : -1;
    if (state.index < 0) {
      state.index = getSelectedIndices().at(-1) ?? -1;
      if (state.index >= 0) state.primary = getNotes()[state.index]?.note.id ?? null;
    }
    const selected = getNotes()[state.index];
    state.type = selected ? (selected.rest ? "rest" : "note") : null;
  }

  function selectRest(rest, additive = false, range = false) {
    const doc = getDocument();
    if (!doc || !resolveRest(doc,rest.id) || rest.deleted) return;
    if (range && state.anchor !== null) {
      const events = orderedMusicalEvents(doc,rest.track);
      const a = events.findIndex(item => item.id === state.anchor), b = events.findIndex(item => item.id === rest.id);
      if (a >= 0 && b >= 0) state.ids = new Set(events.filter(item => item.tick >= Math.min(events[a].tick,events[b].tick) && item.tick <= Math.max(events[a].tick,events[b].tick)).map(item => item.id));
      else state.ids = new Set([rest.id]);
    } else if (additive) {
      if (state.ids.has(rest.id)) { state.ids.delete(rest.id); state.primary = [...state.ids].at(-1) ?? null; updateSelectionType(); return; }
      state.ids.add(rest.id);
    } else state.ids = new Set([rest.id]);
    state.primary = rest.id; if (!range || state.anchor === null) state.anchor = rest.id;
    updateSelectionType();
  }

  function clearNoteSelection() {
    state.ids.clear(); state.primary = null; state.anchor = null;
    state.index = -1; state.type = null;
  }
  function selectSingleIndex(index) {
    const id = getNotes()[index]?.note.id;
    if (id === undefined) { clearNoteSelection(); return; }
    state.ids = new Set([id]); state.primary = id; state.anchor = id;
    updateSelectionType();
  }
  function addIndexToSelection(index) {
    const id = getNotes()[index]?.note.id;
    if (id === undefined) return;
    if (state.ids.has(id)) {
      state.ids.delete(id); state.primary = [...state.ids].at(-1) ?? null;
      if (state.anchor === id) state.anchor = state.primary;
    } else { state.ids.add(id); state.primary = id; if (state.anchor === null) state.anchor = id; }
    updateSelectionType();
  }
  function selectRangeToIndex(index) {
    const target=getNotes()[index]?.note, doc=getDocument();
    if (target && state.anchor !== null && Array.isArray(doc?.notes)) {
      const events=orderedMusicalEvents(doc,target.track), a=events.findIndex(item=>item.id===state.anchor), b=events.findIndex(item=>item.id===target.id);
      if (a>=0 && b>=0) { state.ids=new Set(events.filter(item=>item.tick>=Math.min(events[a].tick,events[b].tick) && item.tick<=Math.max(events[a].tick,events[b].tick)).map(item=>item.id)); state.primary=target.id; updateSelectionType(); return; }
    }
    const anchorNote = getDocument()?.noteOrder.byId(state.anchor);
    const anchor = anchorNote?.track === getTrack() ? getDocument().noteOrder.rank(anchorNote) : -1;
    if (anchor < 0) { selectSingleIndex(index); return; }
    const start = Math.min(anchor, index), end = Math.max(anchor, index);
    state.ids = new Set(getNotes().slice(start, end + 1).map(entry => entry.note.id));
    state.primary = getNotes()[index]?.note.id ?? null;
    updateSelectionType();
  }
  function setSelectionFromIndices(indices) {
    const ids = indices.map(index => getNotes()[index]?.note.id).filter(id => id !== undefined);
    state.ids = new Set(ids); state.primary = ids.at(-1) ?? null;
    if (state.primary !== null) state.anchor = state.primary;
    updateSelectionType();
  }

  return { state, getSelectedIndices, selectionSnapshot, restoreSelection, updateSelectionType,
    clearNoteSelection, selectSingleIndex, addIndexToSelection, selectRangeToIndex, setSelectionFromIndices, selectRest };
}
