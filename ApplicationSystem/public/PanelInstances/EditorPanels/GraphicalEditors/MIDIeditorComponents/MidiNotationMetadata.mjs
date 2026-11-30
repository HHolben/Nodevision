// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiNotationMetadata.mjs
// This module stores versioned Nodevision track notation properties in sequencer-specific MIDI events. It preserves unknown and malformed events and prepares reversible changes for the shared document history.
const base = 'Nodevision:notation:1:';
const properties = {
  clef: { values: new Set(['auto', 'treble', 'bass', 'alto', 'tenor']), fallback: 'auto' },
  visibility: { values: new Set(['visible', 'hidden']), fallback: 'visible' },
};
function prefixFor(property) { return [0x7d, ...new TextEncoder().encode(`${base}${property}:`)]; }
function decode(event, property) {
  const d = event.data; if (event.deleted || d[0] !== 255 || d[1] !== 127) return null;
  let i = 2, size = 0, count = 0, b;
  do { if (i >= d.length || ++count > 4) return null; b = d[i++]; size = size * 128 + (b & 127); } while (b & 128);
  const prefix = prefixFor(property);
  if (size !== d.length - i || size < prefix.length || size - prefix.length > 7 || !prefix.every((v, n) => d[i + n] === v)) return null;
  const value = String.fromCharCode(...d.slice(i + prefix.length));
  return properties[property].values.has(value) ? value : null;
}
function read(track, property) {
  if (!track) return null;
  return track.events.reduce((value, event) => decode(event, property) || value, null);
}
function prepare(doc, track, property, value) {
  const spec = properties[property];
  if (!doc.tracks.includes(track) || !spec.values.has(value)) throw new Error(`Invalid MIDI track or ${property}`);
  if ((read(track, property) || spec.fallback) === value) return null;
  const recognized = track.events.filter(event => decode(event, property));
  const payload = [...prefixFor(property), ...new TextEncoder().encode(value)];
  const event = { id: doc.nextId++, tick: 0, order: -1, data: [255, 127, payload.length, ...payload], deleted: true };
  return { kind: property, track, apply(forward) {
    if (!doc.tracks.includes(track)) throw new Error('MIDI track history no longer matches the document');
    if (!track.events.includes(event)) track.events.push(event);
    for (const old of recognized) old.deleted = forward;
    event.deleted = !forward; track.modified = doc.modified = true;
  } };
}
export const readClef = track => read(track, 'clef');
export const readVisibility = track => read(track, 'visibility');
export const prepareClefChange = (doc, track, clef) => prepare(doc, track, 'clef', clef);
export function prepareVisibilityChange(doc, track, visible) {
  if (typeof visible !== 'boolean') throw new Error('Invalid MIDI track visibility');
  return prepare(doc, track, 'visibility', visible ? 'visible' : 'hidden');
}
