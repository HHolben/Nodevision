// Nodevision/ApplicationSystem/Instrumentation/TekDpo2000bReader.mjs
// This query-only candidate reads an already configured stopped waveform through an injected transport.

import { decodeTekDpo2000bWaveform, validateTekDpo2000bPreamble } from './TekDpo2000bWaveform.mjs';
import { inspectTekWaveform } from './TekWaveformInspection.mjs';

const decoder = new TextDecoder('utf-8', { fatal: true });
const queries = Object.freeze({ points: 'NR_PT', bytesPerPoint: 'BYT_NR', format: 'BN_FMT', byteOrder: 'BYT_OR', pointFormat: 'PT_FMT', pointOffset: 'PT_OFF', xIncrement: 'XINCR', xZero: 'XZERO', xUnit: 'XUNIT', yMultiplier: 'YMULT', yOffset: 'YOFF', yZero: 'YZERO', yUnit: 'YUNIT', encoding: 'ENCDG' });
const numeric = new Set(['points', 'bytesPerPoint', 'pointOffset', 'xIncrement', 'xZero', 'yMultiplier', 'yOffset', 'yZero']);

function value(bytes) {
  const text = decoder.decode(bytes).trim();
  if (!text || /[^\x20-\x7e]/.test(text)) throw Error('Invalid oscilloscope text response.');
  const match = text.match(/^(?::?[A-Za-z][A-Za-z0-9_:]*\s+)?(.+)$/);
  return match[1].replace(/^"(.*)"$/, '$1');
}

export async function readTekDpo2004bWaveform(transport, { channel, signal, expectedInspection } = {}) {
  if (!/^CH[1-4]$/.test(channel || '') || typeof transport?.request !== 'function') throw TypeError('A specific DPO2004B channel and transport are required.');
  const checkInspection = async () => {
    if (!expectedInspection) return;
    const actual = await inspectTekWaveform(transport, { signal });
    if (JSON.stringify(actual) !== JSON.stringify(expectedInspection)) throw Error('Instrument identity or waveform metadata changed after inspection. Inspect again.');
  };
  await checkInspection();
  const query = async command => value(await transport.request(command, { signal, limit: 2048 }));
  const identity = await query('*IDN?'), parts = identity.split(',').map(part => part.trim());
  parts[0] = parts[0].replace(/^:/, '');
  if (parts.length < 4 || parts[0].toUpperCase() !== 'TEKTRONIX' || parts[1].toUpperCase() !== 'DPO2004B') throw Error('Unexpected oscilloscope identity.');
  const state = await query('ACQUIRE:STATE?'), count = await query('ACQUIRE:NUMACQ?');
  if (!['0', 'OFF', 'STOP'].includes(state.toUpperCase())) throw Error('Read-only capture requires the instrument to be stopped.');
  if ((await query('DATA:SOURCE?')).toUpperCase() !== channel) throw Error('Select the requested waveform source on the instrument first.');
  const preamble = { channel };
  for (const [key, field] of Object.entries(queries)) {
    const response = await query(`WFMOUTPRE:${field}?`);
    preamble[key] = numeric.has(key) ? Number(response) : response;
  }
  if (preamble.encoding.toUpperCase() !== 'BIN') throw Error('Instrument must already be configured for binary waveform transfer.');
  validateTekDpo2000bPreamble(preamble);
  const block = await transport.request('CURVE?', { signal, limit: preamble.points * preamble.bytesPerPoint + 32 });
  const waveform = decodeTekDpo2000bWaveform(block, preamble);
  if (!['0', 'OFF', 'STOP'].includes((await query('ACQUIRE:STATE?')).toUpperCase()) || await query('ACQUIRE:NUMACQ?') !== count || (await query('DATA:SOURCE?')).toUpperCase() !== channel) throw Error('Instrument acquisition or source changed during transfer.');
  await checkInspection();
  return Object.freeze({ identity: Object.freeze({ manufacturer: parts[0], model: parts[1], serial: parts[2], firmware: parts.slice(3).join(',') }), acquisitionCount: count, waveform });
}
