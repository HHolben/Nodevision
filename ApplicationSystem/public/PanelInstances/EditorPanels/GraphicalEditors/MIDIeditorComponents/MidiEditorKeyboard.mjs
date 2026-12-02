// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiEditorKeyboard.mjs
// This module scopes keyboard shortcuts and history replay to the owning active MIDI editor. It delegates document changes, rendering updates, and save requests to editor-provided operations while preserving input focus guards.
import { normalizeNotebookRelativePath } from '/utils/notebookPath.mjs';
import { resolvedClef } from './MidiClefs.mjs';
import { structuralReplaySplices } from './MidiStructuralReplay.mjs';

// Bind shortcuts to one editor instance and reuse its existing history and score state.
export function createMidiEditorKeyboard(context, actions) {
  const {
    isActive, stopPlayback, viewportAnchor, syncMidiDirty,
    syncMIDIToolbarState, synchronizeTracks, selectMidiTrack, refreshTrackVisibility, notationDuration, restoreSelection,
    invalidateNoteSystems, updateDurationSystems, refreshNoteHighlights, incrementalBatchIsPractical,
    updateStructureView, rebuildScoreView, renderSheetMusic, restoreViewportAnchor,
    reportMidiEditError, saveMIDIFile, getSelectedIndices, deleteSelectedNotes,
    backspaceNote, deleteAtCursor, moveInsertionCursor, jumpInsertionCursor,
  } = actions;
  function registerMIDIHotkeys(filePath) {
    const normalizedPath = normalizeNotebookRelativePath(filePath);
    if (context.keydownHandler) {
      document.removeEventListener("keydown", context.keydownHandler);
    }

    context.keydownHandler = (e) => {
      if (e.defaultPrevented) return;
      const target = e.target;
      const key = String(e.key || "").toLowerCase();
      if (!(key === "delete" || key === "backspace" || key === "arrowleft" || key === "arrowright" || key === "home" || key === "end" || ((e.ctrlKey || e.metaKey) && (key === "z" || key === "y" || key === "s")))) return;
      if (!isActive() || !context.midiRoot?.isConnected || window.NodevisionState?.currentMode !== "MIDIediting" || context.midiRoot.closest('[hidden], [aria-hidden="true"]')) return;
      if (target?.closest?.("input, textarea, select, [contenteditable]:not([contenteditable='false'])")) return;
      if (!context.midiRoot.contains(document.activeElement)) return;
      if (document.querySelector('dialog[open], [aria-modal="true"]')) return;
      if (target instanceof Element && target !== document.body && !context.midiRoot.contains(target)) return;
      if (target === document.body && !context.midiRoot.contains(document.activeElement)) return;

      if ((e.ctrlKey || e.metaKey) && !e.altKey && (key === "z" || key === "y")) {
        if (context.dragState || !context.midiHistory) return;
        const redo = key === "y" || e.shiftKey;
        if (redo ? !context.midiHistory.canRedo : !context.midiHistory.canUndo) return;
        e.preventDefault(); context.keyboardSelection = null;
        try {
          stopPlayback({ resetIndex: false });
          const anchor = viewportAnchor();
          const selection = redo ? context.midiHistory.redo() : context.midiHistory.undo();
          const replay = context.midiHistory.lastReplay;
          if (replay?.kind === 'rests' || replay?.kind === 'sequentialInsert') { rebuildScoreView(); restoreSelection(selection); renderSheetMusic(); syncMidiDirty(); syncMIDIToolbarState(); return; }
          if (replay?.kind === 'program' || replay?.kind === 'name') { context.mixerPanel?.refreshStructure(); context.midiLayers?.refresh(); syncMidiDirty(); syncMIDIToolbarState(); return; }
          if (replay?.kind === 'verses') { renderSheetMusic(); context.midiLayers?.refresh(); syncMidiDirty(); syncMIDIToolbarState(); return; }
          if (replay?.kind === 'lyric' || replay?.kind === 'melisma') { renderSheetMusic(); syncMidiDirty(); syncMIDIToolbarState(); return; }
          if (replay?.kind === 'trackEnd') { restoreSelection(selection); renderSheetMusic(); syncMidiDirty(); syncMIDIToolbarState(); return; }
          if (replay?.kind === 'clef') { context.currentClef = resolvedClef(context.scoreTrack); renderSheetMusic(); context.midiLayers?.refresh(); syncMidiDirty(); return; }
          if (replay?.kind === 'structure') { synchronizeTracks(replay.track); return; }
          if (replay?.kind === 'visibility') { refreshTrackVisibility(); syncMidiDirty(); return; }
          if (new Set(replay?.to?.map(state => state.note.track)).size > 1) { rebuildScoreView(); restoreSelection(selection); renderSheetMusic(); syncMidiDirty(); syncMIDIToolbarState(); return; }
          const replayTrack = replay?.to?.[0]?.note?.track;
          if (replayTrack && replayTrack !== context.scoreTrack && context.midiDocument.tracks.includes(replayTrack)) {
            if (!context.trackVisibility.isVisible(replayTrack)) { rebuildScoreView(); renderSheetMusic(); syncMidiDirty(); return; }
            selectMidiTrack(replayTrack, { preservePlayback: true });
          }
          const pitchOnly = replay?.from.every((state, i) => {
            const target = replay.to[i];
            return state.onTick === target.onTick && state.offTick === target.offTick && state.onDeleted === target.onDeleted && state.offDeleted === target.offDeleted;
          });
          const splices = structuralReplaySplices(replay, context.midiDocument.noteOrder, context.scoreTrack);
          const sameNotes = replay?.from.every((state, i) => {
            const target = replay.to[i];
            return state.onTick === target.onTick && state.onDeleted === target.onDeleted && state.offDeleted === target.offDeleted;
          });
          if (sameNotes) {
            const indices = replay.to.map(state => context.midiDocument.noteOrder.rank(state.note)).filter(index => index >= 0);
            for (const index of indices) {
              context.currentNotesData[index].midi = context.currentNotesData[index].note.on.data[1];
              context.currentNotesData[index].duration = notationDuration(context.currentNotesData[index].note);
            }
            restoreSelection(selection);
            if (pitchOnly) invalidateNoteSystems(indices); else updateDurationSystems(indices);
            refreshNoteHighlights();
          } else if (splices && incrementalBatchIsPractical(splices)) {
            splices.forEach((splice, i) => updateStructureView(splice.at, splice.removed, splice.inserted, i === splices.length - 1 ? anchor : null, { deferRender: i !== splices.length - 1 }));
            restoreSelection(selection); refreshNoteHighlights();
          } else {
            restoreSelection(selection); rebuildScoreView(); renderSheetMusic(); restoreViewportAnchor(anchor);
          }
          context.mixerPanel?.refresh(); syncMidiDirty(); syncMIDIToolbarState();
        } catch (err) { reportMidiEditError(err); }
        return;
      }
      if ((e.ctrlKey || e.metaKey) && key === "s") {
        e.preventDefault();
        saveMIDIFile(normalizedPath).catch(reportMidiEditError);
        return;
      }

      if (!e.altKey && !e.shiftKey && (key === 'home' || key === 'end') && context.trackVisibility.isVisible(context.scoreTrack)) { e.preventDefault(); jumpInsertionCursor(key === 'end', Boolean(e.ctrlKey || e.metaKey)); return; }
      if (e.ctrlKey || e.metaKey || e.altKey || !context.trackVisibility.isVisible(context.scoreTrack)) return;
      if (e.shiftKey && (key === 'arrowleft' || key === 'arrowright')) { e.preventDefault(); moveInsertionCursor(key === 'arrowleft' ? -1 : 1, true); return; }
      if (e.shiftKey) return;
      if (key === 'delete' || key === 'backspace') context.keyboardSelection = null;
      if (key === 'delete') { e.preventDefault(); deleteAtCursor(false); }
      if (key === 'backspace') { e.preventDefault(); backspaceNote(); }
      if ((key === 'arrowleft' || key === 'arrowright') && moveInsertionCursor(key === 'arrowleft' ? -1 : 1)) e.preventDefault();
    };

    document.addEventListener("keydown", context.keydownHandler);
  }

  return { registerMIDIHotkeys };
}
