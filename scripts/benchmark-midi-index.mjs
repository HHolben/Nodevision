import { performance } from 'node:perf_hooks';
import { parseMidiDocument } from '../ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiDocument.mjs';
import { MidiIntervalIndex } from '../ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiIntervalIndex.mjs';
import { createMidiHistory } from '../ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiHistory.mjs';
const vlq = n => {const a=[n&127]; while((n=Math.floor(n/128)))a.unshift((n&127)|128); return a;};
function fixture(count) {
 const events=[]; for(let i=0;i<count;i++) events.push(...vlq(i?24:0),144,60+(i%12),80,...vlq(24),128,60+(i%12),40);
 events.push(...vlq(1920),255,47,0); const n=events.length;
 return Uint8Array.from([77,84,104,100,0,0,0,6,0,0,0,1,1,224,77,84,114,107,(n>>>24)&255,(n>>>16)&255,(n>>>8)&255,n&255,...events]).buffer;
}
const time = fn => {const t=performance.now(); fn(); return performance.now()-t;};
const average = (count,fn) => time(()=>{for(let i=0;i<count;i++)fn(i);})/count;
for (const size of [100,1000,10000,50000]) {
 const bytes=fixture(size); let doc;
 const parse=time(()=>{doc=parseMidiDocument(bytes)});
 let index; const build=time(()=>{index=new MidiIntervalIndex(); for(const n of doc.notes)index.add(n)});
 const n=doc.notes[Math.floor(size/2)], track=n.track, start=n.on.tick, end=n.off.tick, pitch=n.on.data[1], channel=n.on.data[0]&15;
 const plainNotes=doc.notes.map(x=>({track:x.track,on:{tick:x.on.tick,deleted:!!x.on.deleted,data:Array.from(x.on.data)},off:{tick:x.off.tick,deleted:!!x.off.deleted}}));
 const scan=average(300,()=>plainNotes.filter(x=>x.track===track&&!x.on.deleted&&!x.off.deleted&&(x.on.data[0]&15)===channel&&x.on.data[1]===pitch&&x.on.tick<end&&start<x.off.tick));
 const query=average(3000,()=>index.query(track,channel,pitch,start,end));
 const h=createMidiHistory(doc,200); const p=average(200,i=>h.edit([{note:n,pitch:i%2?pitch:80}]));
 const duration=average(200,i=>h.edit([{note:n,duration:i%2?24:20}]));
 const group=doc.notes.slice(Math.floor(size/2),Math.floor(size/2)+Math.min(10,size));
 const multi=average(50,i=>h.edit(group.map(note=>({note,pitch:i%2?note.on.data[1]-12:note.on.data[1]+12}))));
 const undo=average(50,()=>h.undo()); const redo=average(50,()=>h.redo());
 let insert=0, deletion=0; for(let i=0;i<100;i++){ let ins; insert+=time(()=>{ins=h.insert(n,100,10)}); deletion+=time(()=>h.edit([{note:ins,delete:true}])); } insert/=100; deletion/=100;
 console.log(JSON.stringify({notes:size,parse_ms:+parse.toFixed(3),index_build_ms:+build.toFixed(3),scan_ms:+scan.toFixed(5),query_ms:+query.toFixed(5),pitch_ms:+p.toFixed(5),duration_ms:+duration.toFixed(5),group10_ms:+multi.toFixed(5),undo_ms:+undo.toFixed(5),redo_ms:+redo.toFixed(5),insert_ms:+insert.toFixed(5),delete_ms:+deletion.toFixed(5)}));
}
