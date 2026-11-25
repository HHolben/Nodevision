// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiPlaybackTimeline.mjs
// This module constructs a deterministic playback timeline from canonical MIDI events without modifying the document. It converts PPQ tempo maps and SMPTE divisions into elapsed seconds while retaining track, channel, and event identities.

export function createMidiPlaybackTimeline(doc, sequence = 0) {
  const tracks = doc.format === 2 ? [doc.tracks[sequence]].filter(Boolean) : doc.tracks;
  if (!tracks.length) throw new Error('Select a valid MIDI sequence');
  const events = tracks.flatMap(track => track.events.filter(event => !event.deleted).map(event => ({ event, track: track.index, tick: event.tick })));
  events.sort((a, b) => a.tick - b.tick || a.track - b.track || a.event.order - b.event.order);
  const smpte = !!(doc.division & 0x8000);
  let secondsPerTick = 0;
  if (smpte) {
    const code = 256 - (doc.division >> 8), ticksPerFrame = doc.division & 255;
    const fps = code === 29 ? 30000 / 1001 : code;
    if (![24, 25, 29, 30].includes(code) || !ticksPerFrame) throw new Error('Unsupported SMPTE timing division');
    secondsPerTick = 1 / (fps * ticksPerFrame);
  } else if (!doc.division) throw new Error('Invalid MIDI tick division');
  let tempo = 500000, lastTick = 0, seconds = 0;
  const segments = [{ tick: 0, seconds: 0, rate: smpte ? secondsPerTick : tempo / 1e6 / doc.division }];
  for (const item of events) {
    const rate = smpte ? secondsPerTick : tempo / 1e6 / doc.division;
    seconds += (item.tick - lastTick) * rate;
    item.seconds = seconds; lastTick = item.tick;
    const d = item.event.data;
    if (!smpte && d[0] === 255 && d[1] === 81 && d[2] === 3 && d.length >= 6) {
      const next = (d[3] << 16) | (d[4] << 8) | d[5];
      if (next) { tempo = next; segments.push({ tick: item.tick, seconds, rate: tempo / 1e6 / doc.division }); }
    }
  }
  function segmentAt(value, key) {
    let low = 0, high = segments.length;
    while (low + 1 < high) { const mid = (low + high) >> 1; if (segments[mid][key] <= value) low = mid; else high = mid; }
    return segments[low];
  }
  return {
    events, duration: seconds, endTick: lastTick, sequence,
    secondsAt(tick) { const s = segmentAt(Math.max(0, tick), 'tick'); return s.seconds + (Math.max(0, tick) - s.tick) * s.rate; },
    tickAt(time) { const s = segmentAt(Math.max(0, time), 'seconds'); return s.tick + (Math.max(0, time) - s.seconds) / s.rate; },
  };
}
