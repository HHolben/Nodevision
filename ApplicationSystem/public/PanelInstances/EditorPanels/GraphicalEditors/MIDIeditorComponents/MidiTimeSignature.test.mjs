// Standard meter edits preserve musical events and participate in document history.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createEmptyMidiDocument, parseMidiDocument, serializeMidiDocument } from './MidiDocument.mjs';
import { createMidiHistory } from './MidiHistory.mjs';
import { prepareTimeSignatureChange } from './MidiTimeSignature.mjs';
import { createMultiLayout, measureMarks, measureTickForNumber, signatureChanges } from './MidiMultiLayout.mjs';
import { createInteractiveSystems } from './MidiInteractiveSystems.mjs';
import { createMidiTrackVisibility } from './MidiTrackVisibility.mjs';

const reopen=doc=>parseMidiDocument(serializeMidiDocument(doc));
test('standard meters serialize and restore through undo and redo',()=>{
  for(const [n,d] of [[2,4],[3,4],[4,4],[5,4],[6,8]]) {
    const doc=createEmptyMidiDocument(),history=createMidiHistory(doc);
    history.trackChange(prepareTimeSignatureChange(doc,0,n,d));
    assert.deepEqual(signatureChanges(reopen(doc)).map(s=>[s.tick,s.numerator,s.denominator]),[[0,n,d]]);
    assert.equal(measureTickForNumber(doc,2),doc.division*4*n/d);
    history.undo();assert.deepEqual(signatureChanges(doc).map(s=>[s.numerator,s.denominator]),[[4,4]]);
    history.redo();assert.equal(signatureChanges(reopen(doc))[0].numerator,n);
  }
});
test('equally long simple and compound meters use different grouped widths',()=>{
  const width=(n,d)=>{const doc=createEmptyMidiDocument(),history=createMidiHistory(doc),visibility=createMidiTrackVisibility();history.trackChange(prepareTimeSignatureChange(doc,0,n,d));const timeline=createMultiLayout(doc,visibility,doc.tracks[0],800);assert.ok(Math.abs(timeline.tickForX(timeline.xForTick(288))-288)<1e-8);return [createInteractiveSystems(doc,visibility,doc.tracks[0],800).systems[0].measures[0].width,timeline.xForTick(288)-timeline.xForTick(0)];};
  const simple=width(3,4),compound=width(6,8);assert.notEqual(simple[0],compound[0]);assert.notEqual(simple[1],compound[1]);
});
test('mixed meters remain aligned and do not move notes',()=>{
  const doc=createEmptyMidiDocument(),history=createMidiHistory(doc),track=doc.tracks[0];
  const note=history.insert(null,60,96,null,{track,tick:0,channel:0});
  history.trackChange(prepareTimeSignatureChange(doc,0,3,4));
  const boundary=doc.division*3;history.trackChange(prepareTimeSignatureChange(doc,boundary,6,8));
  assert.deepEqual(measureMarks(reopen(doc),boundary*3).filter(mark=>mark.signature).map(mark=>[mark.tick,mark.signature]),[[0,'3/4'],[boundary,'6/8']]);
  assert.deepEqual([note.on.tick,note.off.tick],[0,96]);
  assert.throws(()=>prepareTimeSignatureChange(doc,0,5,4),/next time signature/);
  assert.throws(()=>prepareTimeSignatureChange(doc,1,4,4),/measure boundary/);
  history.undo();assert.equal(signatureChanges(doc).length,1);history.redo();assert.equal(signatureChanges(doc).length,2);
  assert.deepEqual([note.on.tick,note.off.tick],[0,96]);
  assert.equal(track.endEvent.tick,boundary);
});
