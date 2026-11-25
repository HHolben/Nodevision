// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiSynthVoices.mjs
// This module creates lightweight polyphonic Web Audio instrument approximations from oscillator partials. Each note owns its envelope and oscillator lifecycle, and unsupported General MIDI programs use an explicit piano-like fallback.
import { instrumentForProgram } from './MidiInstruments.mjs';

const shapes = {
  piano: { partials: [[1, 1], [2, .36], [3, .15]], attack: .008, decay: 1.2, sustain: .25, release: .18, type: 'triangle' },
  cello: { partials: [[1, 1], [2, .45], [3, .2]], attack: .11, decay: .35, sustain: .75, release: .23, type: 'sawtooth' },
  choir: { partials: [[1, 1], [2, .3], [4, .16]], attack: .16, decay: .4, sustain: .7, release: .3, type: 'sine' },
  glockenspiel: { partials: [[1, 1], [2.76, .45], [5.4, .13]], attack: .003, decay: 2.4, sustain: .05, release: .35, type: 'sine' },
  marimba: { partials: [[1, 1], [3.98, .24], [9, .06]], attack: .004, decay: .65, sustain: .05, release: .12, type: 'sine' },
};

export function startSynthVoice(ctx, destination, { pitch, velocity, program, when, onended = () => {} }) {
  const instrument = instrumentForProgram(program), shape = shapes[instrument?.audio || 'piano'];
  const envelope = ctx.createGain(), oscillators = [];
  const peak = Math.max(.0001, (velocity / 127) ** 2 * .16);
  envelope.gain.setValueAtTime(.0001, when);
  envelope.gain.linearRampToValueAtTime(peak, when + shape.attack);
  envelope.gain.exponentialRampToValueAtTime(Math.max(.0001, peak * shape.sustain), when + shape.attack + shape.decay);
  envelope.connect(destination);
  const base = 440 * 2 ** ((pitch - 69) / 12);
  for (const [ratio, amplitude] of shape.partials) {
    const oscillator = ctx.createOscillator(), partial = ctx.createGain();
    oscillator.type = shape.type; oscillator.frequency.value = base * ratio; partial.gain.value = amplitude / shape.partials.length;
    oscillator.connect(partial).connect(envelope); oscillator.start(when);
    oscillators.push({ oscillator, partial });
  }
  let stopAt = Infinity;
  const cleanup = () => { for (const part of oscillators) { try { part.oscillator.disconnect(); part.partial.disconnect(); } catch {} } try { envelope.disconnect(); } catch {} onended(); };
  oscillators[0].oscillator.onended = cleanup;
  return {
    instrument: instrument?.id || 'fallback-piano', pitch, when,
    release(at = ctx.currentTime, immediate = false) {
      const time = Math.max(ctx.currentTime, at), end = time + (immediate ? .005 : shape.release);
      if (end >= stopAt) return;
      stopAt = end;
      if (envelope.gain.cancelAndHoldAtTime) envelope.gain.cancelAndHoldAtTime(time);
      else { envelope.gain.cancelScheduledValues(time); envelope.gain.setValueAtTime(Math.max(.0001, envelope.gain.value), time); }
      envelope.gain.linearRampToValueAtTime(.0001, end);
      for (const part of oscillators) { try { part.oscillator.stop(end + .01); } catch {} }
    },
    cleanup,
  };
}
