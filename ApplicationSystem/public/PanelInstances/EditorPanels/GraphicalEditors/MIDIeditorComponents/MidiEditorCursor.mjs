// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiEditorCursor.mjs
// This module positions and navigates one editor's musical insertion cursor against its visible score. It resolves canonical timing boundaries without changing MIDI events and removes cursor overlays when the editor is inactive.
import { insertionBoundary, resolveInsertionBoundary } from './MidiInsertionCursor.mjs';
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
    const x = next ? (sameRow ? (previous.x + previous.w + next.x) / 2 : Math.max(78, next.x - 10)) : previous ? previous.x + previous.w + 10 : 85;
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
    context.cursorElement.style.top = `${row * STAFF_GAP + mounted.staffTop - 6}px`;
    context.cursorElement.style.height = `${height}px`;
    context.cursorElement.firstChild.setAttribute('y2',height);
    context.cursorElement.dataset.tick = String(context.insertionCursor.tick);
    context.cursorElement.dataset.rank = String(position.rank);
    setActiveCursor(context.cursorElement);
    if (context.cursorElement.parentElement !== context.rendererDiv) context.rendererDiv.append(context.cursorElement);
  }
  function moveInsertionCursor(delta) {
    if (!context.midiDocument || selection.state.ids.size) return false;
    const resolved = resolveInsertionBoundary(context.midiDocument, context.insertionCursor);
    if (!resolved) return false;
    context.insertionCursor = cursorSnapshotAt(resolved.rank + delta);
    updateInsertionCursor();
    if (context.currentNotesData.length) scrollNoteIntoView(Math.min(resolveInsertionBoundary(context.midiDocument, context.insertionCursor).rank, context.currentNotesData.length - 1), { behavior:'auto' });
    return true;
  }
  function placeInsertionCursor(x, y) {
    const row = Math.floor(y / STAFF_GAP), mounted = context.mountedSystems.get(row);
    if (!mounted || x < 73 || x > context.scoreWidth || y < row * STAFF_GAP + mounted.staffTop - 15 || y > row * STAFF_GAP + mounted.staffBottom + 15) return false;
    const system = context.scoreLayout.systems[row];
    let rank = system.start, distance = Infinity;
    for (let i = system.start; i <= system.end; i++) {
      const next = i < system.end ? context.renderedNoteBoxes[i] : null, previous = i > system.start ? context.renderedNoteBoxes[i - 1] : null;
      const boundaryX = next ? (previous ? (previous.x + previous.w + next.x) / 2 : next.x - 10) : previous ? previous.x + previous.w + 10 : 85;
      if (Math.abs(boundaryX-x) < distance) { distance = Math.abs(boundaryX-x); rank=i; }
    }
    clearNoteSelection(); context.insertionCursor = cursorSnapshotAt(rank); refreshNoteHighlights(); return true;
  }
  return { cursorSnapshotAt, updateInsertionCursor, moveInsertionCursor, placeInsertionCursor };
}
