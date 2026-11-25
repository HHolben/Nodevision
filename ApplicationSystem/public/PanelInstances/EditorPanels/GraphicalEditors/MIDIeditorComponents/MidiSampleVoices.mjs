// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiSampleVoices.mjs
// This module plays independent sampled MIDI voices through Web Audio buffer sources and controlled gain envelopes. It respects pitch, velocity, validated sustain loops, and natural one-shot decays without altering the MIDI document.
export function startSampleVoice(ctx, destination, { buffer, zone, pitch, velocity, when, onended = () => {} }) {
  if (zone.loop && (!(zone.loopEnd <= buffer.duration) || zone.loopStart >= zone.loopEnd)) throw new Error('Sample loop lies outside decoded audio');
  const source = ctx.createBufferSource(), envelope = ctx.createGain();
  source.buffer = buffer;
  source.playbackRate.value = 2 ** ((pitch - zone.rootNote + zone.tuneCents / 100) / 12);
  source.loop = zone.loop;
  if (zone.loop) { source.loopStart = zone.loopStart; source.loopEnd = zone.loopEnd; }
  const peak = Math.max(.0001, (velocity / 127) ** 2 * .35);
  envelope.gain.setValueAtTime(.0001, when);
  envelope.gain.linearRampToValueAtTime(peak, when + zone.attack);
  source.connect(envelope).connect(destination);
  let stopAt = Infinity, ended = false;
  source.onended = () => { if (ended) return; ended = true; try { source.disconnect(); envelope.disconnect(); } catch {} onended(); };
  source.start(when);
  return {
    instrument: 'sample', pitch, when,
    release(at = ctx.currentTime, immediate = false) {
      if (ended) return;
      if (zone.oneShot && !immediate) return;
      const time = Math.max(ctx.currentTime, at), end = time + (immediate ? .005 : zone.release);
      if (end >= stopAt) return;
      stopAt = end;
      if (envelope.gain.cancelAndHoldAtTime) envelope.gain.cancelAndHoldAtTime(time);
      else { envelope.gain.cancelScheduledValues(time); envelope.gain.setValueAtTime(Math.max(.0001, envelope.gain.value), time); }
      envelope.gain.linearRampToValueAtTime(.0001, end);
      try { source.stop(end + .01); } catch { /* The source may already have ended naturally. */ }
    },
  };
}
