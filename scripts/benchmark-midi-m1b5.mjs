// Nodevision/scripts/benchmark-midi-m1b5.mjs
// This benchmark measures visible written-note grouping and rest generation using a synthetic large MIDI document.
import { performance } from 'node:perf_hooks';
import { writtenGroups } from '../ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiWrittenNotes.mjs';
import { silenceSegments } from '../ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiRhythm.mjs';
const track={events:[]}, notes=[];
for(let i=0;i<25000;i++) {
  const on={tick:i*24,data:[144,60+i%12,80]}, off={tick:i*24+12,data:[128,60+i%12,0]};
  track.events.push(on,off); notes.push({id:i+1,track,on,off});
}
const doc={division:96,tracks:[track],notes};
for(let i=0;i<3;i++) {
  const start=performance.now(), visible=notes.filter(n=>n.on.tick<12000&&n.off.tick>=10000);
  const groups=writtenGroups(doc,visible), middle=performance.now(), rests=silenceSegments(doc,track,10000,12000), end=performance.now();
  console.log(JSON.stringify({totalNotes:notes.length,visible:visible.length,groups:groups.length,rests:rests.length,writtenMs:+(middle-start).toFixed(2),restsMs:+(end-middle).toFixed(2)}));
}
