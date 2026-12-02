// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiInsertionCursor.test.mjs
// These tests verify canonical MIDI insertion boundaries, deletion, and history replay across tracks and channels. They cover exact timing and reject ambiguous boundaries without rewriting unrelated events.
import test from 'node:test';
import assert from 'node:assert/strict';
import {parseMidiDocument, serializeMidiDocument} from './MidiDocument.mjs';
import {createMidiHistory} from './MidiHistory.mjs';
import {insertionBoundary, resolveInsertionBoundary, cursorInsertion} from './MidiInsertionCursor.mjs';
const vlq=n=>{const a=[n&127];while(n>>=7)a.unshift((n&127)|128);return a;};
const chunk=a=>[77,84,114,107,a.length>>>24,a.length>>>16&255,a.length>>>8&255,a.length&255,...a];
const make=(division=96)=>parseMidiDocument(Uint8Array.from([77,84,104,100,0,0,0,6,0,1,0,2,division>>8,division&255,...chunk([0,255,81,3,7,161,32,0,199,4,0,183,7,100,0,151,60,90,...vlq(96),135,60,20,0,151,62,80,...vlq(96),135,62,20,...vlq(96),151,64,70,...vlq(96),135,64,20,...vlq(768),255,47,0]),...chunk([0,145,72,55,96,129,72,20,0,240,3,125,1,247,0,255,47,0])]).buffer);
test('boundaries use canonical identities, exact ticks and deterministic order without changing bytes',()=>{
 const d=make(),track=d.tracks[0],bytes=new Uint8Array(serializeMidiDocument(d));
 for(let rank=0;rank<=3;rank++){const c=insertionBoundary(d,track,rank);assert.equal(resolveInsertionBoundary(d,c).rank,rank);assert.equal(c.channel,7);assert.equal(c.tick,[0,96,192,384][rank]);}
 assert.deepEqual(new Uint8Array(serializeMidiDocument(d)),bytes);
});
test('non-ripple deletion and cursor history preserve all surviving ticks and other-track bytes',()=>{
 const d=make(),h=createMidiHistory(d),track=d.tracks[0],notes=d.noteOrder.range(track,0,3),other=d.chunks[1].raw.slice();
 let c=insertionBoundary(d,track,3);const before={ids:[],cursor:c};
 const after={ids:[],cursor:{...c,leftId:notes[1].id,rightId:null,tick:notes[1].off.tick}};
 h.edit([{note:notes[2],delete:true}],before,after);
 assert.equal(resolveInsertionBoundary(d,after.cursor).rank,2);
 assert.equal(h.undo().cursor.leftId,notes[2].id);assert.equal(h.redo().cursor.leftId,notes[1].id);
 const reopened=parseMidiDocument(serializeMidiDocument(d));assert.deepEqual(reopened.chunks[1].raw,other);
 assert.deepEqual(reopened.notes.filter(n=>n.track===reopened.tracks[0]).map(n=>[n.on.tick,n.off.tick]),[[0,96],[96,192]]);
});
test('insertion respects explicit tick, channel, PPQN duration, cursor undo and surviving events',()=>{
 const d=make(),h=createMidiHistory(d),track=d.tracks[0],other=d.chunks[1].raw.slice(),c=insertionBoundary(d,track,2),{reference,location}=cursorInsertion(d,c);
 const n=h.insert(reference,70,d.division*2,{ids:[],cursor:c},location,n=>({ids:[],cursor:insertionBoundary(d,track,d.noteOrder.rank(n)+1)}));
 assert.equal(n.on.tick,192);assert.equal(n.off.tick,384);assert.equal(n.on.data[0],151);
 assert.equal(h.undo().cursor.leftId,c.leftId);assert.equal(h.redo().cursor.leftId,n.id);
 assert.deepEqual(parseMidiDocument(serializeMidiDocument(d)).chunks[1].raw,other);
});
test('deleting the last note retains explicit track and channel rather than choosing another track',()=>{
 const d=make(),h=createMidiHistory(d),track=d.tracks[0],notes=d.noteOrder.range(track,0,3);
 h.edit(notes.map(note=>({note,delete:true})));
 const cursor=insertionBoundary(d,track,0,7),{reference,location}=cursorInsertion(d,cursor);
 const n=h.insert(reference,65,96,null,location);assert.equal(n.track,track);assert.equal(n.on.data[0],151);assert.equal(d.noteOrder.count(d.tracks[1]),1);
});
test('overlapping boundaries are rejected, adjacent channels are accepted, and SMPTE insertion stays unavailable',()=>{
 const d=make(),track=d.tracks[0],notes=d.noteOrder.range(track,0,3);
 notes[0].off.tick=120;assert.throws(()=>cursorInsertion(d,insertionBoundary(d,track,1)),/overlapping/);
 notes[0].off.tick=96;notes[1].on.data[0]=152;assert.equal(cursorInsertion(d,insertionBoundary(d,track,1)).location.channel,7);
 const smpte=make(0xe728);assert.throws(()=>createMidiHistory(smpte).insert(smpte.notes[0],70,96),/SMPTE/);
});
