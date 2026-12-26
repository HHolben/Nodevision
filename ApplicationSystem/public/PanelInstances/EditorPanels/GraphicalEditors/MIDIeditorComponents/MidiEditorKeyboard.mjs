// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiEditorKeyboard.mjs
// This module scopes keyboard shortcuts and history replay to the owning active MIDI editor. It delegates document changes, rendering updates, and save requests to editor-provided operations while preserving input focus guards.
import { resolvedClef } from './MidiClefs.mjs';
import { structuralReplaySplices } from './MidiStructuralReplay.mjs';
import { getNodevisionCommandDefinition } from '../../../../Commands/NodevisionCommandRegistry.mjs';

const deletionIds=['midi.erase.forward','midi.erase.backward','midi.removeTime.forward','midi.removeTime.backward'];
function matchesShortcut(event,id) {
  const parts=String(getNodevisionCommandDefinition(id)?.defaultShortcut || '').toLowerCase().split('+'),key=parts.pop(),mods=new Set(parts);
  const control=mods.has('ctrl/cmd') ? Boolean(event.ctrlKey || event.metaKey) : Boolean(event.ctrlKey)===mods.has('ctrl') && Boolean(event.metaKey)===mods.has('cmd');
  return Boolean(key) && key===String(event.key || '').toLowerCase() && control && Boolean(event.shiftKey)===mods.has('shift') && Boolean(event.altKey)===mods.has('alt');
}

// Bind shortcuts to one editor instance and reuse its existing history and score state.
export function createMidiEditorKeyboard(context, actions) {
  const {
    isActive, stopPlayback, viewportAnchor, syncMidiDirty,
    syncMIDIToolbarState, synchronizeTracks, selectMidiTrack, refreshTrackVisibility, notationDuration, restoreSelection,
    invalidateNoteSystems, updateDurationSystems, refreshNoteHighlights, incrementalBatchIsPractical,
    updateStructureView, rebuildScoreView, renderSheetMusic, restoreViewportAnchor,
    reportMidiEditError, getSelectedIndices, deleteSelectedNotes,
    backspaceNote, deleteAtCursor, rippleDelete, transposeSelectedNotes, moveInsertionCursor, jumpInsertionCursor,
  } = actions;
  function registerMIDIHotkeys(filePath) {
    if (context.keydownHandler) {
      document.removeEventListener("keydown", context.keydownHandler);
    }

    context.keydownHandler = (e) => {
      if (e.defaultPrevented) return;
      const target = e.target;
      const key = String(e.key || "").toLowerCase();
      const deletion=deletionIds.find(id=>matchesShortcut(e,id));
      if (!(deletion || key === "arrowleft" || key === "arrowright" || key === "arrowup" || key === "arrowdown" || key === "home" || key === "end" || ((e.ctrlKey || e.metaKey) && (key === "z" || key === "y")))) return;
      if (!isActive() || !context.midiRoot?.isConnected || window.NodevisionState?.currentMode !== "MIDIediting" || context.midiRoot.closest('[hidden], [aria-hidden="true"]')) return;
      if (target?.closest?.("input, textarea, select, [role='textbox'], [contenteditable]:not([contenteditable='false'])")) return;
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
          if(selection && Object.hasOwn(selection,'midiRange'))context.midiRange=selection.midiRange;
          if(selection && Object.hasOwn(selection,'midiRangePasteAtCursor'))context.midiRangePasteAtCursor=selection.midiRangePasteAtCursor;
          if (replay?.kind === 'rests' || replay?.kind === 'sequentialInsert' || replay?.kind === 'rippleDelete' || replay?.kind === 'durationRipple' || replay?.kind === 'rangePaste' || replay?.kind === 'rangeCut' || replay?.kind === 'rangeMove') { if(replay.kind.startsWith('range'))context.midiRange=selection?.midiRange || null;rebuildScoreView(); restoreSelection(selection); renderSheetMusic(); syncMidiDirty(); syncMIDIToolbarState(); return; }
          if (replay?.kind === 'program' || replay?.kind === 'name') { context.mixerPanel?.refreshStructure(); context.midiLayers?.refresh(); syncMidiDirty(); syncMIDIToolbarState(); return; }
          if (replay?.kind === 'verses') { renderSheetMusic(); context.midiLayers?.refresh(); syncMidiDirty(); syncMIDIToolbarState(); return; }
          if (replay?.kind === 'lyric' || replay?.kind === 'melisma' || replay?.kind === 'slur') { restoreSelection(selection); renderSheetMusic(); syncMidiDirty(); syncMIDIToolbarState(); return; }
          if (replay?.kind === 'trackEnd' || replay?.kind === 'timeSignature' || replay?.kind === 'tempo') { restoreSelection(selection); renderSheetMusic(); syncMidiDirty(); syncMIDIToolbarState(); window.dispatchEvent(new Event('nodevision-midi-timing-context')); return; }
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
      if(deletion && context.trackVisibility.isVisible(context.scoreTrack)) {
        e.preventDefault();context.keyboardSelection=null;
        if(deletion==='midi.erase.forward')deleteAtCursor(false);
        else if(deletion==='midi.erase.backward')backspaceNote();
        else rippleDelete?.(deletion==='midi.removeTime.backward');
        return;
      }
      const useCaretAfterNavigation = moved => { if (moved && context.midiMouseTool==='midi-range' && context.midiRange) { context.midiRangePasteAtCursor=true; if(context.statusDiv)context.statusDiv.textContent=`Paste destination: caret at tick ${context.insertionCursor.tick}.`; } return moved; };
      if (!e.altKey && !e.shiftKey && (key === 'home' || key === 'end') && context.trackVisibility.isVisible(context.scoreTrack)) { e.preventDefault(); useCaretAfterNavigation(jumpInsertionCursor(key === 'end', Boolean(e.ctrlKey || e.metaKey))); return; }
      if (e.ctrlKey || e.metaKey || e.altKey || !context.trackVisibility.isVisible(context.scoreTrack)) return;
      if (e.shiftKey && (key === 'arrowleft' || key === 'arrowright')) { e.preventDefault(); useCaretAfterNavigation(moveInsertionCursor(key === 'arrowleft' ? -1 : 1, true)); return; }
      if (e.shiftKey) return;
      if ((matchesShortcut(e,'midi.note.up') || matchesShortcut(e,'midi.note.down')) && !target?.closest?.('button,[role="button"],[role="radio"],[role="slider"],[role="spinbutton"],[role="listbox"],[role="combobox"]') && transposeSelectedNotes?.(matchesShortcut(e,'midi.note.up') ? 1 : -1)) { e.preventDefault(); return; }
      if ((key === 'arrowleft' || key === 'arrowright') && useCaretAfterNavigation(moveInsertionCursor(key === 'arrowleft' ? -1 : 1))) e.preventDefault();
    };

    document.addEventListener("keydown", context.keydownHandler);
  }

  return { registerMIDIHotkeys };
}
