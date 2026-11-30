// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiMultiFixture.mjs
// This module generates an original disposable three-track MIDI composition for multistaff regression and manual acceptance. Its instrument tracks contain distinct rhythms, a silent measure, and persistent clefs without accessing the user's Notebook.
import { parseMidiDocument, serializeMidiDocument } from './MidiDocument.mjs';
import { createMidiHistory } from './MidiHistory.mjs';
const vlq = n => { const out = [n & 127]; while ((n = Math.floor(n / 128))) out.unshift((n & 127) | 128); return out; };
const chunk = bytes => [77,84,114,107,bytes.length >>> 24,bytes.length >>> 16 & 255,bytes.length >>> 8 & 255,bytes.length & 255,...bytes];
function track(name, channel, program, notes, meter = false, endTick = 1536) {
  const events = [{tick:0, data:[255,3,name.length,...new TextEncoder().encode(name)]}, {tick:0,data:[0xc0|channel,program]}];
  if (meter) events.push({tick:0,data:[255,88,4,4,2,24,8]});
  for (const [tick,pitch,duration] of notes) {
    events.push({tick,data:[0x90|channel,pitch,85]},{tick:tick+duration,data:[0x80|channel,pitch,0]});
  }
  events.push({tick:endTick,data:[255,47,0]}); events.sort((a,b)=>a.tick-b.tick);
  let previous=0; const bytes=[];
  for (const event of events) { bytes.push(...vlq(event.tick-previous),...event.data); previous=event.tick; }
  return chunk(bytes);
}
export function createThreeTrackFixture() {
  const violin=[[0,76,48],[48,78,48],[96,79,96],[384,81,48],[432,79,48],[768,76,96],[1152,74,192]];
  const viola=[[0,60,192],[384,62,192],[1152,64,192]];
  const cello=[[0,48,384],[384,43,384],[768,45,384],[1152,48,384]];
  const bytes=Uint8Array.from([77,84,104,100,0,0,0,6,0,1,0,3,0,96,...track('Violin',0,40,violin,true),...track('Viola',1,41,viola),...track('Cello',2,42,cello)]);
  const doc=parseMidiDocument(bytes.buffer), history=createMidiHistory(doc);
  for (const [i,clef] of ['treble','alto','bass'].entries()) history.setClef(doc.tracks[i],clef);
  return serializeMidiDocument(doc);
}

// An eight-measure cello study with silence, a double stop and a bar-crossing sustain.
export function createCelloStudyFixture() {
  const cello = [[0,36,96],[96,43,192],[288,46,48],[336,45,48],[384,48,144],[528,47,48],[672,40,192],
    [1152,38,96],[1248,45,96],[1344,49,192],[1536,36,192],[1536,43,192],[1728,51,96],
    [2304,33,384],[2496,55,24],[2520,55,24],[2544,54,72],[2616,50,24],[2640,48,96],[2640,49,96],[2640,52,96],[2880,36,96]];
  const violin = [[0,67,384],[768,69,384],[1536,71,384],[2304,72,384]];
  const bytes = Uint8Array.from([77,84,104,100,0,0,0,6,0,1,0,2,0,96,
    ...track('Cello study',0,42,cello,true,3072), ...track('Accompaniment',1,40,violin,false,3072)]);
  const doc = parseMidiDocument(bytes.buffer), history = createMidiHistory(doc);
  history.setClef(doc.tracks[0],'bass'); history.setClef(doc.tracks[1],'treble');
  return serializeMidiDocument(doc);
}
