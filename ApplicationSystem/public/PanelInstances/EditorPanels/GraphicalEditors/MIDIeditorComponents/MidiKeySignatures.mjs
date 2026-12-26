// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiKeySignatures.mjs
// This module interprets standard MIDI key-signature events and derives display spelling and accidental state without changing the source pitches or event timing.
import { createMeasureBoundary } from './MidiMultiLayout.mjs';

const major = ['Cb', 'Gb', 'Db', 'Ab', 'Eb', 'Bb', 'F', 'C', 'G', 'D', 'A', 'E', 'B', 'F#', 'C#'];
const minor = ['Abm', 'Ebm', 'Bbm', 'Fm', 'Cm', 'Gm', 'Dm', 'Am', 'Em', 'Bm', 'F#m', 'C#m', 'G#m', 'D#m', 'A#m'];
const sharps = 'fcgdaeb', flats = 'beadgcf';
const sharpNames = ['c', 'c#', 'd', 'd#', 'e', 'f', 'f#', 'g', 'g#', 'a', 'a#', 'b'];
const flatNames = ['c', 'db', 'd', 'eb', 'e', 'f', 'gb', 'g', 'ab', 'a', 'bb', 'b'];

export function midiKeyChanges(doc) {
  const changes = [{ tick: 0, sf: 0, minor: false, name: 'C' }];
  for (const track of doc.tracks) for (const event of track.events) {
    const d = event.data; if (event.deleted || d[0] !== 255 || d[1] !== 0x59) continue;
    let index = 2, length = 0, byte, count = 0;
    do { if (index >= d.length || ++count > 4) break; byte = d[index++]; length = length * 128 + (byte & 127); } while (byte & 128);
    if (length !== 2 || index + length !== d.length || d[index + 1] > 1) continue;
    const sf = d[index] >= 128 ? d[index] - 256 : d[index], isMinor = d[index + 1] === 1;
    if (sf < -7 || sf > 7) continue;
    changes.push({ tick: event.tick, sf, minor: isMinor, name: (isMinor ? minor : major)[sf + 7] });
  }
  changes.sort((a, b) => a.tick - b.tick);
  return changes.filter((item, index) => index === changes.length - 1 || changes[index + 1].tick !== item.tick);
}
export function keyAtTick(changes, tick) {
  let low = 0, high = changes.length;
  while (low < high) { const mid = (low + high) >>> 1; if (changes[mid].tick <= tick) low = mid + 1; else high = mid; }
  return changes[Math.max(0, low - 1)];
}
// MIDI does not encode spelling. Use the same sharp/flat convention as the
// score renderer for the source, then spell the adjacent letter in the key.
export function diatonicStaffPitch(changes, midi, tick, direction) {
  if (!Number.isInteger(midi) || midi<0 || midi>127 || ![1,-1].includes(direction)) throw Error('Invalid staff movement.');
  const key=keyAtTick(changes,tick), name=(key.sf<0 ? flatNames : sharpNames)[midi%12];
  const letters='cdefgab', naturals=[0,2,4,5,7,9,11], source=letters.indexOf(name[0]), next=source+direction;
  const letterIndex=(next+7)%7, octave=Math.floor(midi/12)+(next<0?-1:next>=7?1:0);
  const letter=letters[letterIndex], alteration=key.sf>0&&sharps.slice(0,key.sf).includes(letter)?1:key.sf<0&&flats.slice(0,-key.sf).includes(letter)?-1:0;
  return octave*12+naturals[letterIndex]+alteration;
}
export function createAccidentalPlanner(doc) {
  const changes = midiKeyChanges(doc), boundary = createMeasureBoundary(doc), current = new Map();
  let measure = null, key = null;
  return (midi, tick) => {
    const nextKey = keyAtTick(changes, tick), nextMeasure = boundary(tick);
    if (nextKey !== key || nextMeasure !== measure) { current.clear(); key = nextKey; measure = nextMeasure; }
    const name = (key.sf < 0 ? flatNames : sharpNames)[midi % 12], letter = name[0], octave = Math.floor(midi / 12) - 1;
    const desired = name[1] === '#' ? 1 : name[1] === 'b' ? -1 : 0;
    const signature = key.sf > 0 && sharps.slice(0, key.sf).includes(letter) ? 1 : key.sf < 0 && flats.slice(0, -key.sf).includes(letter) ? -1 : 0;
    const identity = `${letter}:${octave}`, previous = current.has(identity) ? current.get(identity) : signature;
    current.set(identity, desired);
    return { key: `${name}/${octave}`, accidental: desired === previous ? null : desired > 0 ? '#' : desired < 0 ? 'b' : 'n' };
  };
}
