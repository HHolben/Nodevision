// Nodevision/scripts/midi-m22-fixtures.mjs
// This module creates disposable, deterministic long-score fixtures with chords, silence, lyrics and tracks of different lengths for MIDI scalability evaluation.
import { parseMidiDocument, serializeMidiDocument } from '../ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiDocument.mjs';
import { createMidiHistory } from '../ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiHistory.mjs';
import { prepareRestChange } from '../ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiRests.mjs';
import { lyricsForTrack } from '../ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiLyrics.mjs';
const vlq = value => { const bytes = [value & 127]; while ((value = Math.floor(value / 128))) bytes.unshift((value & 127) | 128); return bytes; };
const u32 = n => [n >>> 24, n >>> 16 & 255, n >>> 8 & 255, n & 255];
export function longScoreFixture(measures, trackCount = 1) {
  const chunks = [], division = 96;
  for (let track = 0; track < trackCount; track++) {
    const events = [{ tick: 0, data: [0xc0 | track, 40 + track] }];
    if (!track) events.push({ tick: 0, data: [255, 88, 4, 4, 2, 24, 8] }, { tick: 0, data: [255, 89, 2, 1, 0] });
    if (!track && measures >= 32) {
      const change = 16 * 4 * division;
      events.push({ tick: change, data: [255, 88, 4, 3, 2, 24, 8] },
        { tick: change + 12 * division, data: [255, 88, 4, 5, 2, 24, 8] },
        { tick: change + 12 * division, data: [255, 89, 2, 255, 0] },
        { tick: change + 32 * division, data: [255, 88, 4, 4, 2, 24, 8] },
        { tick: change + 32 * division, data: [255, 89, 2, 0, 0] });
    }
    const trackMeasures = Math.max(1, measures - track * Math.floor(measures / 8));
    for (let measure = 0; measure < trackMeasures; measure++) {
      if (measure % 11 === 7) continue;
      for (let beat = 0; beat < 4; beat++) {
        const tick = (measure * 4 + beat) * division, pitch = 48 + track * 7 + (measure + beat) % 12;
        const duration = beat % 2 ? 48 : 96;
        events.push({ tick, data: [0x90 | track, pitch, 90] }, { tick: tick + duration, data: [0x80 | track, pitch, 0] });
        if (beat === 0 && measure % 5 === 0) events.push({ tick, data: [0x90 | track, pitch + 4, 80] }, { tick: tick + duration, data: [0x80 | track, pitch + 4, 0] });
      }
      if (measure % 16 === 0) events.push({ tick: measure * 4 * division, data: [255, 5, 2, 108, 97] });
    }
    events.push({ tick: trackMeasures * 4 * division, data: [255, 47, 0] });
    events.sort((a, b) => a.tick - b.tick);
    const bytes = []; let previous = 0;
    for (const event of events) { bytes.push(...vlq(event.tick - previous), ...event.data); previous = event.tick; }
    chunks.push([77, 84, 114, 107, ...u32(bytes.length)]); chunks.push(bytes);
  }
  const header = [77, 84, 104, 100, 0, 0, 0, 6, 0, trackCount === 1 ? 0 : 1, 0, trackCount, 0, division];
  const length = header.length + chunks.reduce((sum, chunk) => sum + chunk.length, 0), bytes = new Uint8Array(length);
  bytes.set(header); let offset = header.length;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
  const doc = parseMidiDocument(bytes.buffer), history = createMidiHistory(doc);
  for (const [index, track] of doc.tracks.entries()) history.setClef(track, ['treble', 'alto', 'bass'][index % 3]);
  if (measures >= 8) history.trackChange(prepareRestChange(doc, [{ track: doc.tracks[0], tick: 7 * 4 * division, duration: 'w' }]));
  const lyric = lyricsForTrack(doc.tracks[0])[0];
  if (lyric) history.setMelisma(doc.tracks[0], lyric.event, 2 * division);
  return serializeMidiDocument(doc);
}
