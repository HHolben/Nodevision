// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiClipboard.mjs
// This module connects native clipboard events to single-track MIDI passage transactions owned by an editor instance.
import { collectClipboardLyrics, prepareClipboardLyrics } from './MidiLyricClipboard.mjs';
import { copyMidiRange, prepareMidiRangePaste, RANGE_PREFIX } from './MidiRangeClipboard.mjs';
import { prepareMidiRangeCut } from './MidiRangeCut.mjs';
const COMBINED_PREFIX = 'Nodevision MIDI passage v3\n';
const PREFIX = 'Nodevision MIDI passage v1\n';
const MULTI_PREFIX = 'Nodevision MIDI passage v2\n';
export function createMidiClipboard(context, actions) {
  const { isActive, getSelectedIndices, selectionSnapshot, deleteSelectedNotes, rebuildScoreView, renderSheetMusic, restoreSelection, syncMidiDirty, syncMIDIToolbarState, reportMidiEditError, stopPlayback } = actions;
  function permitted(event) {
    const target = event.target;
    return isActive() && context.midiRoot?.isConnected && context.midiRoot.contains(target) && !target?.closest?.("input, textarea, select, [contenteditable]:not([contenteditable='false'])") && !document.querySelector('dialog[open], [aria-modal="true"]') && context.trackVisibility.isVisible(context.scoreTrack);
  }
  function copy(event, cut = false) {
    if (!permitted(event) || !event.clipboardData) return;
    if(context.midiMouseTool==='midi-range' && context.midiRange) {
      event.preventDefault();
      try {
        const text=copyMidiRange(context.midiDocument,context.midiRange,context.combinedLyricMode,context.midiVerseActions?.activeVerse);
        const change=cut?prepareMidiRangeCut(context.midiDocument,context.midiRange,context.combinedLyricMode,context.midiVerseActions?.activeVerse):null;
        event.clipboardData.setData('text/plain',text);
        if(change){
          const snapshot=selectionSnapshot(),before={...snapshot,midiRange:context.midiRange},after={...snapshot,midiRange:null};if(context.playbackState?.status!=='stopped')stopPlayback?.({resetIndex:false});
          context.midiHistory.trackChange(change,before,after);context.midiRange=null;rebuildScoreView();restoreSelection(after);renderSheetMusic();syncMidiDirty();syncMIDIToolbarState();
        }
      } catch(error){reportMidiEditError(error);}
      return;
    }
    const snapshot = selectionSnapshot?.(), ids = snapshot?.ids || [];
    const crossTrack = ids.some(id => context.midiDocument.noteOrder.byId(id)?.track !== context.scoreTrack);
    const indices = getSelectedIndices();
    const notes = crossTrack ? ids.map(id => context.midiDocument.noteOrder.byId(id)).filter(Boolean) : indices.map(i => context.currentNotesData[i].note);
    if (!notes.length) return;
    if (crossTrack && (notes.length !== ids.length || notes.some(note => note.on.deleted || note.off.deleted))) { event.preventDefault(); reportMidiEditError(Error('Selection contains unavailable notes.')); return; }
    if (notes.some(note => !context.trackVisibility.isVisible(note.track))) { event.preventDefault(); reportMidiEditError(Error('Show selected tracks before copying.')); return; }
    const first = Math.min(...notes.map(note => note.on.tick)), firstTrack = Math.min(...notes.map(note => note.track.index));
    const passage = { division: context.midiDocument.division, notes: notes.map(note => ({ offset: note.on.tick - first, duration: note.off.tick - note.on.tick, pitch: note.on.data[1], velocity: note.on.data[2], ...(crossTrack ? { trackOffset:note.track.index-firstTrack, channel:note.on.data[0]&15 } : {}) })) };
    try {
      const combined = context.combinedLyricMode && context.combinedLyricMode !== 'notes';
      if (combined) {
        Object.assign(passage, collectClipboardLyrics(context.midiDocument, notes, context.combinedLyricMode, context.midiVerseActions?.activeVerse || (() => '1')));
        passage.notes.forEach((item, index) => { item.channel = notes[index].on.data[0] & 15; item.trackOffset = 0; });
      }
      const text = (combined ? COMBINED_PREFIX : crossTrack ? MULTI_PREFIX : PREFIX) + JSON.stringify(passage);
      if (text.length > 2000000) throw Error('MIDI clipboard passage is too large.');
      event.clipboardData.setData('text/plain', text);
    } catch (error) { event.preventDefault(); reportMidiEditError(error); return; }
    event.preventDefault();
    if (cut) deleteSelectedNotes(indices);
  }
  function paste(event) {
    if (!permitted(event) || !event.clipboardData || !context.insertionCursor) return;
    const text = event.clipboardData.getData('text/plain');
    if(text.startsWith(RANGE_PREFIX)) {
      event.preventDefault();
      try {
        const range=context.midiMouseTool==='midi-range' && !context.midiRangePasteAtCursor ? context.midiRange : null;
        const targetTrack=range?.tracks.reduce((first,track)=>track.index<first.index?track:first) || context.scoreTrack;
        const targetTick=range?.start ?? context.insertionCursor.tick;
        const snapshot=selectionSnapshot(),before={...snapshot,midiRange:context.midiRange,midiRangePasteAtCursor:!!context.midiRangePasteAtCursor},after={...snapshot,midiRange:null,midiRangePasteAtCursor:false},change=prepareMidiRangePaste(context.midiDocument,targetTrack,targetTick,text,track=>context.trackVisibility.isVisible(track));
        if(context.playbackState?.status!=='stopped')stopPlayback?.({resetIndex:false});
        context.midiHistory.trackChange(change,before,after);context.midiRange=null;context.midiRangePasteAtCursor=false;rebuildScoreView();restoreSelection(after);renderSheetMusic();syncMidiDirty();syncMIDIToolbarState();
        if(context.statusDiv)context.statusDiv.textContent=`Pasted the musical range at tick ${targetTick} on track ${targetTrack.index+1} without overwriting existing events.`;
      } catch(error){reportMidiEditError(error);}
      return;
    }
    const combined = text.startsWith(COMBINED_PREFIX), multi = text.startsWith(MULTI_PREFIX) || combined; if (!multi && !text.startsWith(PREFIX)) return;
    event.preventDefault();
    try {
      if (text.length > 2000000) throw Error('MIDI clipboard passage is too large.');
      const passage = JSON.parse(text.slice((combined ? COMBINED_PREFIX : multi ? MULTI_PREFIX : PREFIX).length)), division = context.midiDocument.division;
      if (!Number.isInteger(passage.division) || passage.division < 1 || passage.division & 0x8000 || !Array.isArray(passage.notes)) throw Error('Invalid MIDI clipboard passage.');
      const notes = passage.notes.map(note => ({ ...note, offset: note.offset * division / passage.division, duration: note.duration * division / passage.division }));
      const cursor = context.insertionCursor, selection = selectionSnapshot();
      if (combined && notes.some(note => note.trackOffset !== 0)) throw Error('Combined paste currently supports the original track only.');
      const lyricPlan = combined ? { track:context.scoreTrack, events:prepareClipboardLyrics(context.midiDocument, context.scoreTrack, cursor.tick, passage, notes, division / passage.division) } : null;
      if (context.playbackState?.status !== "stopped") stopPlayback?.({ resetIndex: false });
      let inserted;
      if (multi) {
        const groups = new Map();
        for (const note of notes) {
          if (!Number.isInteger(note.trackOffset) || note.trackOffset < 0 || !Number.isInteger(note.channel) || note.channel < 0 || note.channel > 15) throw Error('Invalid MIDI track relationship.');
          const track = context.midiDocument.tracks[context.scoreTrack.index + note.trackOffset];
          if (!track || !context.trackVisibility.isVisible(track)) throw Error('Paste requires enough visible destination tracks.');
          const key = `${track.index}:${note.channel}`;
          if (!groups.has(key)) groups.set(key,{track,channel:note.channel,notes:[]});
          groups.get(key).notes.push(note);
        }
        inserted = context.midiHistory.pasteTracks([...groups.values()],cursor.tick,selection,lyricPlan);
      } else inserted = context.midiHistory.paste(context.scoreTrack, cursor.channel, cursor.tick, notes, selection);
      rebuildScoreView(); restoreSelection({ ids: inserted.map(note => note.id), primary: inserted.at(-1).id, anchor: inserted[0].id, cursor });
      renderSheetMusic(); syncMidiDirty(); syncMIDIToolbarState();
      if (context.statusDiv) context.statusDiv.textContent = `Pasted ${inserted.length} notes into the active track.`;
    } catch (error) { reportMidiEditError(error); }
  }
  return { copy, cut: event => copy(event,true), paste };
}
export function installMidiClipboard(root, clipboard) {
  if (root.__midiClipboardInstalled) return;
  root.__midiClipboardInstalled = true;
  for (const type of ['copy','cut','paste']) root.addEventListener(type, clipboard[type]);
}
