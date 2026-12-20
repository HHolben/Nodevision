// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiEditorCursor.mjs
// This module positions and navigates one editor's musical insertion cursor against its visible score. It resolves canonical timing boundaries without changing MIDI events and removes cursor overlays when the editor is inactive.
import { measureBoundary } from './MidiMultiLayout.mjs';
import { staffPositionToMidi } from './MidiClefs.mjs';
import { insertionBoundary, resolveInsertionBoundary, moveOnsetBoundary, onsetGroup } from './MidiInsertionCursor.mjs';
import { systemForNote, STAFF_GAP } from './MidiScoreLayout.mjs';
import { caretTickForX } from './MidiCaretHitTest.mjs';
import { orderedMusicalEvents } from './MidiInferredRests.mjs';
import { wrappedCaretBoundaries } from './MidiWrappedRests.mjs';
import { scrollMidiCaretIntoView } from './MidiCursorScroll.mjs';

// Delegate document and renderer state to the owning editor instance.
export function createMidiEditorCursor(context, actions) {
  const { isActive, setActiveCursor, selection, scrollNoteIntoView, clearNoteSelection, refreshNoteHighlights } = actions;
  function cursorSnapshotAt(rank, channel = context.insertionCursor?.channel ?? 0) {
    return insertionBoundary(context.midiDocument, context.scoreTrack, rank, channel);
  }
  function updateInsertionCursor() {
    if (isActive?.() && typeof window !== 'undefined' && typeof window.dispatchEvent==='function') window.dispatchEvent(new Event('nodevision-midi-timing-context'));
    if (!context.midiDocument || !context.scoreLayout || !context.rendererDiv || selection.state.ids.size || !isActive() || !context.insertionCursor) { context.cursorElement?.remove(); return; }
    const position = resolveInsertionBoundary(context.midiDocument, context.insertionCursor);
    if (!position || position.track !== context.scoreTrack) { context.cursorElement?.remove(); return; }
    const count = context.currentNotesData.length;
    const wrapped = context.wrappedLayout;
    const tick = wrapped && context.insertionCursor.tick >= wrapped.timelineEnd ? Math.max(0, wrapped.timelineEnd - 0.001) : context.insertionCursor.tick;
    const row = wrapped ? wrapped.systemForTick(tick) : count ? systemForNote(context.scoreLayout, Math.min(position.rank, count - 1)) : 0;
    const mounted = context.mountedSystems.get(row);
    if (!mounted) { context.cursorElement?.remove(); return; }
    const next = context.renderedNoteBoxes[position.rank], previous = context.renderedNoteBoxes[position.rank - 1];
    const sameRow = previous && position.rank > context.scoreLayout.systems[row].start;
    let x = next ? (sameRow ? (previous.x + previous.w + next.x) / 2 : Math.max(78, next.x - 10)) : previous ? previous.x + previous.w + 10 : 85;
    const staff = context.multitrackLayout?.staves.find(item => item.track === context.scoreTrack);
    if (staff) {
      x = wrapped ? wrapped.systems[row].xForTick(context.insertionCursor.tick) * wrapped.zoom : context.multitrackLayout.xForTick(context.insertionCursor.tick);
      if (position.right?.on.tick === context.insertionCursor.tick) x -= 14 * (wrapped?.zoom || 1);
    }
    else {
      const boundaries=wrappedCaretBoundaries(context,row), exact=boundaries.find(item=>item.tick===context.insertionCursor.tick);
      if (exact) x=exact.x;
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
    const height = (mounted.staffBottom - mounted.staffTop + 12) * (wrapped?.zoom || 1);
    const right = wrapped ? wrapped.systems[row].width * wrapped.zoom : context.scoreWidth;
    context.cursorElement.style.left = `${Math.min(right - 12, x) - 2}px`;
    context.cursorElement.style.top = `${wrapped ? wrapped.systems[row].top + (staff.top + mounted.staffTop - 6) * wrapped.zoom : (staff?.top ?? row * STAFF_GAP) + mounted.staffTop - 6}px`;
    context.cursorElement.style.height = `${height}px`;
    context.cursorElement.firstChild.setAttribute('y2',height);
    context.cursorElement.dataset.tick = String(context.insertionCursor.tick);
    context.cursorElement.dataset.rank = String(position.rank);
    setActiveCursor(context.cursorElement);
    if (context.cursorElement.parentElement !== context.rendererDiv) context.rendererDiv.append(context.cursorElement);
  }
  const scrollCaretIntoView = () => scrollMidiCaretIntoView(context);
  function extendSelection(delta, resolved) {
    if (context.midiDocument && context.scoreTrack) {
      const events=orderedMusicalEvents(context.midiDocument,context.scoreTrack);
      let range=context.keyboardSelection;
      const signature=[...selection.state.ids].join(',');
      if (!range || range.track!==context.scoreTrack || range.ids!==signature || range.anchorTick===undefined) {
        const selected=events.filter(item=>selection.state.ids.has(item.id));
        const start=selected.length ? selected.reduce((value,item)=>Math.min(value,item.tick),Infinity) : context.insertionCursor.tick;
        const end=selected.length ? selected.reduce((value,item)=>Math.max(value,item.end),-Infinity) : start;
        range={track:context.scoreTrack,anchorTick:delta<0?end:start,focusTick:delta<0?start:end};
      }
      const boundaries=[...new Set(events.flatMap(item=>[item.tick,item.end]))].sort((a,b)=>a-b);
      const next=delta<0 ? boundaries.filter(tick=>tick<range.focusTick).at(-1) : boundaries.find(tick=>tick>range.focusTick);
      if (next===undefined) return false;
      range.focusTick=next;
      const first=Math.min(range.anchorTick,next), last=Math.max(range.anchorTick,next);
      const ids=events.filter(item=>item.tick>=first && item.tick<last).map(item=>item.id);
      selection.restoreSelection({ids,primary:ids.at(-1) ?? null,anchor:ids[0] ?? null});
      range.ids=[...selection.state.ids].join(','); context.keyboardSelection=range;
      const rank=context.midiDocument.noteOrder.insertionRank({track:context.scoreTrack,id:-1,on:{tick:next,order:-Infinity}});
      context.insertionCursor={...cursorSnapshotAt(rank),tick:next}; refreshNoteHighlights(); scrollCaretIntoView(); return true;
    }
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
    const events = context.multitrackLayout ? orderedMusicalEvents(context.midiDocument,context.scoreTrack) : [];
    const rests = events.filter(item=>item.rest).map(item=>item.rest);
    if (rests.length && !extend && (!selection.state.ids.size || rests.some(rest=>selection.state.ids.has(rest.id)))) {
      const selectedRest = rests.find(rest => selection.state.ids.has(rest.id));
      const current = context.insertionCursor.tick;
      const boundaries = events.flatMap(item=>[item.tick,item.end]);
      const candidates = boundaries.filter(tick => delta < 0 ? tick < current : tick > current).sort((a,b) => delta < 0 ? b-a : a-b);
      const step=current+delta*context.midiDocument.division;
      const tick = selectedRest ? (delta < 0 ? selectedRest.tick : selectedRest.tick+selectedRest.ticks) : Number.isFinite(candidates[0]) ? (delta<0 ? Math.max(step,candidates[0]) : Math.min(step,candidates[0])) : undefined;
      if (Number.isFinite(tick)) {
        const rank = context.midiDocument.noteOrder.insertionRank({track:context.scoreTrack,id:-1,on:{tick,order:-Infinity}});
        clearNoteSelection(); context.insertionCursor = {...cursorSnapshotAt(rank),tick};
        refreshNoteHighlights(); updateInsertionCursor(); scrollCaretIntoView(); return true;
      }
    }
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
    if (context.wrappedLayout) {
      const layout = context.wrappedLayout, row = layout.systemForY(y), system = layout.systems[row], mounted = context.mountedSystems.get(row), staff = layout.staffAtY(y);
      if (!system || !mounted || !staff || staff.track !== context.scoreTrack || x < 73 * layout.zoom || x > system.width * layout.zoom) return false;
      const localY = (y - system.top) / layout.zoom - staff.top;
      if (localY < mounted.staffTop - 15 || localY > mounted.staffBottom + 15) return false;
      const quantum = Math.max(1, Math.round(context.midiDocument.division / 4));
      const tick = Math.max(system.start, Math.min(system.end, caretTickForX(context.midiDocument, context.scoreTrack, system, x / layout.zoom, quantum)));
      const rank = context.midiDocument.noteOrder.insertionRank({ track: context.scoreTrack, id: -1, on: { tick, order: -Infinity } });
      const position = Math.round((mounted.staffBottom - localY) / ((mounted.staffBottom - mounted.staffTop) / 8));
      context.insertionPitch = Math.max(0, Math.min(127, staffPositionToMidi(context.currentClef, position)));
      clearNoteSelection(); context.insertionCursor = { ...cursorSnapshotAt(rank), tick }; refreshNoteHighlights(); return true;
    }
    const row = Math.floor(y / STAFF_GAP), mounted = context.mountedSystems.get(row);
    if (!mounted || x < 73 || x > context.scoreWidth || y < row * STAFF_GAP + mounted.staffTop - 15 || y > row * STAFF_GAP + mounted.staffBottom + 15) return false;
    const system = context.scoreLayout.systems[row];
    if (context.multitrackLayout) {
      const ticks = context.midiDocument.division, quantum = Math.max(1, Math.round(ticks / 4));
      const tick = caretTickForX(context.midiDocument,context.scoreTrack,context.multitrackLayout,x,quantum);
      const rank = context.midiDocument.noteOrder.insertionRank({ track: context.scoreTrack, id: -1, on: { tick, order: -Infinity } });
      const position = Math.round((mounted.staffBottom - y) / ((mounted.staffBottom - mounted.staffTop) / 8));
      context.insertionPitch = Math.max(0, Math.min(127, staffPositionToMidi(context.currentClef, position)));
      clearNoteSelection(); context.insertionCursor = { ...cursorSnapshotAt(rank), tick }; refreshNoteHighlights(); return true;
    }
    const boundaries=wrappedCaretBoundaries(context,row);
    if (boundaries.length) {
      const tick=boundaries.reduce((best,item)=>Math.abs(item.x-x)<Math.abs(best.x-x)?item:best).tick;
      const rank=context.midiDocument.noteOrder.insertionRank({track:context.scoreTrack,id:-1,on:{tick,order:-Infinity}});
      const position=Math.round((row*STAFF_GAP+mounted.staffBottom-y)/((mounted.staffBottom-mounted.staffTop)/8));
      context.insertionPitch=Math.max(0,Math.min(127,staffPositionToMidi(context.currentClef,position)));
      clearNoteSelection(); context.insertionCursor={...cursorSnapshotAt(rank),tick}; refreshNoteHighlights(); return true;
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
