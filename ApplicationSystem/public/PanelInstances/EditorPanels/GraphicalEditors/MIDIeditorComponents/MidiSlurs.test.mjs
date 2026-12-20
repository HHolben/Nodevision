// Slurs survive serialization, history, endpoint edits, and insertion of time.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseMidiDocument, serializeMidiDocument } from './MidiDocument.mjs';
import { createMidiHistory } from './MidiHistory.mjs';
import { prepareSlurChange, slursForTrack } from './MidiSlurs.mjs';
import { prepareSequentialInsert } from './MidiSequentialInsert.mjs';

const chunk=events=>[77,84,114,107,0,0,0,events.length,...events];
const fixture=()=>parseMidiDocument(Uint8Array.from([77,84,104,100,0,0,0,6,0,0,0,1,0,96,
  ...chunk([0,144,60,90,96,128,60,0,96,144,64,90,96,128,64,0,0,255,47,0])]).buffer);
const reopen=doc=>parseMidiDocument(serializeMidiDocument(doc));
const slurs=doc=>slursForTrack(doc,doc.tracks[0]);

test('slurs toggle and survive serialization, undo and redo',()=>{
  const doc=fixture(), history=createMidiHistory(doc), notes=doc.notes;
  history.trackChange(prepareSlurChange(doc,notes));
  assert.equal(slurs(doc).length,1);
  assert.deepEqual(slurs(reopen(doc)).map(s=>[s.start.on.data[1],s.end.on.data[1]]),[[60,64]]);
  history.undo(); assert.equal(slurs(doc).length,0);
  history.redo(); assert.equal(slurs(doc).length,1);
  history.trackChange(prepareSlurChange(doc,notes)); assert.equal(slurs(doc).length,0);
  history.undo(); assert.equal(slurs(doc).length,1);
});

test('endpoint changes and deletion update the slur atomically',()=>{
  const doc=fixture(), history=createMidiHistory(doc), [first,last]=doc.notes;
  history.trackChange(prepareSlurChange(doc,[first,last]));
  history.edit([{note:first,pitch:61},{note:last,tick:144}]);
  assert.deepEqual(slurs(reopen(doc)).map(s=>[s.start.on.data[1],s.end.on.tick]),[[61,144]]);
  assert.throws(()=>history.edit([{note:first,tick:250}]),/past the other endpoint/);
  assert.equal(first.on.tick,0);
  history.undo(); assert.deepEqual(slurs(doc).map(s=>[s.start.on.data[1],s.end.on.tick]),[[60,192]]);
  history.redo(); history.edit([{note:last,delete:true}]); assert.equal(slurs(doc).length,0);
  history.undo(); assert.equal(slurs(doc).length,1);
});

test('inserting time shifts a crossing slur endpoint and replays correctly',()=>{
  const doc=fixture(),history=createMidiHistory(doc),track=doc.tracks[0];
  history.trackChange(prepareSlurChange(doc,doc.notes));
  history.trackChange(prepareSequentialInsert(doc,track,{tick:96,duration:48,pitch:67}));
  assert.equal(slurs(reopen(doc))[0].end.on.tick,240);
  history.undo(); assert.equal(slurs(doc)[0].end.on.tick,192);
  history.redo(); assert.equal(slurs(doc)[0].end.on.tick,240);
});

test('invalid selections do not change the document',()=>{
  const doc=fixture(),before=Array.from(new Uint8Array(serializeMidiDocument(doc)));
  assert.throws(()=>prepareSlurChange(doc,[doc.notes[0]]),/exactly two/);
  assert.throws(()=>prepareSlurChange(doc,[doc.notes[0],doc.notes[0]]),/different times/);
  assert.deepEqual(Array.from(new Uint8Array(serializeMidiDocument(doc))),before);
});
