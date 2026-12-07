// Nodevision/ApplicationSystem/Instrumentation/FakeTekDpo2000b.mjs
// This simulated adapter exercises the query-only Tek reader after a DMS acquisition review.

import { openFakeUsbTmcEndpoint } from './FakeUsbTmcEndpoint.mjs';
import { createFakeTekReplies } from './FakeTekReplies.mjs';
import { readTekDpo2004bWaveform } from './TekDpo2000bReader.mjs';
import { openFakeUsbTmcRemoteEndpoint } from './client/FakeUsbTmcRemoteEndpoint.mjs';

export function createFakeTekDpo2000b({ channel, channelId, sampleRate, frames, osWorker = false }) {
  if (!/^CH[1-4]$/.test(channel) || typeof channelId !== 'string' || !Number.isSafeInteger(sampleRate) || sampleRate < 1000 || sampleRate > 768000 || !Number.isSafeInteger(frames) || frames < 16 || frames > 8192) throw TypeError('Invalid fake Tek capture settings.');
  const replies = createFakeTekReplies({ channel, sampleRate, frames });
  let capture, transport;
  const adapter = Object.freeze({ providerId: 'instrument.mock-scope', adapterId: 'tek-fake-voltage',
    validate(config, device) {
      if (device?.descriptor?.origin !== 'simulated' || config.unit !== 'V' || config.sampleRate !== sampleRate || config.maxFrames !== frames || config.encoding !== 'float64' || config.mode !== 'finite' || config.channelIds.length !== 1 || config.channelIds[0] !== channelId || (config.timing && (config.timing.interval !== 1 / sampleRate || config.timing.origin !== -frames / sampleRate / 4))) throw Error('Fake Tek acquisition differs from the reviewed request.');
    },
    async start({ config, signal, onBatch, onComplete, onError }) {
      this.validate(config, { descriptor: { origin: 'simulated' } });
      transport = osWorker ? await openFakeUsbTmcRemoteEndpoint({ channel, sampleRate, frames }, signal) : (await openFakeUsbTmcEndpoint(replies, signal)).transport;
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
