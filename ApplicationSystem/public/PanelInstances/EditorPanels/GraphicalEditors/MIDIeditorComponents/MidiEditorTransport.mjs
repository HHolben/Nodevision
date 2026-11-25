// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiEditorTransport.mjs
// This module coordinates one MIDI editor's playback engine, tempo, transport, and note highlights. It delegates canonical documents, mixer state, and toolbar publication to the owning instance while preserving audio scheduling behavior.
import { updateToolbarState } from '/panels/createToolbar.mjs';
import { clampNumber } from './MidiEditorHelpers.mjs';
import { createMidiPlaybackEngine } from './MidiPlaybackEngine.mjs';

// Reuse the existing playback engine and keep its mutable transport state per editor.
export function createMidiEditorTransport(context, actions) {
  const {
    isActive, getSelectedIndices, updatePlaybackHighlight, syncMIDIToolbarState,
    reportMidiEditError,
  } = actions;
  function stopPlayback({ resetIndex = false, rerender = true } = {}) {
    context.playbackEngine?.stop();
    const previousActiveIndex = context.playbackState.activeIndex;
    if (context.playbackState.timeoutId) {
      clearTimeout(context.playbackState.timeoutId);
      context.playbackState.timeoutId = null;
    }
    try {
      if (context.playbackState.osc) context.playbackState.osc.stop();
    } catch {}
    context.playbackState.osc = null;
    if (resetIndex) context.playbackState.index = 0;
    context.playbackState.remainingMs = 0;
    context.playbackState.currentEntry = null;
    context.playbackState.noteStartedAt = 0;
    context.playbackState.noteDurationMs = 0;
    context.playbackState.activeIndex = -1;
    context.playbackState.status = "stopped";
    if (previousActiveIndex >= 0 && context.rendererDiv?.isConnected) updatePlaybackHighlight(previousActiveIndex);
  }

  function playScore() {
    if (!context.playbackEngine) return;
    const selected = getSelectedIndices()[0];
    if (context.playbackState.status !== "paused" && Number.isInteger(selected)) context.playbackEngine.seek(context.currentNotesData[selected].note.on.tick);
    context.playbackEngine.play();
    if (Number.isInteger(selected) && context.playbackState.status === 'playing') {
      context.playbackNoteIds = new Set([context.currentNotesData[selected].note.id]); updatePlaybackHighlight(selected);
    }
  }
  function restartScore() { context.playbackEngine?.stop(); context.playbackEngine?.play(); }
  function pauseScore() { context.playbackEngine?.pause(); }

  function setTempo(bpm) {
    const wasPlaying = context.playbackState.status === 'playing', tick = context.playbackEngine?.status().tick;
    if (wasPlaying) context.playbackEngine.pause();
    context.playbackTempoBpm = clampNumber(bpm, 20, 400, 120);
    if (wasPlaying) { context.playbackEngine.seek(tick); context.playbackEngine.play(); }
    if (isActive()) updateToolbarState({ midiTempoBpm: context.playbackTempoBpm });
  }


  function resetMidiPlaybackEngine() {
    context.playbackEngine?.dispose();
    context.playbackEngine = createMidiPlaybackEngine({ document: () => context.midiDocument, mixer: context.mixerPanel.state,
      sequence: () => context.scoreTrack?.index ?? 0, rate: () => context.playbackTempoBpm / 120,
      onStatus: value => { context.playbackState.status = value; syncMIDIToolbarState(); },
      onNotes: ids => {
        const changed = new Set([...context.playbackNoteIds, ...ids]); context.playbackNoteIds = ids;
        for (const id of changed) { const note = context.midiDocument?.noteOrder.byId(id); if (note?.track === context.scoreTrack) updatePlaybackHighlight(context.midiDocument.noteOrder.rank(note)); }
      },
      onError: reportMidiEditError,
    });
  }
  return { stopPlayback, playScore, restartScore, pauseScore, setTempo, resetMidiPlaybackEngine };
}
