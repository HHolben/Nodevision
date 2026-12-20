// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiSlurCommands.mjs
// This module connects selected-note slur edits to the active MIDI editor's history and notation rendering. It validates track visibility and preserves the existing selection while reporting unsupported selections.
import { prepareSlurChange } from './MidiSlurs.mjs';
export function createMidiSlurCommand(context,actions) {
  return function slurSelection() {
    if(!context.midiDocument || !context.midiHistory)return false;
    try {
      const ids=[...actions.selection.state.ids],notes=ids.map(id=>context.midiDocument.noteOrder.byId(id)).filter(Boolean);
      if(ids.length!==2 || notes.length!==2)throw Error('Select exactly two notes to add or remove a slur.');
      if(notes.some(note=>!context.trackVisibility.isVisible(note.track)))throw Error('Show the selected track before editing its slurs.');
      const before=actions.selectionSnapshot(),change=prepareSlurChange(context.midiDocument,notes);
      context.midiHistory.trackChange(change,before);actions.renderSheetMusic();actions.syncMidiDirty();actions.syncMIDIToolbarState();
      if(context.statusDiv)context.statusDiv.textContent='Slur updated.';
      return true;
    } catch(error) { actions.reportMidiEditError(error);return false; }
  };
}
