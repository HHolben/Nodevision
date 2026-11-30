// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiLyricClipboard.test.mjs
// This file exercises native clipboard commands with real notes, verses, extensions, history and MIDI serialization.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createMidiClipboard } from './MidiClipboard.mjs';
import { createCelloStudyFixture } from './MidiMultiFixture.mjs';
import { parseMidiDocument, serializeMidiDocument } from './MidiDocument.mjs';
import { createMidiHistory } from './MidiHistory.mjs';
import { lyricsForTrack } from './MidiLyrics.mjs';
import { melismaForLyric } from './MidiMelisma.mjs';
test('combined clipboard copies, pastes, cuts and replays lyrics without modifying source events', () => {
 const doc=parseMidiDocument(createCelloStudyFixture()), track=doc.tracks[0], history=createMidiHistory(doc), root={isConnected:true,contains:()=>true};
 history.setVerses(track,[{id:'1',name:'One',visible:true},{id:'two',name:'Two',visible:true},{id:'three',name:'Three',visible:true}]);
 for (const [id,text] of [['1','First'],['two','Second'],['three','Third']]) history.setLyric(track,null,0,text,null,id);
 const source=lyricsForTrack(track);history.setMelisma(track,source[1].event,96);
 const chosen=doc.notes.filter(note=>note.track===track&&note.on.tick===0), snapshot=()=>({ids:chosen.map(n=>n.id),cursor:state.insertionCursor});
 const state={midiRoot:root,midiDocument:doc,midiHistory:history,scoreTrack:track,trackVisibility:{isVisible:()=>true},currentNotesData:chosen.map(note=>({note})),insertionCursor:{tick:1920,channel:0},combinedLyricMode:'all',midiVerseActions:{activeVerse:()=> 'two'},statusDiv:{},playbackState:{status:'stopped'}};
 let payload='', error, selected;const noop=()=>{}, actions={isActive:()=>true,getSelectedIndices:()=>[0],selectionSnapshot:snapshot,deleteSelectedNotes:()=>history.edit(chosen.map(note=>({note,delete:true})),snapshot(),snapshot(),{mode:state.combinedLyricMode,activeVerse:state.midiVerseActions.activeVerse}),rebuildScoreView:noop,renderSheetMusic:noop,restoreSelection:s=>{selected=s;},syncMidiDirty:noop,syncMIDIToolbarState:noop,reportMidiEditError:e=>{error=e;}};
 const old=globalThis.document;globalThis.document={querySelector:()=>null};
 try {
  const clip=createMidiClipboard(state,actions),event={target:root,clipboardData:{setData:(_,value)=>{payload=value;},getData:()=>payload},preventDefault:noop};
  const revision=history.revision; clip.copy(event); assert.equal(history.revision,revision); assert.match(payload,/passage v3/);
  clip.paste(event); assert.equal(error,undefined); assert.equal(selected.ids.length,1);
  let pasted=lyricsForTrack(track).filter(item=>item.tick===1920);assert.deepEqual(pasted.map(item=>item.verseId),['1','two','three']); assert.equal(melismaForLyric(track,pasted[1].event).end,2016); assert.notEqual(pasted[1].id,source[1].id);
  let reopened=parseMidiDocument(serializeMidiDocument(doc)), saved=lyricsForTrack(reopened.tracks[0]).filter(item=>item.tick===1920); assert.deepEqual(saved.map(item=>item.text),['First','Second','Third']);assert.equal(melismaForLyric(reopened.tracks[0],saved[1].event).end,2016);
  history.undo();assert.equal(lyricsForTrack(track).filter(item=>item.tick===1920).length,0); history.redo();assert.equal(lyricsForTrack(track).filter(item=>item.tick===1920).length,3);
  clip.paste(event);assert.match(error.message,/overlaps|occupies/);error=undefined;
  state.combinedLyricMode='active';clip.copy(event);assert.deepEqual(JSON.parse(payload.split('\n').slice(1).join('\n')).lyrics.map(item=>item.verse),['two']);
  clip.cut(event);assert.ok(chosen[0].on.deleted);assert.equal(source[1].event.deleted,true);assert.equal(source[0].event.deleted,false);history.undo();assert.equal(source[1].event.deleted,false);
  state.scoreTrack=doc.tracks[1];clip.paste(event);assert.match(error.message,/original open track/);
 } finally {globalThis.document=old;}
});

test('complete chord onset is required and malformed lyrics are rejected before paste', async () => {
 const {collectClipboardLyrics,prepareClipboardLyrics}=await import('./MidiLyricClipboard.mjs');
 const doc=parseMidiDocument(createCelloStudyFixture()), track=doc.tracks[0], history=createMidiHistory(doc);
 history.setLyric(track,null,1536,'Chord'); const chord=doc.notes.filter(note=>note.track===track&&note.on.tick===1536);
 assert.equal(chord.length,2); assert.equal(collectClipboardLyrics(doc,[chord[0]],'all',()=> '1').lyrics.length,0);
 const passage=collectClipboardLyrics(doc,chord,'all',()=> '1');assert.equal(passage.lyrics.length,1);
 const count=doc.notes.length;assert.throws(()=>prepareClipboardLyrics(doc,track,1920,{...passage,lyrics:[{...passage.lyrics[0],melisma:-1}]},[{offset:0}],1),/Invalid lyric/);assert.equal(doc.notes.length,count);
 assert.throws(()=>prepareClipboardLyrics(doc,track,1536,passage,[{offset:0}],1),/occupies/);
});
