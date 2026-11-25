// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiSampleManifest.mjs
// This module validates portable MIDI multisample manifests and selects pitch and velocity zones. It rejects paths that could escape an imported library and leaves sample data as inert audio resources.

export function validateSamplePath(path) {
  if (typeof path !== 'string' || !path || path.length > 512 || /[\\%:\u0000-\u001f]/.test(path) || path.startsWith('/')) throw new Error('Invalid sample path');
  const parts = path.split('/');
  if (parts.some(part => !part || part === '.' || part === '..')) throw new Error('Invalid sample path');
  if (!/\.(wav|ogg|mp3|flac|m4a)$/i.test(path)) throw new Error('Unsupported sample audio format');
  return path;
}
function number(value, min, max, label, fallback) {
  const result = value === undefined ? fallback : value;
  if (typeof result !== 'number' || !Number.isFinite(result) || result < min || result > max) throw new Error(`Invalid ${label}`);
  return result;
}
export function validateSampleManifest(input) {
  if (!input || input.format !== 'nodevision-multisample' || input.version !== 1) throw new Error('Unsupported multisample manifest format or version');
  if (typeof input.name !== 'string' || !input.name.trim() || input.name.length > 200) throw new Error('Library name is required');
  const instruments = input.instruments || (input.samples ? [{ name: input.name, program: input.program, samples: input.samples }] : null);
  if (!Array.isArray(instruments) || !instruments.length || instruments.length > 128) throw new Error('Library needs one or more instruments');
  const programs = new Set();
  const normalized = instruments.map(instrument => {
    const program = number(instrument.program, 0, 127, 'program', undefined);
    if (!Number.isInteger(program) || programs.has(program)) throw new Error('Programs must be unique MIDI bytes');
    programs.add(program);
    if (!Array.isArray(instrument.samples) || !instrument.samples.length || instrument.samples.length > 2048) throw new Error('Instrument needs sample zones');
    const samples = instrument.samples.map(sample => {
      const rootNote = number(sample.rootNote, 0, 127, 'root note', undefined);
      const lowNote = number(sample.lowNote, 0, 127, 'low note', 0), highNote = number(sample.highNote, 0, 127, 'high note', 127);
      const velocityMin = number(sample.velocityMin, 1, 127, 'minimum velocity', 1), velocityMax = number(sample.velocityMax, 1, 127, 'maximum velocity', 127);
      if (![rootNote,lowNote,highNote,velocityMin,velocityMax].every(Number.isInteger) || lowNote > highNote || velocityMin > velocityMax) throw new Error('Invalid sample zone');
      const loop = sample.loop === true;
      if (loop && sample.oneShot === true) throw new Error('One-shot samples cannot loop');
      const loopStart = number(sample.loopStart, 0, 86400, 'loop start', 0), loopEnd = number(sample.loopEnd, 0, 86400, 'loop end', 0);
      if (loop && !(loopEnd > loopStart)) throw new Error('Loop end must be greater than loop start');
      return { file: validateSamplePath(sample.file), rootNote, lowNote, highNote, velocityMin, velocityMax, loop, loopStart, loopEnd,
        tuneCents: number(sample.tuneCents, -1200, 1200, 'tuning', 0), attack: number(sample.attack, 0, 30, 'attack', .01), release: number(sample.release, .005, 30, 'release', .2), oneShot: sample.oneShot === true };
    });
    return { program, name: String(instrument.name || `Program ${program + 1}`).slice(0, 200), samples };
  });
  return { format: input.format, version: 1, name: input.name.trim(), attribution: String(input.attribution || '').slice(0, 1000), license: String(input.license || '').slice(0, 1000), instruments: normalized };
}
export function selectSampleZone(instrument, pitch, velocity) {
  let best = null;
  for (const zone of instrument.samples) {
    if (pitch < zone.lowNote || pitch > zone.highNote || velocity < zone.velocityMin || velocity > zone.velocityMax) continue;
    if (!best || (Math.abs(zone.rootNote - pitch) - Math.abs(best.rootNote - pitch) || zone.lowNote - best.lowNote || zone.velocityMin - best.velocityMin || zone.file.localeCompare(best.file)) < 0) best = zone;
  }
  return best;
}
