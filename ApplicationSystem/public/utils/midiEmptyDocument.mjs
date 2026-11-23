// Format 0, one track, 480 ticks per quarter, with an end-of-track event.
// Return a fresh buffer so consumers cannot mutate one another's source data.
export function createEmptyMidiBytes() {
  return Uint8Array.from([
    0x4d, 0x54, 0x68, 0x64, 0, 0, 0, 6, 0, 0, 0, 1, 1, 0xe0,
    0x4d, 0x54, 0x72, 0x6b, 0, 0, 0, 4, 0, 0xff, 0x2f, 0,
  ]).buffer;
}
