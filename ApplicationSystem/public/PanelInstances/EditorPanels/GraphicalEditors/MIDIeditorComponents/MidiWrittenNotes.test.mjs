// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiWrittenNotes.test.mjs
// These tests verify written chord and tie derivation and real VexFlow rendering without changing source MIDI events.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createCelloStudyFixture } from './MidiMultiFixture.mjs';
import { parseMidiDocument, serializeMidiDocument } from './MidiDocument.mjs';
import { createMidiHistory } from './MidiHistory.mjs';
import { silenceSegments } from './MidiRhythm.mjs';
import { writtenGroups, writtenSegments } from './MidiWrittenNotes.mjs';
import { renderWrittenNotes } from './MidiWrittenRenderer.mjs';
import { midiToVexKey } from './MidiEditorHelpers.mjs';
import { VexFlow as VF } from '/lib/vexflow/build/esm/entry/vexflow.js';

test('exceptionally long sustains report the engraving guard instead of truncating', () => {
 const doc={division:96,tracks:[]}, note={on:{tick:0},off:{tick:384*6000}};
 assert.throws(()=>writtenSegments(doc,note),/too many notation segments/);
 const partial=writtenGroups(doc,[note],{start:384*5000,end:384*5001});
 assert.equal(partial.length,1);
 assert.equal(partial[0][0].tick,384*5000);
 assert.equal(partial[0][0].tieBefore,true); assert.equal(partial[0][0].tieAfter,true);
});
test('an oversized silence interval reports its measure guard', () => {
 const doc=parseMidiDocument(createCelloStudyFixture());
 assert.throws(()=>silenceSegments(doc,doc.tracks[0],0,doc.division*4*10001),/too many measures/);
});

test('written segments tie a sustained event across bars and group only equal durations', () => {
 const doc=parseMidiDocument(createCelloStudyFixture()), track=doc.tracks[0], before=new Uint8Array(serializeMidiDocument(doc));
 const note=doc.notes.find(n=>n.track===track && n.on.tick===672), segments=writtenSegments(doc,note);
 assert.deepEqual(segments.map(s=>[s.tick,s.end,s.duration]),[[672,768,'q'],[768,864,'q']]);
 assert.equal(segments[0].tieAfter,true); assert.equal(segments[1].tieBefore,true);
 const repeated=doc.notes.filter(n=>n.track===track && n.on.data[1]===55); assert.equal(repeated.length,2);
 assert.ok(repeated.every(n=>writtenSegments(doc,n).every(s=>!s.tieBefore && !s.tieAfter)));
 const groups=writtenGroups(doc,doc.notes.filter(n=>n.track===track));
 assert.equal(groups.find(g=>g[0].tick===2640).length,3);
 const mixed=writtenGroups(doc,[{...note,on:{...note.on,tick:0},off:{...note.off,tick:96}},{...note,on:{...note.on,tick:0,data:[144,64,90]},off:{...note.off,tick:192}}]);
 assert.equal(mixed.filter(group=>group[0].tick===0).length,2);
 const empty=silenceSegments(doc,track,1920,2304).find(item=>item.wholeMeasure); assert.equal(empty.tick,1920); assert.equal(empty.displayTick,2112);
 assert.equal(track.endEvent.tick,3072); assert.ok(doc.notes.filter(n=>n.track===track).every(n=>n.off.tick<=2976));
 assert.deepEqual(new Uint8Array(serializeMidiDocument(doc)),before);
 const history=createMidiHistory(doc); history.edit([{note,delete:true}]); assert.equal(note.on.deleted,true); history.undo(); assert.equal(note.on.deleted,false);
});

test('production written renderer draws a shared VexFlow chord and maps each head to its MIDI note', () => {
 const old=globalThis.document, oldWarn=console.warn;
 const domGroup={setAttribute(){},appendChild(){},style:{},classList:{add(){}}};
 const ctx=new Proxy({}, {get(_,key) { if(key==='measureText') return ()=>({width:10,actualBoundingBoxAscent:8,actualBoundingBoxDescent:2,fontBoundingBoxAscent:8,fontBoundingBoxDescent:2}); if(key==='openGroup') return ()=>domGroup; if(key==='getFont') return ()=>({family:'Arial',size:10,weight:'normal',style:'normal'}); return ()=>ctx; }});
 globalThis.document={getElementById:()=>domGroup,createElement:()=>({getContext:()=>({measureText:()=>({width:10,actualBoundingBoxAscent:8,actualBoundingBoxDescent:2,fontBoundingBoxAscent:8,fontBoundingBoxDescent:2})})})}; console.warn=()=>{};
 try {
  const doc=parseMidiDocument(createCelloStudyFixture()), track=doc.tracks[0], currentNotesData=doc.noteOrder.range(track,0,doc.noteOrder.count(track)).map(note=>({note,midi:note.on.data[1],duration:'q'}));
  const state={scoreTrack:track,currentNotesData,renderedNoteHitBoxes:[],renderedNoteVisuals:[],renderedNotes:[],renderedNoteBoxes:[],renderedNoteXs:[]};
  const stave=new VF.Stave(10,35,2000).setContext(ctx); const layout={renderLeft:2600,renderRight:2800,tickForX:x=>x,xForTick:x=>x};
  const make=(entry,index,clef)=>new VF.StaveNote({clef,keys:[midiToVexKey(entry.midi)],duration:entry.duration.replace('d','')});
  const indices=renderWrittenNotes({doc,staff:{track,clef:'bass'},state,layout,stave,ctx,vf:VF,makeVexNote:make,notationDuration:()=> 'q'});
  const chord=doc.notes.filter(n=>n.track===track && n.on.tick===2640), ranks=chord.map(n=>doc.noteOrder.rank(n));
  assert.equal(chord.length,3); assert.ok(ranks.every(rank=>indices.includes(rank) && state.renderedNoteBoxes[rank]));
  assert.equal(new Set(ranks.map(rank=>state.renderedNotes[rank])).size,3);
  assert.ok(new Set(ranks.map(rank=>state.renderedNoteBoxes[rank].y)).size>=2);
  state.renderedNoteHitBoxes=[]; state.renderedNoteVisuals=[]; state.renderedNotes=[]; state.renderedNoteBoxes=[]; state.renderedNoteXs=[];
  const crossing=doc.notes.find(n=>n.track===track && n.on.tick===672), rank=doc.noteOrder.rank(crossing);
  const across={renderLeft:700,renderRight:900,tickForX:x=>x,xForTick:x=>x};
  renderWrittenNotes({doc,staff:{track,clef:'bass'},state,layout:across,stave,ctx,vf:VF,makeVexNote:make,notationDuration:()=> 'q'});
  assert.equal(state.renderedNoteHitBoxes.filter(item=>item.index===rank).length,2);
  assert.equal(state.renderedNoteVisuals[rank].length,2);
  assert.equal(crossing.on.tick,672); assert.equal(crossing.off.tick,864);

 } finally {globalThis.document=old;console.warn=oldWarn;}
});
