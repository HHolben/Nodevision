// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiNotePreview.mjs
// This module owns an editor instance's short oscillator preview for selected MIDI notes. It reuses the editor's preview audio context and releases oscillator and gain resources when preview stops.
import { midiToFrequency } from './MidiEditorHelpers.mjs';

// Preview resources are isolated for each editor and cleaned up on deactivation.
export function createMidiNotePreview(playbackState) {
  let notePreviewState = { osc: null, gain: null };
  function stopNotePreview() {
    try {
      if (notePreviewState.osc) notePreviewState.osc.stop();
    } catch {}
    try {
      notePreviewState.gain?.disconnect?.();
    } catch {}
    notePreviewState.osc = null;
    notePreviewState.gain = null;
  }

  function previewNoteEntry(entry, { durationMs = 240 } = {}) {
    if (entry?.rest || !Number.isFinite(entry?.midi)) return;

    try {
      const ctx = ensureAudio();
      if (ctx.state === "suspended") {
        ctx.resume().catch(() => {});
      }

      stopNotePreview();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const now = ctx.currentTime;
      const end = now + Math.max(0.04, durationMs / 1000);

      osc.type = "sine";
      osc.frequency.value = midiToFrequency(entry.midi);
      gain.gain.setValueAtTime(0, now);
      gain.gain.linearRampToValueAtTime(0.12, now + 0.01);
      gain.gain.linearRampToValueAtTime(0, Math.max(now + 0.03, end - 0.02));
      osc.connect(gain).connect(ctx.destination);
      notePreviewState.osc = osc;
      notePreviewState.gain = gain;
      osc.onended = () => {
        if (notePreviewState.osc === osc) {
          notePreviewState.osc = null;
          notePreviewState.gain = null;
        }
        try { gain.disconnect(); } catch {}
      };
      osc.start(now);
      osc.stop(end);
    } catch (err) {
      console.warn("MIDI note preview failed:", err);
    }
  }


  function ensureAudio() {
    if (playbackState.ctx) return playbackState.ctx;
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) throw new Error("Web Audio is not supported in this environment.");
    playbackState.ctx = new Ctx();
    playbackState.gain = playbackState.ctx.createGain();
    playbackState.gain.gain.value = 0.15;
    playbackState.gain.connect(playbackState.ctx.destination);
    return playbackState.ctx;
  }

  return { stopNotePreview, previewNoteEntry };
}
