// Nodevision/ApplicationSystem/public/PanelInstances/ViewPanels/FileViewers/MidiViewerParts/MidiViewerScheduler.mjs
// This module schedules a bounded rolling window of viewer notes and click events while retaining the entire source timeline. It releases completed Web Audio nodes and allows a viewer to stop its own playback without allocating voices for an entire composition.

export function createViewerScheduler(audio, notes, division, bpm, clickEnabled, startTime) {
  const ordered = [...notes].sort((a, b) => a.startTick - b.startTick);
  const secondsPerTick = 60 / (bpm * division);
  const endTick = ordered.reduce((end, note) => Math.max(end, (Number(note.startTick) || 0) + Math.max(1, Number(note.durationTicks) || 1)), 0);
  const active = new Set();
  let index = 0, beat = 0, stopped = false;

  function voice(frequency, type, start, end, amplitude, attack) {
    const osc = audio.createOscillator(), gain = audio.createGain();
    osc.type = type; osc.frequency.value = frequency; gain.gain.value = 0;
    osc.connect(gain).connect(audio.destination);
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(amplitude, start + attack);
    gain.gain.linearRampToValueAtTime(0, Math.max(start + attack, end - 0.01));
    const entry = { osc, gain };
    active.add(entry);
    osc.onended = () => { active.delete(entry); osc.disconnect(); gain.disconnect(); };
    osc.start(start); osc.stop(end + 0.02);
  }
  function pump() {
    if (stopped) return;
    const horizon = audio.currentTime + 0.5;
    while (index < ordered.length && startTime + (Number(ordered[index].startTick) || 0) * secondsPerTick <= horizon) {
      const note = ordered[index++], tick = Number(note.startTick) || 0;
      const end = startTime + (tick + Math.max(1, Number(note.durationTicks) || 1)) * secondsPerTick;
      if (end <= audio.currentTime) continue;
      const start = Math.max(audio.currentTime, startTime + tick * secondsPerTick);
      voice(440 * 2 ** ((Number(note.midi) - 69) / 12), 'triangle', start, Math.max(start + 0.02, end), 0.06, 0.01);
    }
    if (clickEnabled) while (beat * division <= endTick && startTime + beat * division * secondsPerTick <= horizon) {
      const when = startTime + beat * division * secondsPerTick;
      if (when >= audio.currentTime) voice(beat % 4 === 0 ? 900 : 750, 'square', when, when + 0.05, 0.08, 0.005);
      beat++;
    }
  }
  function stop() {
    stopped = true;
    for (const { osc, gain } of active) {
      try { gain.gain.cancelScheduledValues(0); osc.stop(); } catch {}
      osc.disconnect(); gain.disconnect();
    }
    active.clear();
  }
  return { pump, stop, secondsPerTick, duration: endTick * secondsPerTick };
}
