// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiToolbarActions.mjs
// This module routes MIDI toolbar commands to the owning editor's editing, track, capture, and transport actions. It keeps command availability scoped to the active editor and leaves all document mutations with the existing handlers.

import { CLEFS, CLEF_OPTIONS, trackClef } from './MidiClefs.mjs';

// Bind actions to a single editor instance rather than storing active document state globally.
export function createMidiToolbarAction({ midiCommandsActive, openMidiLayers, getMixerPanel, insertNote, insertRest,
  setSelectedDuration, setClef, getTrack, melodyCapture, setScorePresentation, openLyrics }) {
  return function handleMIDIAction(callbackKey) {
    if (!callbackKey || !midiCommandsActive()) return;
    if (callbackKey === 'midiTrackClef' || callbackKey === 'midiTrackProperties') {
      const track = getTrack(); if (!track) return true;
      const dialog = document.createElement('dialog'), form = document.createElement('form');
      form.method = 'dialog'; const label = document.createElement('label'); label.textContent = 'Track clef: ';
      const select = document.createElement('select');
      for (const id of CLEF_OPTIONS) select.add(new Option(id === 'auto' ? 'Automatic' : CLEFS[id].name, id));
      select.value = trackClef(track); label.append(select); form.append(label);
      for (const [name, value] of [['Cancel', 'cancel'], ['Apply', 'apply']]) { const button = document.createElement('button'); button.textContent = name; button.value = value; form.append(button); }
      dialog.append(form); document.body.append(dialog);
      dialog.addEventListener('close', () => { if (dialog.returnValue === 'apply' && midiCommandsActive() && getTrack() === track) setClef(select.value, track); dialog.remove(); }, { once: true });
      dialog.showModal(); return true;
    }
    if (callbackKey === 'midiInsertLyrics') { openLyrics?.(); return true; }
    if (callbackKey === 'midiScoreTimeline' || callbackKey === 'midiScoreWrapped') { setScorePresentation?.(callbackKey === 'midiScoreTimeline' ? 'timeline' : 'wrapped'); return true; }
    if (callbackKey === 'midiViewLayers') { openMidiLayers(); return true; }
    if (callbackKey === "midiInstrumentMixer") { getMixerPanel()?.toggle(); return true; }
    const insertDurations = { midiInsertWhole:'w', midiInsertHalf:'h', midiInsertQuarter:'q', midiInsertEighth:'8', midiInsertSixteenth:'16', midiInsertDottedWhole:'wd', midiInsertDottedSixteenth:'16d', midiInsertDottedHalf:'hd', midiInsertDottedQuarter:'qd', midiInsertDottedEighth:'8d' };
    if (insertDurations[callbackKey]) { insertNote(null, insertDurations[callbackKey]); return; }
    if (callbackKey === "midiInsertNote") {
      insertNote();
      return;
    }
    if (callbackKey === "midiInsertRest") {
      insertRest();
      return;
    }
    const extraDurations = { midiDurationSixteenth:'16', midiDurationDottedWhole:'wd', midiDurationDottedSixteenth:'16d', midiDurationDottedHalf:'hd', midiDurationDottedQuarter:'qd', midiDurationDottedEighth:'8d' };
    if (extraDurations[callbackKey]) { setSelectedDuration(extraDurations[callbackKey]); return; }
    if (callbackKey === "midiDurationWhole") {
      setSelectedDuration("w");
      return;
    }
    if (callbackKey === "midiDurationHalf") {
      setSelectedDuration("h");
      return;
    }
    if (callbackKey === "midiDurationQuarter") {
      setSelectedDuration("q");
      return;
    }
    if (callbackKey === "midiDurationEighth") {
      setSelectedDuration("8");
      return;
    }
    if (callbackKey === "midiCleffTreble") {
      setClef("treble");
      return;
    }
    if (callbackKey === "midiCleffBass") {
      setClef("bass");
      return;
    }
    if (callbackKey === "midiCleffAlto") {
      setClef("alto");
      return;
    }
    if (callbackKey === "midiCleffTenor") {
      setClef("tenor");
      return;
    }
    if (callbackKey === "midiRecordMelody") {
      melodyCapture.open();
      return;
    }
    if (callbackKey === "midiPlayScore") {
      window.NodevisionMIDITools?.play?.();
      return;
    }
    if (callbackKey === "midiPauseScore") {
      window.NodevisionMIDITools?.pause?.();
      return;
    }
    if (callbackKey === "midiRestartScore") {
      window.NodevisionMIDITools?.restart?.();
      return;
    }
  }

}
