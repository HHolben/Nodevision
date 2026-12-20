// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiHistory.mjs
// This module records reversible MIDI document transactions and tracks saved revisions. It validates note and program event preconditions before replay so unrelated edits are not silently overwritten.
import { insertClipboardLyrics } from './MidiLyricClipboard.mjs';
import { prepareCombinedLyrics } from './MidiCombinedEdit.mjs';
import { prepareLyricChange } from './MidiLyrics.mjs';
import { prepareMelismaChange, preserveMelismaOnLyricChange } from './MidiMelisma.mjs';
import { prepareVerseLyricChange, prepareVerseDefinitions } from './MidiVerses.mjs';
import { insertMidiPassage } from './MidiPaste.mjs';
import { MidiIntervalIndex } from './MidiIntervalIndex.mjs';
import { editMidiNotes, insertMidiNote } from './MidiDocument.mjs';
import { prepareClefChange, prepareVisibilityChange } from './MidiNotationMetadata.mjs';
import { prepareInitialProgramChange } from './MidiPrograms.mjs';
import { prepareAddTrack, prepareDeleteTrack, prepareRenameTrack } from './MidiTrackTransactions.mjs';
import { prepareRestChange, liveRests, ticksForRest } from './MidiRests.mjs';
import { prepareSlurNoteEdits } from './MidiSlurs.mjs';

// Revisions are unique even when a new edit replaces the redo branch.
export function createMidiHistory(doc, limit = 100) {
  let undoStack = [], redoStack = [], revision = 0, savedRevision = 0, nextRevision = 1, lastReplay = null;
  const snapshot = note => ({ note, pitch: note.on.data[1], offPitch: note.off.data[1], onTick: note.on.tick, offTick: note.off.tick, onOrder: note.on.order, offOrder: note.off.order, onStatus: note.on.data[0], offStatus: note.off.data[0], onDeleted: !!note.on.deleted, offDeleted: !!note.off.deleted });
  const matches = state => {
    const n = state.note;
    return n.on.data[1] === state.pitch && n.off.data[1] === state.offPitch && n.on.tick === state.onTick && n.off.tick === state.offTick && n.on.order === state.onOrder && n.off.order === state.offOrder && n.on.data[0] === state.onStatus && n.off.data[0] === state.offStatus && !!n.on.deleted === state.onDeleted && !!n.off.deleted === state.offDeleted;
  };
  // Record pre-existing ambiguous overlaps as well: undo must be able to
  // restore an imported file that already contained them, but must not add
  // overlaps caused by an out-of-band change to another note.
  const constraints = (states, endTransition = null) => {
    const projected = new Set(states.map(state => state.note));
    const overlay = new MidiIntervalIndex();
    for (const state of states) {
      if (!state.onDeleted && !state.offDeleted) overlay.add(state.note, { start: state.onTick, end: state.offTick, pitch: state.pitch, channel: state.onStatus & 15, deleted: false });
    }
    return states.map(state => {
      if (state.onDeleted || state.offDeleted) return '';
      const n = state.note;
      const end = n.track.endEvent;
      const endTick = endTransition && end === endTransition.event ? endTransition.target : end?.tick;
      const invalid = state.offTick < state.onTick || (end && state.offTick > endTick);
      const channel = state.onStatus & 15;
      const overlaps = doc.noteIndex.query(n.track, channel, state.pitch, state.onTick, state.offTick).filter(other => !projected.has(other));
      overlaps.push(...overlay.query(n.track, channel, state.pitch, state.onTick, state.offTick).filter(other => other !== n));
      return `${invalid ? 1 : 0}:${overlaps.map(other => other.id).sort((a, b) => a - b).join(',')}`;
    });
  };
  const restore = (expected, target, recordedConstraints, endTransition = null) => {
    // Both states came from a validated transaction. Refuse replay if external
    // mutation invalidated that transaction's preconditions.
    const profile = Array.isArray(globalThis.__midiScoreProfile) ? globalThis.__midiScoreProfile : null;
    const validationStart = profile ? performance.now() : 0;
    if (!expected.every(matches)) throw new Error('MIDI history no longer matches the document');
    if (endTransition && endTransition.event.tick !== endTransition.expected) throw new Error('MIDI history no longer matches the track end');
    if (endTransition && endTransition.target < endTransition.expected) {
      const changing = new Set(target.map(state => state.note));
      if (doc.notes.some(note => note.track === endTransition.track && !changing.has(note) && !note.on.deleted && !note.off.deleted && note.off.tick > endTransition.target)) throw new Error('MIDI history conflicts with other document events');
    }
    const currentConstraints = constraints(target, endTransition);
    if (currentConstraints.some((value, i) => value !== recordedConstraints[i])) throw new Error('MIDI history conflicts with other document events');
    if (profile) profile.push({ stage: 'historyValidation', ms: performance.now() - validationStart });
    for (const state of target) {
      const n = state.note;
      n.on.data[1] = state.pitch; n.off.data[1] = state.offPitch; n.on.tick = state.onTick; n.off.tick = state.offTick;
      n.on.deleted = state.onDeleted; n.off.deleted = state.offDeleted;
      n.track.modified = true;
    }
    if (endTransition) { endTransition.event.tick = endTransition.target; endTransition.track.modified = true; }
  };
  const record = (before, after, selectionBefore, selectionAfter, beforeConstraints, afterConstraints) => {
    const entry = { before, after, beforeConstraints, afterConstraints, selectionBefore, selectionAfter, previous: revision, next: nextRevision++ };
    undoStack.push(entry); if (undoStack.length > limit) undoStack.shift();
    redoStack = []; revision = entry.next; doc.modified = true;
    return entry;
  };
  return {
    get revision() { return revision; },
    get lastReplay() { return lastReplay; },
    get dirty() { return revision !== savedRevision; },
    get canUndo() { return undoStack.length > 0; },
    get canRedo() { return redoStack.length > 0; },
    markSaved(rev = revision) { savedRevision = rev; },
    trackChange(change, selection = null, selectionAfter = selection) {
      if (!change) return null;
      change.apply(true);
      const entry = record([], [], selection, selectionAfter, [], []); entry.trackChange = change;
      return change.track;
    },
    extendTrackEnd(track, target, selection = null) {
      const event = track?.endEvent, before = event?.tick;
      if (!doc.tracks.includes(track) || !event || !Number.isSafeInteger(target) || target <= before || track.events.some(item => item !== event && !item.deleted && item.tick > before)) throw Error('Cannot safely extend the track end.');
      return this.trackChange({ kind: 'trackEnd', track, apply(forward) {
        const expected = forward ? before : target, next = forward ? target : before;
        if (event.tick !== expected || (!forward && track.events.some(item => item !== event && !item.deleted && item.tick > next))) throw Error('Track end no longer matches MIDI history.');
        event.tick = next; track.modified = true;
      } }, selection);
    },
    setLyric(track, event, tick, text, selection = null, verseId = '1') { return this.trackChange(preserveMelismaOnLyricChange(track, prepareVerseLyricChange(doc, track, prepareLyricChange(doc,track,event,tick,text), verseId)),selection); },
    setMelisma(track, event, end, selection = null) { return this.trackChange(prepareMelismaChange(doc, track, event, end), selection); },
    setVerses(track, verses, deletedId = null, selection = null) { return this.trackChange(prepareVerseDefinitions(doc, track, verses, deletedId), selection); },
    setClef(track, clef, selection = null) { return this.trackChange(prepareClefChange(doc, track, clef), selection); },
    setVisibility(track, visible, selection = null) { return this.trackChange(prepareVisibilityChange(doc, track, visible), selection); },
    addTrack(channel, selection = null) { return this.trackChange(prepareAddTrack(doc, channel), selection); },
    deleteTrack(track, selection = null) { return this.trackChange(prepareDeleteTrack(doc, track), selection); },
    renameTrack(track, name, selection = null) { return this.trackChange(prepareRenameTrack(doc, track, name), selection); },
    setInitialProgram(track, channel, program, selection = null) {
      const change = prepareInitialProgramChange(doc, track, channel, program);
      if (!change) return false;
      change.apply(change.before, change.after);
      const entry = record([], [], selection, selection, [], []);
      entry.program = change;
      return true;
    },
    edit(changes, selectionBefore = null, selectionAfter = selectionBefore, lyricOptions = null, restSpecifications = []) {
      changes = changes.filter(c => c.delete || (c.pitch !== undefined && c.pitch !== c.note.on.data[1]) || (c.duration !== undefined && c.note.on.tick + c.duration !== c.note.off.tick) || (c.tick !== undefined && c.tick !== c.note.on.tick));
      const rests = prepareRestChange(doc, restSpecifications, changes);
      if (!changes.length && !rests) return false;
      const changedRests = new Set(restSpecifications.map(spec => spec.rest));
      for (const change of changes) {
        if (change.delete) continue;
        const start = change.tick ?? change.note.on.tick, end = start + (change.duration ?? change.note.off.tick - change.note.on.tick);
        if (liveRests(doc,change.note.track).some(rest => !changedRests.has(rest) && rest.tick < end && rest.tick + rest.ticks > start)) throw Error('A note cannot overlap an authored rest.');
        if (restSpecifications.some(spec => !spec.delete && (spec.track || spec.rest?.track) === change.note.track && (spec.tick ?? spec.rest.tick) < end && (spec.tick ?? spec.rest.tick) + ticksForRest(doc, spec.duration ?? spec.rest.duration) > start)) throw Error('A note cannot overlap an authored rest.');
      }
      const lyrics = lyricOptions && prepareCombinedLyrics(doc, changes, lyricOptions.mode, lyricOptions.activeVerse);
      const slurs = prepareSlurNoteEdits(doc,changes);
      lyrics?.validate(true);
      slurs?.validate(true);
      const before = changes.map(c => snapshot(c.note));
      const beforeConstraints = constraints(before);
      editMidiNotes(doc, changes);
      const after = changes.map(c => snapshot(c.note));
      if (before.every((s, i) => matchesState(s, after[i])) && !rests) return false;
      rests?.apply(true);
      lyrics?.apply(true);
      slurs?.apply(true);
      const entry = record(before, after, selectionBefore, selectionAfter, beforeConstraints, constraints(after)); entry.lyrics = lyrics; entry.rests = rests; entry.slurs=slurs; return true;
    },
    pasteTracks(groups, tick, selectionBefore = null, lyricPlan = null) {
      if (!Array.isArray(groups) || !groups.length) throw Error('Empty MIDI passage.');
      const identities = new Set();
      for (const group of groups) {
        const key = `${doc.tracks.indexOf(group.track)}:${group.channel}`;
        if (identities.has(key)) throw Error('Duplicate MIDI paste destination.');
        identities.add(key); insertMidiPassage(doc,group.track,group.channel,tick,group.notes,true);
      }
      const inserted = groups.flatMap(group => insertMidiPassage(doc,group.track,group.channel,tick,group.notes));
      const after = inserted.map(snapshot), before = after.map(state => ({ ...state, onDeleted:true, offDeleted:true }));
      const selected = { ids:inserted.map(note=>note.id), primary:inserted.at(-1).id, anchor:inserted[0].id, cursor:selectionBefore?.cursor };
      const entry = record(before,after,selectionBefore,selected,constraints(before),constraints(after));
      if (lyricPlan?.events.length) entry.lyrics = insertClipboardLyrics(doc, lyricPlan.track, lyricPlan.events);
      return inserted;
    },
    paste(track, channel, tick, notes, selectionBefore = null, selectionAfter = null) {
      const inserted = insertMidiPassage(doc, track, channel, tick, notes);
      const after = inserted.map(snapshot), before = after.map(state => ({ ...state, onDeleted: true, offDeleted: true }));
      const selected = selectionAfter?.(inserted) ?? { ids: inserted.map(note => note.id), primary: inserted.at(-1).id, anchor: inserted[0].id };
      record(before, after, selectionBefore, selected, constraints(before), constraints(after));
      return inserted;
    },
    insert(reference, pitch, duration, selectionBefore = null, location = null, selectionAfter = null) {
      const track = location?.track || reference?.track || doc.tracks[0];
      const endEvent = track?.endEvent, previousEnd = endEvent?.tick;
      const note = insertMidiNote(doc, reference, pitch, duration, location);
      const after = snapshot(note), before = { ...after, onDeleted: true, offDeleted: true };
      const entry = record([before], [after], selectionBefore, selectionAfter?.(note) ?? { ids: [note.id], primary: note.id, anchor: note.id }, constraints([before]), constraints([after]));
      if (endEvent && previousEnd !== endEvent.tick) entry.end = { track, event: endEvent, before: previousEnd, after: endEvent.tick };
      return note;
    },
    undo() {
      const entry = undoStack.at(-1); if (!entry) return null;
      entry.lyrics?.validate(false);
      entry.rests?.validate(false);
      entry.slurs?.validate(false);
      if (entry.trackChange) entry.trackChange.apply(false);
      else if (entry.program) entry.program.apply(entry.program.after, entry.program.before);
      else restore(entry.after, entry.before, entry.beforeConstraints, entry.end && { ...entry.end, expected: entry.end.after, target: entry.end.before });
      entry.rests?.apply(false);
      entry.lyrics?.apply(false);
      entry.slurs?.apply(false);
      lastReplay = { from: entry.after, to: entry.before, kind: entry.trackChange?.kind || (entry.rests ? 'rests' : entry.program ? 'program' : 'notes'), track: entry.trackChange?.track };
      undoStack.pop(); redoStack.push(entry); revision = entry.previous; doc.modified = revision !== 0;
      return entry.selectionBefore;
    },
    redo() {
      const entry = redoStack.at(-1); if (!entry) return null;
      entry.lyrics?.validate(true);
      entry.rests?.validate(true);
      entry.slurs?.validate(true);
      if (entry.trackChange) entry.trackChange.apply(true);
      else if (entry.program) entry.program.apply(entry.program.before, entry.program.after);
      else restore(entry.before, entry.after, entry.afterConstraints, entry.end && { ...entry.end, expected: entry.end.before, target: entry.end.after });
      entry.rests?.apply(true);
      entry.lyrics?.apply(true);
      entry.slurs?.apply(true);
      lastReplay = { from: entry.before, to: entry.after, kind: entry.trackChange?.kind || (entry.rests ? 'rests' : entry.program ? 'program' : 'notes'), track: entry.trackChange?.track };
      redoStack.pop(); undoStack.push(entry); revision = entry.next; doc.modified = true;
      return entry.selectionAfter;
    },
  };
}
function matchesState(a, b) {
  return a.pitch === b.pitch && a.offPitch === b.offPitch && a.onTick === b.onTick && a.offTick === b.offTick && a.onDeleted === b.onDeleted && a.offDeleted === b.offDeleted;
}
