// Nodevision/ApplicationSystem/public/utils/midiPreviewRanges.mjs
// This module extracts bounded or complete note ranges from a single MIDI track for the viewer while preserving each note's source channel, track and timing.
function readVlq(bytes, start, end) {
  let value = 0, pos = start;
  for (let i = 0; i < 4 && pos < end; i += 1) {
    const b = bytes[pos++]; value = (value << 7) | (b & 0x7f);
    if ((b & 0x80) === 0) break;
  }
  return { value, pos };
}

export function parseTrackNotes(bytes, start, end, { track = 0, maxNotes = 10000 } = {}) {
  const notes = [];
  let pos = start;
  let absTick = 0;
  let runningStatus = null;
  const activeByKey = new Map(); // key -> startTick stack

  const ensure = (need) => pos + need <= end;
  const keyFor = (channel, midi) => ((channel & 0x0f) << 7) | (midi & 0x7f);
  const clearRunningStatusIfNeeded = (status) => {
    // In SMF, running status applies to channel messages.
    // Meta events (0xFF) should not clobber running status; SysEx should.
    if (status === 0xf0 || status === 0xf7) return null;
    if (status === 0xff) return runningStatus;
    if (status >= 0xf0) return null;
    return status;
  };

  const closeNote = (channel, midi) => {
    const key = keyFor(channel, midi);
    const stack = activeByKey.get(key);
    if (!stack || stack.length === 0) return;
    const startTick = stack.pop();
    const durationTicks = Math.max(1, absTick - startTick);
    notes.push({ startTick, durationTicks, midi, channel, track });
    if (stack.length === 0) activeByKey.delete(key);
  };

  while (pos < end && notes.length < maxNotes) {
    const delta = readVlq(bytes, pos, end);
    absTick += delta.value;
    pos = delta.pos;
    if (pos >= end) break;

    let status = bytes[pos];
    if (status < 0x80) {
      if (runningStatus == null) break;
      status = runningStatus;
    } else {
      pos += 1;
      runningStatus = clearRunningStatusIfNeeded(status);
    }

    if (status === 0xff) {
      if (!ensure(1)) break;
      pos += 1; // meta type
      const len = readVlq(bytes, pos, end);
      pos = len.pos + len.value;
      continue;
    }

    if (status === 0xf0 || status === 0xf7) {
      const len = readVlq(bytes, pos, end);
      pos = len.pos + len.value;
      continue;
    }

    const hi = status & 0xf0;
    const channel = status & 0x0f;

    if (hi === 0xc0 || hi === 0xd0) {
      if (!ensure(1)) break;
      pos += 1;
      continue;
    }

    if (hi === 0x80 || hi === 0x90 || hi === 0xa0 || hi === 0xb0 || hi === 0xe0) {
      if (!ensure(2)) break;
      const midi = bytes[pos++];
      const vel = bytes[pos++];

      if (hi === 0x90) {
        if (vel > 0) {
          const key = keyFor(channel, midi);
          const stack = activeByKey.get(key) || [];
          stack.push(absTick);
          activeByKey.set(key, stack);
        } else {
          closeNote(channel, midi);
        }
      } else if (hi === 0x80) {
        closeNote(channel, midi);
      }

      continue;
    }

    break;
  }

  // Close any remaining active notes at end-of-track tick to keep the roll usable.
  for (const [key, stack] of activeByKey.entries()) {
    const channel = (key >> 7) & 0x0f;
    const midi = key & 0x7f;
    while (stack.length && notes.length < maxNotes) {
      const startTick = stack.pop();
      const durationTicks = Math.max(1, absTick - startTick);
      notes.push({ startTick, durationTicks, midi, channel, track });
    }
  }

  return notes;
}

