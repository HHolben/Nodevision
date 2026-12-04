// Nodevision/ApplicationSystem/Instrumentation/FakeTekDpo2000b.mjs
// This simulated adapter exercises the query-only Tek reader after a DMS acquisition review.

import { createInstrumentTransport } from './InstrumentTransport.mjs';
import { readTekDpo2004bWaveform } from './TekDpo2000bReader.mjs';

export function createFakeTekDpo2000b({ channel, channelId, sampleRate, frames }) {
  if (!/^CH[1-4]$/.test(channel) || typeof channelId !== 'string' || !Number.isSafeInteger(sampleRate) || sampleRate < 1000 || sampleRate > 768000 || !Number.isSafeInteger(frames) || frames < 16 || frames > 8192) throw TypeError('Invalid fake Tek capture settings.');
  const encoder = new TextEncoder(), raw = Int8Array.from({ length: frames }, (_, i) => Math.round(100 * Math.sin(2 * Math.PI * 100 * i / sampleRate)));
  const length = String(raw.length), header = encoder.encode(`#${String(length.length)}${length}`), block = new Uint8Array(header.length + raw.length + 1);
  block.set(header); block.set(new Uint8Array(raw.buffer), header.length); block[block.length - 1] = 10;
  const replies = { '*IDN?': 'TEKTRONIX,DPO2004B,FAKE-SIMULATION,1.0', 'ACQUIRE:STATE?': '0', 'ACQUIRE:NUMACQ?': '1', 'DATA:SOURCE?': channel,
    'WFMOUTPRE:NR_PT?': String(frames), 'WFMOUTPRE:BYT_NR?': '1', 'WFMOUTPRE:BN_FMT?': 'RI', 'WFMOUTPRE:BYT_OR?': 'MSB',
    'WFMOUTPRE:PT_FMT?': 'Y', 'WFMOUTPRE:PT_OFF?': '0', 'WFMOUTPRE:XINCR?': String(1 / sampleRate), 'WFMOUTPRE:XZERO?': String(-frames / sampleRate / 4),
    'WFMOUTPRE:XUNIT?': '"s"', 'WFMOUTPRE:YMULT?': '.01', 'WFMOUTPRE:YOFF?': '0', 'WFMOUTPRE:YZERO?': '0', 'WFMOUTPRE:YUNIT?': '"V"', 'WFMOUTPRE:ENCDG?': 'BIN', 'CURVE?': block };
  let capture, transport;
  const adapter = Object.freeze({ providerId: 'instrument.mock-scope', adapterId: 'tek-fake-voltage',
    validate(config, device) {
      if (device?.descriptor?.origin !== 'simulated' || config.unit !== 'V' || config.sampleRate !== sampleRate || config.maxFrames !== frames || config.encoding !== 'float64' || config.mode !== 'finite' || config.channelIds.length !== 1 || config.channelIds[0] !== channelId || (config.timing && (config.timing.interval !== 1 / sampleRate || config.timing.origin !== -frames / sampleRate / 4))) throw Error('Fake Tek acquisition differs from the reviewed request.');
    },
    async start({ config, signal, onBatch, onComplete, onError }) {
      this.validate(config, { descriptor: { origin: 'simulated' } });
      transport = createInstrumentTransport({ exchange: async command => {
        if (!(command in replies)) throw Error('Unexpected fake Tek query.');
        const response = replies[command]; return response instanceof Uint8Array ? response : encoder.encode(`${response}\n`);
      }, close: async () => {} });
      (async () => {
        try {
          capture = await readTekDpo2004bWaveform(transport, { channel, signal });
          if (signal.aborted) return;
          onBatch({ sequence: 0, startFrame: 0, sampleRate, unit: 'V', encoding: 'float64', channelIds: [channelId], channels: [capture.waveform.volts.slice()] });
          if (!signal.aborted) onComplete();
        } catch (error) { if (!signal.aborted) onError(error); }
      })();
      return { stop: () => transport.dispose() };
    }
  });
  return Object.freeze({ adapter, get capture() { return capture; } });
}
