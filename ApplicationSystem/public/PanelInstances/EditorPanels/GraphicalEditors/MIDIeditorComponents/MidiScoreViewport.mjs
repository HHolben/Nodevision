// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiScoreViewport.mjs
// This module maintains score viewport anchors, incremental notation reflow, and scroll scheduling for one MIDI editor. It keeps visible-system caches and note geometry with the owning editor while preserving virtualized rendering.
import { visibleSystemRange, systemForNote, updateScoreLayoutStructure, updateScoreLayoutDurations, STAFF_GAP, STAFF_TOP } from './MidiScoreLayout.mjs';

// Coordinate incremental score updates without reparsing the canonical document.
export function createMidiScoreViewport(context, actions) {
  const { scoreProfileStart, scoreProfileEnd, notationDuration, updateSelectionType, renderVisibleSystems } = actions;
  function noteIsVisible(index) {
    const box = context.renderedNoteBoxes[index];
    if (!box || !context.editorAreaDiv || !context.rendererDiv) return false;
    const staff = context.multitrackLayout?.staves.find(item => item.track === context.scoreTrack);
    const top = context.rendererDiv.offsetTop + box.y + (context.wrappedLayout ? 0 : staff?.top || 0);
    return top + box.h >= context.editorAreaDiv.scrollTop && top <= context.editorAreaDiv.scrollTop + context.editorAreaDiv.clientHeight;
  }
  function viewportAnchor() {
    if (context.multitrackLayout || !context.scoreLayout || !context.editorAreaDiv || !context.rendererDiv || !context.currentNotesData.length) return null;
    const scrollTop = context.editorAreaDiv.scrollTop, rendererTop = context.rendererDiv.offsetTop, height = context.editorAreaDiv.clientHeight;
    const top = Math.max(0, scrollTop - rendererTop);
    const row = visibleSystemRange(context.scoreLayout, top, 0, 0).first;
    const index = context.scoreLayout.systems[row]?.start ?? 0;
    return { id: context.currentNotesData[index]?.note.id, index, row, offset: scrollTop - rendererTop - row * STAFF_GAP, scrollTop, rendererTop, height };
  }
  function restoreViewportAnchor(anchor) {
    if (!anchor || !context.scoreLayout || !context.currentNotesData.length) return null;
    const start = scoreProfileStart();
    const note = context.midiDocument.noteOrder.byId(anchor.id);
    let index = note?.track === context.scoreTrack ? context.midiDocument.noteOrder.rank(note) : -1;
    if (index < 0 && note?.track === context.scoreTrack) index = context.midiDocument.noteOrder.insertionRank(note);
    if (index < 0) index = anchor.index;
    index = Math.min(index, context.currentNotesData.length - 1);
    const row = systemForNote(context.scoreLayout, index);
    const scrollTop = row >= 0 ? anchor.rendererTop + row * STAFF_GAP + anchor.offset : anchor.scrollTop;
    if (scrollTop !== anchor.scrollTop) context.editorAreaDiv.scrollTop = scrollTop;
    scoreProfileEnd("scrollAnchor", start);
    return { scrollTop, rendererTop: anchor.rendererTop, height: anchor.height };
  }
  function incrementalBatchIsPractical(runs) {
    // Each separate run can reflow a long suffix. Prefer one linear rebuild
    // when that conservative work estimate exceeds a full score traversal.
    return runs.length <= 1 || runs.length * context.scoreLayout.systems.length <= context.currentNotesData.length;
  }
  function updateStructureView(at, removed, inserted, anchor, { deferRender = false } = {}) {
    const profileStart = scoreProfileStart();
    const entriesStart = scoreProfileStart();
    context.currentNotesData.splice(at, removed);
    for (let i = 0; i < inserted.length; i += 1024) {
      const entries = inserted.slice(i, i + 1024).map(note => ({ midi: note.on.data[1], duration: notationDuration(note), rest: false, note }));
      context.currentNotesData.splice(at + i, 0, ...entries);
    }
    scoreProfileEnd("notationEntries", entriesStart);
    if (context.multitrackLayout) { if (!deferRender) actions.renderSheetMusic(); return; }
    const change = updateScoreLayoutStructure(context.scoreLayout, context.currentNotesData, context.scoreFormatWidth, at, removed, inserted.length);
    const oldNotes = context.renderedNotes, oldXs = context.renderedNoteXs, oldBoxes = context.renderedNoteBoxes;
    context.renderedNotes = []; context.renderedNoteXs = []; context.renderedNoteBoxes = [];
    const nextMounted = new Map();
    let systemsRemounted = 0;
    for (const [oldRow, mounted] of context.mountedSystems) {
      if (oldRow >= change.first && oldRow < change.oldResume) { mounted.host.remove(); systemsRemounted += 1; continue; }
      const shifted = oldRow >= change.oldResume;
      const row = shifted ? change.newResume + oldRow - change.oldResume : oldRow;
      const indices = mounted.indices.map(index => index + (shifted ? change.delta : 0));
      if (row !== oldRow) mounted.host.style.top = `${row * STAFF_GAP}px`;
      for (let i = 0; i < indices.length; i += 1) {
        const from = mounted.indices[i], to = indices[i], box = oldBoxes[from];
        context.renderedNotes[to] = oldNotes[from]; context.renderedNoteXs[to] = oldXs[from];
        context.renderedNoteBoxes[to] = box && { ...box, y: box.y + (row - oldRow) * STAFF_GAP };
      }
      nextMounted.set(row, { host: mounted.host, indices });
    }
    context.mountedSystems = nextMounted;
    context.rendererDiv.style.height = `${context.scoreLayout.height}px`;
    const viewport = restoreViewportAnchor(anchor);
    if (!deferRender) updateSelectionType();
    scoreProfileEnd("structuralReflow", profileStart, { systemsReflowed: change.systemsReflowed, systemsRemounted });
    if (!deferRender) renderVisibleSystems(viewport);
  }
  function updateDurationSystems(indices) {
    if (context.multitrackLayout) { actions.renderSheetMusic(); return; }
    if (!context.scoreLayout || !indices.length) return;
    const profileStart = scoreProfileStart();
    const scrollTop = context.editorAreaDiv.scrollTop, rendererTop = context.rendererDiv.offsetTop, height = context.editorAreaDiv.clientHeight;
    const top = Math.max(0, scrollTop - rendererTop);
    const oldRow = visibleSystemRange(context.scoreLayout, top, 0, 0).first;
    const anchor = context.scoreLayout.systems[oldRow]?.start ?? 0;
    const { first, last, systemsReflowed } = updateScoreLayoutDurations(context.scoreLayout, context.currentNotesData, context.scoreFormatWidth, indices);
    let systemsRemounted = 0;
    for (const [row, mounted] of context.mountedSystems) {
      if ((row < first || row > last) && row < context.scoreLayout.systems.length) continue;
      mounted.host.remove(); systemsRemounted += 1;
      for (const index of mounted.indices) { delete context.renderedNotes[index]; delete context.renderedNoteXs[index]; delete context.renderedNoteBoxes[index]; }
      context.mountedSystems.delete(row);
    }
    context.rendererDiv.style.height = `${context.scoreLayout.height}px`;
    const newRow = systemForNote(context.scoreLayout, anchor);
    const nextScrollTop = newRow >= 0 ? scrollTop + (newRow - oldRow) * STAFF_GAP : scrollTop;
    if (nextScrollTop !== scrollTop) context.editorAreaDiv.scrollTop = nextScrollTop;
    scoreProfileEnd("durationReflow", profileStart, { systemsReflowed, systemsRemounted });
    renderVisibleSystems({ scrollTop: nextScrollTop, rendererTop, height });
  }
  function scheduleVisibleSystems() {
    if (context.systemScrollFrame !== null) return;
    context.systemScrollFrame = window.requestAnimationFrame(() => {
      context.systemScrollFrame = null;
      if (context.rendererDiv?.isConnected) renderVisibleSystems();
    });
  }

  function scrollNoteIntoView(index, { behavior = "smooth" } = {}) {
    if (!context.editorAreaDiv || !context.rendererDiv || index < 0) return;
    if (context.wrappedLayout) {
      const layout = context.wrappedLayout, note = context.currentNotesData[index]?.note;
      const row = note ? layout.systemForTick(note.on.tick) : -1, staff = layout.staves.find(item => item.track === context.scoreTrack);
      if (row < 0 || !staff) return;
      const top = context.rendererDiv.offsetTop + layout.systems[row].top + staff.top * layout.zoom;
      if (top < context.editorAreaDiv.scrollTop || top + 120 * layout.zoom > context.editorAreaDiv.scrollTop + context.editorAreaDiv.clientHeight)
        context.editorAreaDiv.scrollTo({ top: Math.max(0, top - 20), behavior });
      return;
    }
    if (context.multitrackLayout) {
      const staff = context.multitrackLayout.staves.find(item => item.track === context.scoreTrack);
      const note = context.currentNotesData[index]?.note;
      if (staff && note) context.editorAreaDiv.scrollTo({ left: Math.max(0, context.multitrackLayout.xForTick(note.on.tick) - context.editorAreaDiv.clientWidth / 2), top: Math.max(0, staff.top - 20), behavior });
      return;
    }
    const row = context.scoreLayout && systemForNote(context.scoreLayout, index);
    if (row == null || row < 0) return;

    if (context.noteScrollFrame !== null) window.cancelAnimationFrame(context.noteScrollFrame);
    const root = context.midiRoot;
    context.noteScrollFrame = window.requestAnimationFrame(() => {
      context.noteScrollFrame = null;
      if (context.midiRoot !== root || !context.editorAreaDiv || !context.rendererDiv) return;
      const latestBox = context.renderedNoteBoxes[index] || { y: row * STAFF_GAP + STAFF_TOP, h: STAFF_GAP };

      const margin = 36;
      const targetTop = context.rendererDiv.offsetTop + latestBox.y - margin;
      const targetBottom = context.rendererDiv.offsetTop + latestBox.y + latestBox.h + margin;
      const viewTop = context.editorAreaDiv.scrollTop;
      const viewBottom = viewTop + context.editorAreaDiv.clientHeight;

      if (targetTop < viewTop) {
        context.editorAreaDiv.scrollTo({ top: Math.max(0, targetTop), behavior });
      } else if (targetBottom > viewBottom) {
        context.editorAreaDiv.scrollTo({ top: Math.max(0, targetBottom - context.editorAreaDiv.clientHeight), behavior });
      }
    });
  }

  return { noteIsVisible, viewportAnchor, restoreViewportAnchor, incrementalBatchIsPractical, updateStructureView, updateDurationSystems, scheduleVisibleSystems, scrollNoteIntoView };
}
