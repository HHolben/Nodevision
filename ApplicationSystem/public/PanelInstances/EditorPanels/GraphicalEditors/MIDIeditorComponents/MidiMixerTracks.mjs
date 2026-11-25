// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiMixerTracks.mjs
// This module derives track labels and initial channel programs from canonical MIDI events for the instrument mixer. It reports shared channels and unsupported programs without changing or interpreting unrelated events.
import { channelTracks, trackChannels } from './MidiPrograms.mjs';

export function mixerTrackInfo(doc, track) {
  const nameEvent = track.events.find(event => !event.deleted && event.data[0] === 255 && event.data[1] === 3);
  let name = '';
  if (nameEvent) {
    let index = 2;
    while (index < nameEvent.data.length && (nameEvent.data[index++] & 128)) { /* Skip the variable-length size. */ }
    name = new TextDecoder().decode(Uint8Array.from(nameEvent.data.slice(index)));
  }
  return { name, channels: trackChannels(track), track };
}

export function mixerChannelInfo(doc, track, channel) {
  const tracks = channelTracks(doc, channel, track);
  const events = tracks.flatMap(candidate => {
    const firstNote = candidate.events.reduce((order, event) => !event.deleted && event.tick === 0 && event.data[0] === (0x90 | channel) && event.data[2] > 0 ? Math.min(order, event.order) : order, Infinity);
    return candidate.events.filter(event => !event.deleted && event.tick === 0 && event.order < firstNote && event.data[0] === (0xc0 | channel)).map(event => ({ event, track: candidate }));
  });
  events.sort((a, b) => a.track.index - b.track.index || a.event.order - b.event.order);
  const local = events.filter(item => item.track === track).at(-1);
  return { shared: tracks.length > 1, program: (local || events.at(-1))?.event.data[1] ?? 0, tracks };
}
