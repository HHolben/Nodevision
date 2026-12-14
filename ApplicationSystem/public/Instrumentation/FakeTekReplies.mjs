// Nodevision/ApplicationSystem/public/Instrumentation/FakeTekReplies.mjs
// This module generates deterministic bounded Tektronix waveform responses.
// Nodevision/ApplicationSystem/Instrumentation/FakeTekReplies.mjs
// Generate a bounded deterministic Tek query fixture with no hardware access.

export function createFakeTekReplies({ channel, sampleRate, frames }) {
  const frequency = sampleRate >= 10000000 ? 1000000 : 100;
  const encoder = new TextEncoder(), raw = Int8Array.from({ length: frames }, (_, i) => Math.round(100 * Math.sin(2 * Math.PI * frequency * i / sampleRate)));
  const length = String(raw.length), header = encoder.encode(`#${String(length.length)}${length}`), block = new Uint8Array(header.length + raw.length + 1);
  block.set(header); block.set(new Uint8Array(raw.buffer), header.length); block[block.length - 1] = 10;
  return { '*IDN?': 'TEKTRONIX,DPO2004B,FAKE-SIMULATION,1.0', 'ACQUIRE:STATE?': '0', 'ACQUIRE:NUMACQ?': '1', 'DATA:SOURCE?': channel,
    'WFMOUTPRE:NR_PT?': String(frames), 'WFMOUTPRE:BYT_NR?': '1', 'WFMOUTPRE:BN_FMT?': 'RI', 'WFMOUTPRE:BYT_OR?': 'MSB',
    'WFMOUTPRE:PT_FMT?': 'Y', 'WFMOUTPRE:PT_OFF?': '0', 'WFMOUTPRE:XINCR?': String(1 / sampleRate), 'WFMOUTPRE:XZERO?': String(-frames / sampleRate / 4),
    'WFMOUTPRE:XUNIT?': '"s"', 'WFMOUTPRE:YMULT?': '.01', 'WFMOUTPRE:YOFF?': '0', 'WFMOUTPRE:YZERO?': '0', 'WFMOUTPRE:YUNIT?': '"V"', 'WFMOUTPRE:ENCDG?': 'BIN', 'CURVE?': block };
}
