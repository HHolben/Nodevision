// Deterministic synthetic PCM fixtures for the W4-A browser harness; no notebook files are created.
export function pcmWav({ frames = 4800, channels = 1, rate = 48000, mode = 'tone' } = {}) {
  const data = new Uint8Array(44 + frames * channels * 2), view = new DataView(data.buffer);
  data.set([82,73,70,70]); view.setUint32(4, data.length - 8, true); data.set([87,65,86,69,102,109,116,32], 8);
  view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, channels, true);
  view.setUint32(24, rate, true); view.setUint32(28, rate * channels * 2, true); view.setUint16(32, channels * 2, true); view.setUint16(34, 16, true);
  data.set([100,97,116,97], 36); view.setUint32(40, frames * channels * 2, true);
  for (let i = 0; i < frames; i++) for (let c = 0; c < channels; c++) {
    const value = mode === 'spike' ? (i === 0 ? 30000 : i === frames - 2 ? -30000 : 0) : Math.round(16000 * Math.sin(2 * Math.PI * (440 * (c + 1)) * i / rate));
    view.setInt16(44 + (i * channels + c) * 2, value, true);
  }
  return data;
}
export function fixtures() { return new Map([
  ['mono.wav', pcmWav()], ['empty.wav', pcmWav({ frames: 0 })], ['format-test.wav', pcmWav()], ['stereo.wav', pcmWav({ channels: 2 })], ['slow.wav', pcmWav({ channels: 2 })], ['hundred.wav', pcmWav({ frames: 100000 })], ['hundred-stereo.wav', pcmWav({ frames: 100000, channels: 2 })], ['five-million.wav', pcmWav({ frames: 5000000 })], ['million-stereo.wav', pcmWav({ frames: 1000000, channels: 2 })], ['multi.wav', pcmWav({ channels: 4 })],
  ['spike.wav', pcmWav({ mode: 'spike', frames: 10003 })], ['short.wav', pcmWav({ frames: 7 })],
  ['large.wav', pcmWav({ frames: 1000000 })], ['huge.wav', pcmWav({ frames: 5000000, channels: 2 })],
  ['invalid.wav', new Uint8Array([82,73,70,70])], ['mislabeled.wav', new TextEncoder().encode('OggS not a WAV file')],
]); }
