// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiTrackManager.mjs
// This module coordinates user-confirmed MIDI track operations with canonical history and editor callbacks. It selects unused melodic channels by default and requires an explicit shared-channel choice when none remain.
import { unusedMidiChannel } from './MidiTrackTransactions.mjs';
import { mixerTrackInfo } from './MidiMixerTracks.mjs';

export function createMidiTrackManager(doc, history, adapter) {
  return function manage(action, track) {
    try {
      if (action === 'rename') {
        const name = window.prompt('Rename MIDI track:', mixerTrackInfo(doc, track).name);
        if (name !== null && history.renameTrack(track, name, adapter.selection())) adapter.renamed();
        return;
      }
      let channel;
      if (action === 'add') {
        channel = unusedMidiChannel(doc);
        if (channel === null) {
          const choice = window.prompt('All melodic MIDI channels are in use. Enter a shared channel number (1–16, excluding 10), or cancel:');
          if (choice === null) return;
          channel = Number(choice) - 1;
          if (!Number.isInteger(channel) || channel < 0 || channel > 15 || channel === 9) throw new Error('Choose a channel from 1 to 16 other than channel 10.');
        }
      } else {
        const name = mixerTrackInfo(doc, track).name;
        if (!window.confirm(`Delete Track ${track.index + 1}${name ? ` — ${name}` : ''}? This removes all MIDI events in this track. You can undo this action.`)) return;
      }
      adapter.beforeStructure();
      const changed = action === 'add' ? history.addTrack(channel, adapter.selection()) : history.deleteTrack(track, adapter.selection());
      adapter.changed(action === 'remove' && changed !== adapter.active() ? adapter.active() : changed);
    } catch (error) { adapter.error(error); }
  };
}
