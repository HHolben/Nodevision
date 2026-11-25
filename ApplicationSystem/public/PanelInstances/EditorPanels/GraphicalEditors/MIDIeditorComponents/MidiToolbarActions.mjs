// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiToolbarActions.mjs
// This module routes MIDI toolbar commands to the owning editor's editing, track, capture, and transport actions. It keeps command availability scoped to the active editor and leaves all document mutations with the existing handlers.

// Bind actions to a single editor instance rather than storing active document state globally.
export function createMidiToolbarAction({ midiCommandsActive, openMidiLayers, getMixerPanel, insertNote, insertRest,
  setSelectedDuration, setClef, melodyCapture }) {
  return function handleMIDIAction(callbackKey) {
    if (!callbackKey || !midiCommandsActive()) return;
    if (callbackKey === 'midiViewLayers') { openMidiLayers(); return true; }
    if (callbackKey === "midiInstrumentMixer") { getMixerPanel()?.toggle(); return true; }
    const insertDurations = { midiInsertWhole:'w', midiInsertHalf:'h', midiInsertQuarter:'q', midiInsertEighth:'8' };
    if (insertDurations[callbackKey]) { insertNote(null, insertDurations[callbackKey]); return; }
    if (callbackKey === "midiInsertNote") {
      insertNote();
      return;
    }
    if (callbackKey === "midiInsertRest") {
      insertRest();
      return;
    }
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
