// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiInstrumentProvider.mjs
// This module resolves MIDI notes to locally installed multisamples or the existing synthesized fallback. It prepares resources asynchronously without changing the canonical scheduler or MIDI program events.
import { midiInstrumentLibraries } from './MidiInstrumentLibraries.mjs';
import { startSampleVoice } from './MidiSampleVoices.mjs';
import { startSynthVoice } from './MidiSynthVoices.mjs';

export function createMidiInstrumentProvider(libraries = midiInstrumentLibraries) {
  const pending = new Set();
  return {
    async prepare(ctx, timeline) {
      await libraries.ready;
      if (!libraries.list().some(library => library.programs.some(program => libraries.choice(program) === library.id))) return;
      const programs = Array(16).fill(0), requests = new Map();
      for (const item of timeline.events) {
        const data = item.event.data, type = data[0] & 0xf0, channel = data[0] & 15;
        if (data[0] >= 0xf0 || channel === 9) continue;
        if (type === 0xc0) programs[channel] = data[1];
        if (type === 0x90 && data[2]) requests.set(`${programs[channel]}:${data[1]}:${data[2]}`, { program: programs[channel], pitch: data[1], velocity: data[2] });
      }
      await libraries.prepare(ctx, requests.values());
    },
    start(ctx, destination, options) {
      const sample = libraries.resolve(options.program, options.pitch, options.velocity);
      if (sample) {
        try { return startSampleVoice(ctx, destination, { ...options, ...sample }); } catch { /* Use the declared fallback for invalid audio. */ }
      }
      const key = `${options.program}:${options.pitch}:${options.velocity}`;
      if (libraries.choice(options.program) && !pending.has(key)) {
        pending.add(key);
        libraries.prepare(ctx, [options]).catch(() => {}).finally(() => pending.delete(key));
      }
      return startSynthVoice(ctx, destination, options);
    },
  };
}
