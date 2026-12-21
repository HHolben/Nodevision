import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createEmptyMidiDocument,parseMidiDocument,serializeMidiDocument} from './MidiDocument.mjs';
import {createMidiHistory} from './MidiHistory.mjs';
import {prepareTimeSignatureChange} from './MidiTimeSignature.mjs';
import {createMidiPlaybackTimeline} from './MidiPlaybackTimeline.mjs';
import {beatQuarterUnits,customDurationTicks,midiTimingAt,prepareTempoChange,quantizeHeldDuration,splitCustomDuration} from './MidiTempo.mjs';
import {prepareSequentialInsert} from './MidiSequentialInsert.mjs';
import {liveRests} from './MidiRests.mjs';
import {writtenSegments} from './MidiWrittenNotes.mjs';
import {planMidiErase} from './MidiErase.mjs';

test('tempo and meter are explicit, editable, undoable and survive serialization',()=>{
 const doc=createEmptyMidiDocument(),history=createMidiHistory(doc),track=doc.tracks[0];
 assert.match(midiTimingAt(doc,0).reason,/tempo and time signature/);
 history.trackChange(prepareTimeSignatureChange(doc,0,6,8));history.trackChange(prepareTempoChange(doc,0,120));
 assert.equal(midiTimingAt(doc,0).tempo,120);assert.equal(beatQuarterUnits(midiTimingAt(doc,0).meter),1.5);
 const note=history.insert(null,60,doc.division,null,{track,tick:0,channel:0});
 const before=[note.on.tick,note.off.tick];history.trackChange(prepareTempoChange(doc,doc.division,60));
 const timeline=createMidiPlaybackTimeline(doc);assert.equal(timeline.secondsAt(doc.division),.5);assert.equal(timeline.secondsAt(doc.division*2),1.5);
 assert.deepEqual([note.on.tick,note.off.tick],before);history.undo();assert.equal(midiTimingAt(doc,doc.division).tempo,120);history.redo();
 const saved=parseMidiDocument(serializeMidiDocument(doc));assert.equal(midiTimingAt(saved,doc.division).tempo,60);assert.deepEqual(midiTimingAt(saved,0).meter,{numerator:6,denominator:8});
});
test('cached caret timing follows history revisions and undo',()=>{
 const doc=createEmptyMidiDocument(),history=createMidiHistory(doc);
 assert.equal(midiTimingAt(doc,0,history.revision).tempo,null);history.trackChange(prepareTempoChange(doc,0,120));assert.equal(midiTimingAt(doc,0,history.revision).tempo,120);
 history.trackChange(prepareTempoChange(doc,0,60));assert.equal(midiTimingAt(doc,0,history.revision).tempo,60);history.undo();assert.equal(midiTimingAt(doc,0,history.revision).tempo,120);
});
test('custom beats and timed quantization retain exact ticks and deterministic boundaries',()=>{
 const doc=createEmptyMidiDocument(),division=doc.division;
 assert.equal(customDurationTicks(1.25,doc,{numerator:4,denominator:4}),Math.round(division*1.25));
 assert.equal(customDurationTicks(1.25,doc,{numerator:6,denominator:8}),Math.round(division*1.875));
 assert.throws(()=>customDurationTicks(0,doc,null),/positive/);assert.throws(()=>customDurationTicks('Infinity',doc,null),/positive/);
 for(const [ms,value] of [[125,'16'],[250,'8'],[375,'8d'],[500,'q'],[750,'qd'],[1000,'h'],[2000,'w']])assert.equal(quantizeHeldDuration(ms,120,division),value);
 assert.equal(quantizeHeldDuration(187.5,120,division),'16d');
 assert.equal(quantizeHeldDuration(218.75,120,division),'8');assert.equal(quantizeHeldDuration(9000,120,division),'wd');
 assert.deepEqual(splitCustomDuration(division*1.25,division),['q','16']);
 assert.deepEqual(splitCustomDuration(1,division),['t1']);
});
test('multiple authored rests and tied note segments retain exact duration in one history transaction',()=>{
 const doc=createEmptyMidiDocument(),history=createMidiHistory(doc),track=doc.tracks[0],duration=doc.division*1.25;
 const note=history.insert(null,60,duration,null,{track,tick:0,channel:0});const segments=writtenSegments(doc,note);assert.equal(segments.length,2);assert.ok(segments[1].tieBefore);assert.equal(segments.at(-1).end,duration);
 const notation=splitCustomDuration(duration,doc.division,doc,0);history.trackChange(prepareSequentialInsert(doc,track,{tick:0,duration,notation,channel:0}));
 assert.equal(liveRests(doc,track).length,2);history.undo();assert.equal(liveRests(doc,track).length,0);history.redo();assert.equal(liveRests(doc,track).reduce((sum,rest)=>sum+rest.ticks,0),duration);
 assert.equal(liveRests(parseMidiDocument(serializeMidiDocument(doc))).length,2);
});
test('an irregular tick is preserved as an exact tuplet rest through history and MIDI',()=>{
 const doc=createEmptyMidiDocument(),track=doc.tracks[0],history=createMidiHistory(doc);
 const notation=splitCustomDuration(1,doc.division,doc,0);history.trackChange(prepareSequentialInsert(doc,track,{tick:0,duration:1,notation,channel:0}));
 assert.equal(liveRests(doc,track)[0].ticks,1);const reopened=parseMidiDocument(serializeMidiDocument(doc));assert.equal(liveRests(reopened,reopened.tracks[0])[0].ticks,1);
 history.undo();assert.equal(liveRests(doc,track).length,0);history.redo();assert.equal(liveRests(doc,track)[0].ticks,1);
});
test('erasing an irregular note preserves its exact duration as authored silence',()=>{
 const doc=createEmptyMidiDocument(),track=doc.tracks[0],history=createMidiHistory(doc),note=history.insert(null,60,1,null,{track,tick:0,channel:0});
 const specs=planMidiErase(doc,[note]);history.edit([{note,delete:true}],null,null,null,specs);assert.equal(liveRests(doc,track).reduce((sum,rest)=>sum+rest.ticks,0),1);
 history.undo();assert.equal(note.on.deleted,false);assert.equal(liveRests(doc,track).length,0);
});
