import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseMidiDocument, serializeMidiDocument, editMidiNotes, insertMidiNote } from './MidiDocument.mjs';
const chunk = data => [77,84,114,107, 0,0,(data.length >> 8)&255,data.length&255,...data];
const make = (...tracks) => Uint8Array.from([77,84,104,100,0,0,0,6,0,tracks.length > 1 ? 1 : 0,0,tracks.length,1,224,...tracks.flatMap(chunk)]).buffer;
const track = [0,255,81,3,7,161,32, 0,255,88,4,4,2,24,8, 0,192,5, 0,176,7,100, 0,144,60,75, 0,64,90, 96,128,60,25, 0,64,30, 0,255,81,3,6,26,128, 0,240,3,125,1,247, 0,255,127,2,12,34, 0,255,47,0];
const other = [0,145,67,35, 96,129,67,42, 0,255,47,0];
test('unchanged bytes and complete tracks survive', () => {
 const input = make(track, other), doc = parseMidiDocument(input);
 assert.equal(doc.notes.length, 3); assert.deepEqual(new Uint8Array(serializeMidiDocument(doc)), new Uint8Array(input));
});
test('pitch and deletion preserve other events and tracks', () => {
 const doc = parseMidiDocument(make(track, other)); const originalOther = doc.chunks[1].raw.slice();
 const untouched = doc.tracks[0].events.filter(e => e !== doc.notes[0].on && e !== doc.notes[0].off).map(e => [e.tick, [...e.data]]);
 editMidiNotes(doc, [{note:doc.notes[0], pitch:62}]);
 const reopened = parseMidiDocument(serializeMidiDocument(doc));
 assert.equal(reopened.notes[0].on.data[1], 62); assert.equal(reopened.notes[0].on.data[2],75);
 assert.deepEqual(reopened.chunks[1].raw, originalOther);
 assert.deepEqual(reopened.tracks[0].events.filter(e => e !== reopened.notes[0].on && e !== reopened.notes[0].off).map(e => [e.tick,[...e.data]]), untouched);
 editMidiNotes(doc, [{note:doc.notes[1], delete:true}]); assert.equal(parseMidiDocument(serializeMidiDocument(doc)).notes.length,2);
});
test('duration and insertion retain channel and velocity', () => {
 const doc = parseMidiDocument(make([0,145,60,55, 48,129,60,23, 48,255,47,0]));
 editMidiNotes(doc, [{note:doc.notes[0],duration:24}]);
 insertMidiNote(doc, doc.notes[0], 64, 24);
 const notes = parseMidiDocument(serializeMidiDocument(doc)).notes;
 assert.equal(notes.length,2); assert.equal(notes[1].on.data[0],145); assert.equal(notes[1].on.data[2],55); assert.equal(notes[1].off.data[2],23);
});
test('invalid or unsupported files fail visibly', () => {
 assert.throws(() => parseMidiDocument(make([0,0xf1,0,0,255,47,0])));
 assert.throws(() => parseMidiDocument(new Uint8Array([1,2,3]).buffer));
});

import { createMidiHistory } from './MidiHistory.mjs';
const historyTrack = [0,145,60,55, 48,129,60,23, 0,145,65,66, 48,129,65,24, 96,255,47,0];
const selection = (...notes) => ({ids:notes.map(n => n.id), primary:notes.at(-1)?.id ?? null, anchor:notes[0]?.id ?? null});
test('history restores grouped pitch, duration, deletion and selection exactly', () => {
 const input = make(historyTrack, other), doc = parseMidiDocument(input), h = createMidiHistory(doc);
 const [a,b] = doc.notes, before = selection(a,b), after = selection(a);
 h.edit([{note:a,pitch:61},{note:b,pitch:66}], before);
 h.edit([{note:a,duration:24}], before);
 h.edit([{note:b,delete:true}], before, after);
 assert.deepEqual(h.undo(),before); assert.equal(b.on.deleted,false); assert.equal(b.on.id,b.id);
 h.undo(); assert.equal(a.off.tick,48);
 h.undo(); assert.equal(a.on.data[1],60); assert.deepEqual(new Uint8Array(serializeMidiDocument(doc)), new Uint8Array(input));
 assert.equal(h.dirty,false); h.redo(); h.redo(); assert.deepEqual(h.redo(),after);
 assert.equal(a.on.data[1],61); assert.equal(a.off.tick,24); assert.equal(b.on.deleted,true);
 assert.deepEqual(parseMidiDocument(serializeMidiDocument(doc)).chunks[1].raw, parseMidiDocument(input).chunks[1].raw);
});
test('insertion undo and redo preserve identity and branch history', () => {
 const doc = parseMidiDocument(make(historyTrack)), h = createMidiHistory(doc), a = doc.notes[0], selected = selection(a);
 const inserted = h.insert(a,70,24,selected), id = inserted.id;
 assert.equal(h.undo().primary,a.id); assert.equal(inserted.on.deleted,true);
 assert.equal(h.redo().primary,id); assert.equal(inserted.on.deleted,false); assert.equal(inserted.id,id);
 h.undo(); h.edit([{note:a,pitch:62}],selected); assert.equal(h.canRedo,false);
});
test('rejected grouped operations are atomic and do not add history', () => {
 const doc = parseMidiDocument(make(historyTrack)), h = createMidiHistory(doc), [a,b] = doc.notes;
 const before = new Uint8Array(serializeMidiDocument(doc));
 assert.throws(() => h.edit([{note:a,pitch:62},{note:b,duration:1000}]));
 assert.equal(a.on.data[1],60); assert.equal(h.canUndo,false); assert.deepEqual(new Uint8Array(serializeMidiDocument(doc)),before);
 assert.throws(() => h.edit([{note:a,duration:100},{note:b,pitch:60}]));
 assert.equal(h.revision,0);
});
test('saved revisions, branching and independent documents', () => {
 const doc = parseMidiDocument(make(historyTrack)), another = parseMidiDocument(make(historyTrack));
 const h = createMidiHistory(doc), otherHistory = createMidiHistory(another), n = doc.notes[0];
 h.edit([{note:n,pitch:61}]); const savedRevision = h.revision; const saved = new Uint8Array(serializeMidiDocument(doc)); h.markSaved(savedRevision);
 h.edit([{note:n,pitch:62}]); assert.equal(h.dirty,true); h.undo(); assert.equal(h.dirty,false);
 assert.deepEqual(new Uint8Array(serializeMidiDocument(doc)),saved); h.redo(); assert.equal(h.dirty,true);
 assert.equal(otherHistory.canUndo,false); assert.equal(another.notes[0].on.data[1],60);
 h.undo(); h.undo(); h.edit([{note:n,pitch:63}]); assert.equal(h.dirty,true); assert.equal(h.canRedo,false);
});
test('history rejects stale replay and SMPTE duration changes', () => {
 const data = new Uint8Array(make(historyTrack)); data[12]=0xe7; data[13]=40;
 const doc = parseMidiDocument(data.buffer), h = createMidiHistory(doc), note = doc.notes[0];
 assert.throws(() => h.edit([{note,duration:24}]));
 h.edit([{note,pitch:62}]); note.on.data[1]=63; assert.throws(() => h.undo()); assert.equal(h.canUndo,true);
});

import { resolveMidiSelection } from './MidiSelection.mjs';
test('canonical selection survives view reordering, hiding and restoration', () => {
 const doc = parseMidiDocument(make(historyTrack)), [a,b] = doc.notes;
 const selected = selection(a,b), view = [a,b].map(note => ({note}));
 assert.equal(resolveMidiSelection(selected, view).index,1);
 assert.equal(resolveMidiSelection(selected, view.toReversed()).index,0);
 const hidden = resolveMidiSelection(selection(b), [view[0]]);
 assert.equal(hidden.index,-1); assert.equal(hidden.primary,b.id); assert.equal(hidden.ids.has(b.id),true);
 assert.equal(resolveMidiSelection({ids:[...hidden.ids],primary:hidden.primary,anchor:hidden.anchor}, view).index,1);
});
test('a late save completion records the revision that was actually saved', () => {
 const doc = parseMidiDocument(make(historyTrack)), h = createMidiHistory(doc), note = doc.notes[0];
 h.edit([{note,pitch:61}]); const savedRevision = h.revision;
 h.edit([{note,pitch:62}]); h.markSaved(savedRevision);
 assert.equal(h.dirty,true); h.undo(); assert.equal(h.dirty,false);
});

test('history replay rejects new conflicts atomically', () => {
 const doc = parseMidiDocument(make([0,144,60,70, 48,128,60,20, 0,144,65,70, 48,128,65,20, 96,255,47,0]));
 const [a,b] = doc.notes, h = createMidiHistory(doc);
 h.edit([{note:a,pitch:62}]);
 b.on.tick = 0; b.off.tick = 48; b.on.data[1] = b.off.data[1] = 60;
 assert.throws(() => h.undo(), /conflicts/);
 assert.equal(a.on.data[1],62); assert.equal(h.canUndo,true);
});
test('undo restores pre-existing same-pitch overlap', () => {
 const doc = parseMidiDocument(make([0,144,60,70, 0,144,60,71, 48,128,60,20, 0,128,60,21, 96,255,47,0]));
 const h = createMidiHistory(doc), [a,b] = doc.notes;
 h.edit([{note:a,delete:true}]); h.undo();
 assert.equal(a.on.deleted,false); assert.equal(b.on.deleted,undefined);
});

test('half-open intervals, different pitches, channels and tracks', () => {
 const doc = parseMidiDocument(make([0,144,60,70,48,128,60,20,0,144,60,70,48,128,60,20,96,255,47,0],other));
 const [a,b,c]=doc.notes, q=(note,pitch,start,end)=>doc.noteIndex.query(note.track,note.on.data[0]&15,pitch,start,end).map(n=>n.id);
 assert.deepEqual(q(a,60,48,96),[b.id]); assert.deepEqual(q(a,60,0,48),[a.id]);
 assert.deepEqual(q(a,61,0,48),[]); assert.deepEqual(q(c,60,0,96),[]);
 assert.doesNotThrow(()=>editMidiNotes(doc,[{note:b,pitch:61}]));
});
test('simultaneous pitch swaps use the complete proposed group', () => {
 const doc=parseMidiDocument(make(track)), [a,b]=doc.notes, h=createMidiHistory(doc);
 h.edit([{note:a,pitch:64},{note:b,pitch:60}]);
 assert.equal(a.on.data[1],64); assert.equal(b.on.data[1],60);
 h.undo(); assert.equal(a.on.data[1],60); h.redo(); assert.equal(b.on.data[1],60);
 assert.throws(()=>h.edit([{note:a,pitch:62},{note:b,pitch:62}]));
 assert.equal(a.on.data[1],64); assert.equal(b.on.data[1],60);
});
test('indexed queries match reference after deterministic edit, undo and redo sequences', () => {
 const doc=parseMidiDocument(make(historyTrack,other)), h=createMidiHistory(doc);
 let seed=123456; const random=n=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed%n;};
 const verify=()=>{for(let i=0;i<30;i++){
   const n=doc.notes[random(doc.notes.length)], channel=random(2), pitch=58+random(15), start=random(180), end=start+1+random(70);
   const expected=doc.notes.filter(x=>x.track===n.track&&!x.on.deleted&&!x.off.deleted&&(x.on.data[0]&15)===channel&&x.on.data[1]===pitch&&x.on.tick<x.off.tick&&x.on.tick<end&&start<x.off.tick).map(x=>x.id).sort((a,b)=>a-b);
   const actual=doc.noteIndex.query(n.track,channel,pitch,start,end).map(x=>x.id).sort((a,b)=>a-b);
   assert.deepEqual(actual,expected);
 }};
 for(let step=0;step<250;step++){
   const n=doc.notes[random(doc.notes.length)], action=random(5);
   try { if(action===0&&h.canUndo)h.undo(); else if(action===1&&h.canRedo)h.redo(); else if(action===2&&!n.on.deleted)h.edit([{note:n,pitch:58+random(15)}]); else if(action===3&&!n.on.deleted)h.edit([{note:n,duration:1+random(70)}]); else if(action===4&&!n.on.deleted)h.insert(n,58+random(15),1+random(30)); } catch(err) { assert.match(err.message,/overlap|extend|conflicts/i); }
   verify();
 }
});

import { MidiIntervalIndex } from './MidiIntervalIndex.mjs';
test('interval tree matches brute force under randomized insertion and removal', () => {
 let seed=8293; const random=n=>{seed=(Math.imul(seed,1103515245)+12345)>>>0;return seed%n;};
 const tracks=[{},{}], index=new MidiIntervalIndex(), notes=[];
 for(let id=1;id<=800;id++){
   const start=random(3000), note={id,track:tracks[random(2)],on:{tick:start,data:[144+random(3),60+random(8),70]},off:{tick:start+random(150),data:[128,60,0]}};
   notes.push(note); index.add(note);
 }
 for(let step=0;step<500;step++){
   const changed=notes[random(notes.length)]; index.remove(changed);
   changed.on.tick=random(3000); changed.off.tick=changed.on.tick+random(150); changed.on.data[1]=60+random(8); index.add(changed);
   const track=tracks[random(2)], channel=random(3), pitch=60+random(8), start=random(3000), end=start+1+random(200);
   const expected=notes.filter(n=>n.track===track&&(n.on.data[0]&15)===channel&&n.on.data[1]===pitch&&n.on.tick<n.off.tick&&n.on.tick<end&&start<n.off.tick).map(n=>n.id).sort((a,b)=>a-b);
   const actual=index.query(track,channel,pitch,start,end).map(n=>n.id).sort((a,b)=>a-b);
   assert.deepEqual(actual,expected);
 }
});
test('same-pitch simultaneous notes on different channels remain independent', () => {
 const doc=parseMidiDocument(make([0,144,60,70,0,145,60,80,48,128,60,20,0,129,60,30,96,255,47,0]));
 const [a,b]=doc.notes;
 assert.doesNotThrow(()=>editMidiNotes(doc,[{note:a,duration:24}]));
 assert.deepEqual(doc.noteIndex.query(a.track,0,60,0,48).map(x=>x.id),[a.id]);
 assert.deepEqual(doc.noteIndex.query(b.track,1,60,0,48).map(x=>x.id),[b.id]);
});
test('ordered index supports ranges, identities, edits and history', () => {
 const data=[]; for(let i=0;i<240;i++)data.push(i?1:0,144,48+i%24,70,1,128,48+i%24,30);data.push(1,255,47,0);
 // Test helper supports track lengths up to 65535 bytes.
 const doc=parseMidiDocument(make(data)), track=doc.tracks[0], order=doc.noteOrder;
 const expected=()=>doc.notes.filter(n=>!n.on.deleted&&!n.off.deleted).sort((a,b)=>a.on.tick-b.on.tick||a.on.order-b.on.order);
 const check=()=>{const all=expected();assert.equal(order.count(track),all.length); for(const at of [0,128,all.length-1]){if(at<0||at>=all.length)continue;assert.equal(order.range(track,at,1)[0],all[at]);assert.equal(order.rank(all[at]),at);assert.equal(order.byId(all[at].id),all[at]);}};
 check();const h=createMidiHistory(doc), target=order.range(track,150,1)[0];h.edit([{note:target,pitch:79}]);check();h.edit([{note:target,delete:true}]);check();h.undo();check();h.redo();check();h.undo();
 target.on.tick=1;check();target.on.tick=302;check();
});
test('ordered index follows insertion and deletion undo without reusing note identity', () => {
 const doc=parseMidiDocument(make(historyTrack)), h=createMidiHistory(doc), track=doc.tracks[0], first=doc.notes[0];
 const inserted=h.insert(first,70,10); assert.equal(doc.noteOrder.rank(inserted),2);
 assert.equal(doc.noteOrder.range(track,2,1)[0],inserted); h.undo(); assert.equal(doc.noteOrder.rank(inserted),-1);
 h.redo(); assert.equal(doc.noteOrder.range(track,2,1)[0].id,inserted.id);
});
test('ordered and interval indexes stay consistent through mixed structural history', () => {
 const data=[];for(let i=0;i<300;i++)data.push(i?2:0,144,48+i%24,70,1,128,48+i%24,30);data.push(96,255,47,0);
 const doc=parseMidiDocument(make(data)),track=doc.tracks[0],history=createMidiHistory(doc,500);let seed=2819;
 const random=n=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed%n};
 for(let step=0;step<350;step++){
  const all=doc.noteOrder.range(track,0,doc.noteOrder.count(track));const note=all[random(all.length)];
  try {switch(random(5)){case 0:history.insert(note,108,1);break;case 1:if(all.length>1)history.edit([{note,delete:true}]);break;case 2:history.edit([{note,pitch:50+random(24)}]);break;case 3:history.undo();break;case 4:history.redo();break;}}catch(err){assert.match(err.message,/overlap|extend|conflicts/i)}
  const expected=doc.notes.filter(n=>n.track===track&&!n.on.deleted&&!n.off.deleted).sort((a,b)=>a.on.tick-b.on.tick||a.on.order-b.on.order);
  const actual=doc.noteOrder.range(track,0,doc.noteOrder.count(track));assert.deepEqual(actual,expected);
  for(let i=0;i<4;i++){const item=expected[random(expected.length)];assert.equal(doc.noteOrder.rank(item),expected.indexOf(item));assert.ok(doc.noteIndex.query(track,item.on.data[0]&15,item.on.data[1],item.on.tick,item.off.tick).includes(item));}
 }
});

import { structuralReplaySplices } from './MidiStructuralReplay.mjs';
test('noncontiguous grouped deletion replay yields ordered score splices', () => {
 const doc=parseMidiDocument(make([0,144,60,70,10,128,60,20,0,144,61,70,10,128,61,20,0,144,62,70,10,128,62,20,0,144,63,70,10,128,63,20,0,144,64,70,10,128,64,20,100,255,47,0])),h=createMidiHistory(doc),track=doc.tracks[0];
 const source=doc.noteOrder.range(track,0,5), selected=[source[0],source[2],source[3]];
 h.edit(selected.map(note=>({note,delete:true})));let view=source.slice();view.splice(2,2);view.splice(0,1);
 h.undo();let splices=structuralReplaySplices(h.lastReplay,doc.noteOrder,track);
 for(const s of splices)view.splice(s.at,s.removed,...s.inserted);assert.deepEqual(view,source);
 h.redo();splices=structuralReplaySplices(h.lastReplay,doc.noteOrder,track);
 for(const s of splices)view.splice(s.at,s.removed,...s.inserted);assert.deepEqual(view,[source[1],source[4]]);
});

test('contiguous grouped replay produces a single score splice', () => {
 const doc=parseMidiDocument(make([0,144,60,70,10,128,60,20,0,144,61,70,10,128,61,20,0,144,62,70,10,128,62,20,0,144,63,70,10,128,63,20,100,255,47,0])),h=createMidiHistory(doc),track=doc.tracks[0];
 const source=doc.noteOrder.range(track,0,4),selected=source.slice(1,3);h.edit(selected.map(note=>({note,delete:true})));
 h.undo();let spans=structuralReplaySplices(h.lastReplay,doc.noteOrder,track);assert.equal(spans.length,1);assert.equal(spans[0].at,1);assert.deepEqual(spans[0].inserted,selected);
 h.redo();spans=structuralReplaySplices(h.lastReplay,doc.noteOrder,track);assert.equal(spans.length,1);assert.equal(spans[0].at,1);assert.equal(spans[0].removed,2);
});
test('mixed grouped structural splices retain canonical order and reference layout', async () => {
 const {createScoreLayout,updateScoreLayoutStructure}=await import('./MidiScoreLayout.mjs');
 const data=[];for(let i=0;i<250;i++)data.push(i?2:0,144,48+i%24,70,1,128,48+i%24,30);data.push(96,255,47,0);
 const doc=parseMidiDocument(make(data)),track=doc.tracks[0],history=createMidiHistory(doc,500);
 let view=doc.noteOrder.range(track,0,250).map(note=>({note,duration:'q'}));const layout=createScoreLayout(view,250);
 let seed=8274;const random=n=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed%n};
 const apply=splices=>{for(const s of splices){const inserted=s.inserted.map(note=>({note,duration:'q'}));view.splice(s.at,s.removed,...inserted);updateScoreLayoutStructure(layout,view,250,s.at,s.removed,inserted.length);}};
 const verify=()=>{assert.deepEqual(view.map(x=>x.note.id),doc.noteOrder.range(track,0,doc.noteOrder.count(track)).map(n=>n.id));assert.deepEqual(layout,createScoreLayout(view,250));};
 for(let step=0;step<100;step++){
  const chosen=[...new Set(Array.from({length:5},()=>random(view.length)))].sort((a,b)=>a-b);const selected=chosen.map(i=>view[i].note);
  history.edit(selected.map(note=>({note,delete:true})));const runs=[];
  for(const index of chosen){const last=runs.at(-1);if(last&&last.at+last.removed===index)last.removed++;else runs.push({at:index,removed:1,inserted:[]});}
  apply(runs.reverse());verify();history.undo();apply(structuralReplaySplices(history.lastReplay,doc.noteOrder,track));verify();
  history.redo();apply(structuralReplaySplices(history.lastReplay,doc.noteOrder,track));verify();history.undo();apply(structuralReplaySplices(history.lastReplay,doc.noteOrder,track));verify();
 }
});
