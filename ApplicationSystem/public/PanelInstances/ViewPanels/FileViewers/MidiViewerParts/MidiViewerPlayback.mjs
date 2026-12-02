// Nodevision/ApplicationSystem/public/PanelInstances/ViewPanels/FileViewers/MidiViewerParts/MidiViewerPlayback.mjs
// This module owns the playback scheduler and playhead lifecycle for an individual MIDI viewer.
import { createViewerScheduler } from './MidiViewerScheduler.mjs';

export function installPlaybackTools(viewState, noteRanges, playheads) {
  const notes = Array.isArray(noteRanges?.notes) ? noteRanges.notes : [];
  const division = Number(noteRanges?.division) || 480;

  let audioCtx = null;
  let scheduler = null;
  let schedulerTimer = null;
  let playing = false;
  let clickTrackEnabled = Boolean(window.NodevisionState?.midiClickTrackEnabled);
  let playheadRaf = null;
  let playheadStartAudioTime = 0;
  let playheadSecPerTick = 0;
  let totalDurationSec = 0;

  const updatePlayheads = (tick, isActive) => {
    playheads.pianoRoll?.(tick, isActive);
    playheads.sheet?.(tick, isActive);
  };

  const stopPlayhead = () => {
    if (playheadRaf !== null) {
      cancelAnimationFrame(playheadRaf);
      playheadRaf = null;
    }
    updatePlayheads(0, false);
  };

  const startPlayhead = () => {
    stopPlayhead();
    const loop = () => {
      if (!playing || !audioCtx) {
        updatePlayheads(0, false);
        return;
      }
      const elapsed = Math.max(0, (audioCtx.currentTime - playheadStartAudioTime));
      const tick = elapsed / (playheadSecPerTick || 1e-6);
      if (elapsed >= totalDurationSec + 0.05) {
        stopAll();
        return;
      }
      updatePlayheads(tick, true);
      playheadRaf = requestAnimationFrame(loop);
    };
    playheadRaf = requestAnimationFrame(loop);
  };

  const stopAll = () => {
    if (schedulerTimer !== null) clearInterval(schedulerTimer);
    schedulerTimer = null;
    scheduler?.stop(); scheduler = null;
    playing = false;
    stopPlayhead();
  };

  const schedule = () => {
    stopAll();
    if (!notes.length) return;

    const selection = viewState?.getSelectedTrack?.() ?? "all";
    const selectedNotes = selection === "all"
      ? notes
      : notes.filter((n) => String(n.track) === String(selection));
    if (!selectedNotes.length) return;

    const requestedTempo = Number(viewState?.getTempo?.());
    const bpm = Number.isFinite(requestedTempo) && requestedTempo > 0 ? requestedTempo : 120;
    audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
    audioCtx.resume?.().catch(() => {});
    const now = audioCtx.currentTime + 0.02;
    scheduler = createViewerScheduler(audioCtx, selectedNotes, division, bpm, clickTrackEnabled, now);
    scheduler.pump();
    schedulerTimer = setInterval(() => {
      if (playing && audioCtx.currentTime - now >= totalDurationSec + 0.05) stopAll();
      else scheduler?.pump();
    }, 100);
    playheadStartAudioTime = now;
    playheadSecPerTick = scheduler.secondsPerTick;
    totalDurationSec = scheduler.duration + 0.5;
    playing = true;
    startPlayhead();
  };

  const tools = {
    play: () => {
      try {
        schedule();
      } catch (err) {
        console.warn("[ViewMIDI] play failed:", err);
      }
    },
    restart: () => {
      try {
        schedule();
      } catch (err) {
        console.warn("[ViewMIDI] restart failed:", err);
      }
    },
    pause: () => {
      stopAll();
    },
    stop: () => {
      stopAll();
    },
    setTempo: (bpm) => viewState?.setTempo?.(bpm),
    getTempo: () => viewState?.getTempo?.() ?? 120,
    setClickTrackEnabled: (on) => {
      clickTrackEnabled = Boolean(on);
      window.NodevisionState = window.NodevisionState || {};
      window.NodevisionState.midiClickTrackEnabled = clickTrackEnabled;
    },
    isClickTrackEnabled: () => clickTrackEnabled,
    status: () => ({ playing, clickTrackEnabled }),
  };

  // Keep toolbar tempo input in sync with global state if other panels update it.
  window.NodevisionState = window.NodevisionState || {};
  if (!Number.isFinite(Number(window.NodevisionState.midiTempoBpm))) {
    window.NodevisionState.midiTempoBpm = 120;
  }
  if (typeof window.NodevisionState.midiClickTrackEnabled !== "boolean") {
    window.NodevisionState.midiClickTrackEnabled = false;
  }
  // Changing track selection while playing should restart (simple behavior).
  viewState?.onSelectionChanged?.(() => {
    if (playing) schedule();
  });
  return {
    activate() { window.NodevisionMIDITools = tools; },
    deactivate() { stopAll(); if (window.NodevisionMIDITools === tools) delete window.NodevisionMIDITools; },
    destroy() { this.deactivate(); if (audioCtx && audioCtx.state !== 'closed') audioCtx.close().catch(() => {}); audioCtx = null; }
  };
}
