import test from 'node:test';
import assert from 'node:assert/strict';
import { parseTekResponse, normalizeTekEncoding, inspectTekWaveform } from './TekWaveformInspection.mjs';
import { createSimulatedTekDpo2004b } from '../../Instrumentation/test/SimulatedTekDpo2004b.mjs';
import { createFramedInstrumentExchange } from '../../Instrumentation/FramedInstrumentExchange.mjs';
import { createInstrumentTransport } from '../../Instrumentation/InstrumentTransport.mjs';

const bytes = text => new TextEncoder().encode(text + '\n');

test('resolution query accepts the documented optional trailing header colon', () => {
  for (const response of ['FULL', ':DATA:RESOLUTION FULL', ':DATA:RESOLUTION: FULL', ':DAT:RESO: FULL']) {
    assert.equal(parseTekResponse(bytes(response), 'DATA:RESOLUTION?'), 'FULL', response);
  }
});

test('header-enabled responses to different queries cannot be mistaken for the requested query', () => {
  for (const [response, command] of [[':DATA:STOP 1000', 'DATA:START?'], [':DATA:START: 1000', 'DATA:START?'], [':DATA:SOURCE: FULL', 'DATA:RESOLUTION?'], [':WFMOUTPRE:YZERO 1', 'WFMOUTPRE:YMULT?']]) {
    assert.throws(() => parseTekResponse(bytes(response), command), /Unexpected response header/, response);
  }
});

test('documented short-form acquisition header and encoding values are accepted', () => {
  assert.equal(parseTekResponse(bytes(':ACQ:NUMAC 350'), 'ACQUIRE:NUMACQ?'), '350');
  for (const [input, expected] of [['FAS', 'FASTEST'], ['ASCI', 'ASCII'], ['SRI', 'SRIBINARY'], ['SRP', 'SRPBINARY']]) assert.equal(normalizeTekEncoding(input), expected);
});

test('preflight normalizes full and short response keywords before checking compatibility', async () => {
  const sim = createSimulatedTekDpo2004b({ frames: 1000 });
  sim.setReply('DATA:RESOLUTION?', 'REDU');
  sim.setReply('WFMOUTPRE:ENCDG?', 'BINARY');
  sim.setReply('WFMOUTPRE:PT_ORDER?', 'LIN');
  const opener = sim.makeOpener({ discovery: sim.discovery, endpointId: 'simulated-selection', authorize: () => true });
  const channel = await opener(sim.endpoint, { signal: new AbortController().signal });
  const transport = createInstrumentTransport(createFramedInstrumentExchange(channel));
  try {
    const result = await inspectTekWaveform(transport);
    assert.equal(result.preflight.current.resolution, 'REDUCED');
    assert.equal(result.preflight.needsConfiguration, false);
    assert.equal(result.metadata.encoding, 'BIN');
    assert.equal(result.metadata.pointOrder, 'LINEAR');
  } finally { await transport.dispose(); }
});
