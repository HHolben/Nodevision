// Nodevision/ApplicationSystem/public/PanelInstances/ViewPanels/FileViewers/MidiViewerParts/MidiViewerPlayback.mjs
// This module owns the playback scheduler and playhead lifecycle for an individual MIDI viewer.

export function installPlaybackTools(viewState, noteRanges, playheads) {
  const notes = Array.isArray(noteRanges?.notes) ? noteRanges.notes : [];
  const division = Number(noteRanges?.division) || 480;

  const toHz = (midi) => 440 * Math.pow(2, (Number(midi) - 69) / 12);

  let audioCtx = null;
  let scheduled = [];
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
        playing = false;
        scheduled = [];
        stopPlayhead();
        updatePlayheads(0, false);
        return;
      }
      updatePlayheads(tick, true);
      playheadRaf = requestAnimationFrame(loop);
    };
    playheadRaf = requestAnimationFrame(loop);
  };

  const stopAll = () => {
    for (const entry of scheduled) {
      try {
        entry.gain.gain.cancelScheduledValues(0);
        entry.osc.stop();
      } catch {}
    }
    scheduled = [];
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

    const bpm = viewState?.getTempo?.() ?? 120;
    const secPerTick = 60 / (bpm * division);

    audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
    const now = audioCtx.currentTime + 0.02;

    const MAX_SCHEDULE_NOTES = 12000;
    let maxTick = 0;

    let scheduledCount = 0;
    let lastNoteEndSec = 0;
    for (const n of selectedNotes) {
      if (scheduledCount >= MAX_SCHEDULE_NOTES) break;
      const start = Number(n.startTick) || 0;
      const dur = Math.max(1, Number(n.durationTicks) || 1);
      maxTick = Math.max(maxTick, start + dur);
      const startSec = start * secPerTick;
      const endSec = (start + dur) * secPerTick;

      const osc = audioCtx.createOscillator();
      osc.type = "triangle";
      osc.frequency.value = toHz(n.midi);
      const gain = audioCtx.createGain();
      gain.gain.value = 0;
      osc.connect(gain).connect(audioCtx.destination);

      const t0 = now + startSec;
      const t1 = now + endSec;
      gain.gain.setValueAtTime(0, t0);
      gain.gain.linearRampToValueAtTime(0.06, t0 + 0.01);
      gain.gain.linearRampToValueAtTime(0.0, Math.max(t0 + 0.02, t1 - 0.01));

      osc.start(t0);
      osc.stop(t1 + 0.02);

      scheduled.push({ osc, gain });
      scheduledCount += 1;
      lastNoteEndSec = Math.max(lastNoteEndSec, endSec);
    }

    const windowSeconds = Math.min(600, Math.max(1, lastNoteEndSec + 4));

    if (clickTrackEnabled) {
      const maxSec = windowSeconds;
      let beatIdx = 0;
      for (let beatTick = 0; beatTick * secPerTick <= maxSec; beatTick += division, beatIdx += 1) {
        const tClick = now + beatTick * secPerTick;
        const osc = audioCtx.createOscillator();
        osc.type = "square";
        osc.frequency.value = (beatIdx % 4 === 0) ? 900 : 750;
        const gain = audioCtx.createGain();
        gain.gain.value = 0;
        osc.connect(gain).connect(audioCtx.destination);
        gain.gain.setValueAtTime(0, tClick);
        gain.gain.linearRampToValueAtTime(0.08, tClick + 0.005);
        gain.gain.linearRampToValueAtTime(0.0, tClick + 0.03);
        osc.start(tClick);
        osc.stop(tClick + 0.05);
        scheduled.push({ osc, gain });
      }
    }

    playheadStartAudioTime = now;
    playheadSecPerTick = secPerTick;
    totalDurationSec = Math.min(windowSeconds, lastNoteEndSec + 0.5);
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
