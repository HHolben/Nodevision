// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiPlaybackChase.mjs
// This module reconstructs notes held at a MIDI playback position by replaying channel note and sustain events. It retains the program active at each note-on so resumed notes keep their original instrument.
export function createMidiPlaybackChase() {
  const pending = new Map(), sustained = new Map();
  return {
    observe(item, channelState) {
      const data = item.event.data, type = data[0] & 0xf0, channel = data[0] & 15;
      if (data[0] >= 0xf0 || channel === 9) return;
      if (type === 0xb0 && data[1] === 64 && data[2] < 64) { sustained.delete(channel); return; }
      if (type !== 0x80 && type !== 0x90) return;
      const key = `${item.track}:${channel}:${data[1]}`;
      if (type === 0x90 && data[2]) {
        if (!pending.has(key)) pending.set(key, []);
        pending.get(key).push({ item, program: channelState.program });
      } else {
        const queue = pending.get(key), voice = queue?.shift();
        if (!queue?.length) pending.delete(key);
        if (voice && channelState.sustain) {
          if (!sustained.has(channel)) sustained.set(channel, []);
          sustained.get(channel).push(voice);
        }
      }
    },
    held() { return [...pending.values()].flat(); },
    sustained() { return [...sustained.entries()]; },
  };
}
