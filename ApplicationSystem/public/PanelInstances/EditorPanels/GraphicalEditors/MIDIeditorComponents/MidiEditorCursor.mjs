// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiEditorCursor.mjs
// This module positions and navigates one editor's musical insertion cursor against its visible score. It resolves canonical timing boundaries without changing MIDI events and removes cursor overlays when the editor is inactive.
import { measureBoundary } from './MidiMultiLayout.mjs';
import { staffPositionToMidi } from './MidiClefs.mjs';
import { insertionBoundary, resolveInsertionBoundary, moveOnsetBoundary, onsetGroup } from './MidiInsertionCursor.mjs';
import { systemForNote, STAFF_GAP } from './MidiScoreLayout.mjs';

// Delegate document and renderer state to the owning editor instance.
export function createMidiEditorCursor(context, actions) {
  const { isActive, setActiveCursor, selection, scrollNoteIntoView, clearNoteSelection, refreshNoteHighlights } = actions;
  function cursorSnapshotAt(rank, channel = context.insertionCursor?.channel ?? 0) {
    return insertionBoundary(context.midiDocument, context.scoreTrack, rank, channel);
  }
  function updateInsertionCursor() {
    if (!context.midiDocument || !context.scoreLayout || !context.rendererDiv || selection.state.ids.size || !isActive() || !context.insertionCursor) { context.cursorElement?.remove(); return; }
    const position = resolveInsertionBoundary(context.midiDocument, context.insertionCursor);
    if (!position || position.track !== context.scoreTrack) { context.cursorElement?.remove(); return; }
    const count = context.currentNotesData.length;
    const row = count ? systemForNote(context.scoreLayout, Math.min(position.rank, count - 1)) : 0;
    const mounted = context.mountedSystems.get(row);
    if (!mounted) { context.cursorElement?.remove(); return; }
    const next = context.renderedNoteBoxes[position.rank], previous = context.renderedNoteBoxes[position.rank - 1];
    const sameRow = previous && position.rank > context.scoreLayout.systems[row].start;
    let x = next ? (sameRow ? (previous.x + previous.w + next.x) / 2 : Math.max(78, next.x - 10)) : previous ? previous.x + previous.w + 10 : 85;
    const staff = context.multitrackLayout?.staves.find(item => item.track === context.scoreTrack);
    if (staff) {
      x = context.multitrackLayout.xForTick(context.insertionCursor.tick);
      if (position.right?.on.tick === context.insertionCursor.tick) x -= 14;
    }
    if (!context.cursorElement) {
      context.cursorElement = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      context.cursorElement.dataset.midiCursor = '';
      context.cursorElement.setAttribute('aria-hidden', 'true');
      context.cursorElement.style.cssText = 'position:absolute;width:4px;pointer-events:none;overflow:visible;';
      const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
      for (const [key, value] of Object.entries({x1:2,x2:2,y1:0,stroke:'#00a83b','stroke-width':3})) line.setAttribute(key,value);
      context.cursorElement.append(line);
    }
    const height = mounted.staffBottom - mounted.staffTop + 12;
    context.cursorElement.style.left = `${Math.min(context.scoreWidth - 12, x) - 2}px`;
    context.cursorElement.style.top = `${(staff?.top ?? row * STAFF_GAP) + mounted.staffTop - 6}px`;
    context.cursorElement.style.height = `${height}px`;
    context.cursorElement.firstChild.setAttribute('y2',height);
    context.cursorElement.dataset.tick = String(context.insertionCursor.tick);
    context.cursorElement.dataset.rank = String(position.rank);
    setActiveCursor(context.cursorElement);
    if (context.cursorElement.parentElement !== context.rendererDiv) context.rendererDiv.append(context.cursorElement);
  }
  function scrollCaretIntoView() {
    const area = context.editorAreaDiv, layout = context.multitrackLayout;
    const staff = layout?.staves.find(item => item.track === context.scoreTrack);
    if (!area || !staff) return;
    const x = layout.xForTick(context.insertionCursor.tick), y = context.rendererDiv.offsetTop + staff.top;
    let left = area.scrollLeft, top = area.scrollTop;
    if (x < left + 20) left = Math.max(0, x - 20);
    else if (x > left + area.clientWidth - 20) left = x - area.clientWidth + 20;
    if (y < top) top = Math.max(0, y - 20);
    else if (y + 120 > top + area.clientHeight) top = Math.max(0, y + 120 - area.clientHeight);
    if (left !== area.scrollLeft || top !== area.scrollTop) area.scrollTo({ left, top, behavior: 'auto' });
  }
  function extendSelection(delta, resolved) {
    const indices = selection.getSelectedIndices();
    let range = context.keyboardSelection;
    if (!range || range.track !== context.scoreTrack || range.ids !== [...selection.state.ids].join(',')) {
      const first = indices[0], last = indices.at(-1);
      range = { track: context.scoreTrack, anchor: indices.length ? (delta < 0 ? last + 1 : first) : resolved.rank,
        focus: indices.length ? (delta < 0 ? first : last + 1) : resolved.rank };
    }
    range.focus = moveOnsetBoundary(context.midiDocument, context.scoreTrack, range.focus, delta);
    const first = Math.min(range.anchor, range.focus), last = Math.max(range.anchor, range.focus);
    selection.setSelectionFromIndices(Array.from({ length: last - first }, (_, i) => first + i));
    range.ids = [...selection.state.ids].join(','); context.keyboardSelection = range;
    context.insertionCursor = cursorSnapshotAt(range.focus); refreshNoteHighlights();
    if (context.multitrackLayout) scrollCaretIntoView();
    else if (context.currentNotesData.length) scrollNoteIntoView(Math.min(range.focus, context.currentNotesData.length - 1), { behavior:'auto' });
    return true;
  }
  function moveInsertionCursor(delta, extend = false) {
    if (!context.midiDocument) return false;
    const resolved = resolveInsertionBoundary(context.midiDocument, context.insertionCursor);
    if (!resolved || resolved.track !== context.scoreTrack) return false;
    if (extend) return extendSelection(delta, resolved);
    context.keyboardSelection = null;
    let rank;
    if (selection.state.ids.size) {
      const selected = selection.getSelectedIndices();
      if (!selected.length) return false;
      const group = onsetGroup(context.midiDocument, context.scoreTrack, delta < 0 ? selected[0] : selected.at(-1));
      rank = delta < 0 ? group.start : group.end;
      clearNoteSelection(); refreshNoteHighlights();
    } else {
      const tick = context.insertionCursor.tick, division = context.midiDocument.division;
      const lower = resolved.left ? cursorSnapshotAt(resolved.rank).tick : 0;
      const upper = resolved.right?.on.tick ?? Math.max(context.scoreTrack.endEvent?.tick ?? 0, resolved.left ? 0 : division * 4);
      const gapTarget = context.multitrackLayout && (delta < 0 ? tick > lower : tick < upper)
        ? (delta < 0 ? Math.max(lower, tick - division) : Math.min(upper, tick + division)) : null;
      if (gapTarget !== null) {
        context.insertionCursor = { ...context.insertionCursor, tick: gapTarget };
        updateInsertionCursor(); scrollCaretIntoView(); return true;
      }
      rank = moveOnsetBoundary(context.midiDocument, context.scoreTrack, resolved.rank, delta);
    }
    context.insertionCursor = cursorSnapshotAt(rank);
    updateInsertionCursor();
    if (context.multitrackLayout) scrollCaretIntoView();
    else if (context.currentNotesData.length) scrollNoteIntoView(Math.min(resolveInsertionBoundary(context.midiDocument, context.insertionCursor).rank, context.currentNotesData.length - 1), { behavior:'auto' });
    return true;
  }
  function jumpInsertionCursor(end, trackEdge = false) {
    if (!context.midiDocument || !context.scoreTrack || !context.insertionCursor) return false;
    const doc = context.midiDocument, track = context.scoreTrack;
    const tick = trackEdge ? (end ? track.endEvent?.tick ?? 0 : 0) : measureBoundary(doc, context.insertionCursor.tick, end);
    if (!Number.isSafeInteger(tick)) { if (context.statusDiv) context.statusDiv.textContent = 'This measure boundary cannot be represented exactly in this MIDI file.'; return false; }
    const rank = doc.noteOrder.insertionRank({ track, id: -1, on: { tick, order: -Infinity } });
    context.keyboardSelection = null; clearNoteSelection(); context.insertionCursor = { ...cursorSnapshotAt(rank), tick };
    refreshNoteHighlights(); updateInsertionCursor();
    if (context.multitrackLayout) scrollCaretIntoView();
    else if (context.currentNotesData.length) scrollNoteIntoView(Math.min(rank, context.currentNotesData.length - 1), { behavior:'auto' });
    return true;
  }
  function placeInsertionCursor(x, y) {
    const row = Math.floor(y / STAFF_GAP), mounted = context.mountedSystems.get(row);
    if (!mounted || x < 73 || x > context.scoreWidth || y < row * STAFF_GAP + mounted.staffTop - 15 || y > row * STAFF_GAP + mounted.staffBottom + 15) return false;
    const system = context.scoreLayout.systems[row];
    if (context.multitrackLayout) {
      const ticks = context.midiDocument.division, quantum = Math.max(1, Math.round(ticks / 4));
      const tick = Math.max(0, Math.round(context.multitrackLayout.tickForX(x) / quantum) * quantum);
      const rank = context.midiDocument.noteOrder.insertionRank({ track: context.scoreTrack, id: -1, on: { tick, order: -Infinity } });
      const position = Math.round((mounted.staffBottom - y) / ((mounted.staffBottom - mounted.staffTop) / 8));
      context.insertionPitch = Math.max(0, Math.min(127, staffPositionToMidi(context.currentClef, position)));
      clearNoteSelection(); context.insertionCursor = { ...cursorSnapshotAt(rank), tick }; refreshNoteHighlights(); return true;
    }
    let rank = system.start, distance = Infinity;
    for (let i = system.start; i <= system.end; i++) {
      const next = i < system.end ? context.renderedNoteBoxes[i] : null, previous = i > system.start ? context.renderedNoteBoxes[i - 1] : null;
      const boundaryX = next ? (previous ? (previous.x + previous.w + next.x) / 2 : next.x - 10) : previous ? previous.x + previous.w + 10 : 85;
      if (Math.abs(boundaryX-x) < distance) { distance = Math.abs(boundaryX-x); rank=i; }
    }
    const group = onsetGroup(context.midiDocument, context.scoreTrack, rank);
    if (group && rank > group.start) rank = group.start;
    const position = Math.round((row * STAFF_GAP + mounted.staffBottom - y) / ((mounted.staffBottom - mounted.staffTop) / 8));
    context.insertionPitch = Math.max(0, Math.min(127, staffPositionToMidi(context.currentClef, position)));
    clearNoteSelection(); context.insertionCursor = cursorSnapshotAt(rank); refreshNoteHighlights(); return true;
  }
  return { cursorSnapshotAt, updateInsertionCursor, moveInsertionCursor, jumpInsertionCursor, placeInsertionCursor, scrollCaretIntoView };
}
