// Fixed read-only DPO2004B preflight. No command is accepted from the workspace.
import { validateTekDpo2000bPreamble } from './TekDpo2000bWaveform.mjs';

const fields = Object.freeze({ points: 'NR_PT', bytesPerPoint: 'BYT_NR', format: 'BN_FMT', byteOrder: 'BYT_OR', pointFormat: 'PT_FMT', pointOrder: 'PT_ORDER', pointOffset: 'PT_OFF', xIncrement: 'XINCR', xZero: 'XZERO', xUnit: 'XUNIT', yMultiplier: 'YMULT', yOffset: 'YOFF', yZero: 'YZERO', yUnit: 'YUNIT', encoding: 'ENCDG', recordLength: 'RECORDLENGTH' });
const numeric = new Set(['points', 'bytesPerPoint', 'pointOffset', 'xIncrement', 'xZero', 'yMultiplier', 'yOffset', 'yZero', 'recordLength']);
const decode = new TextDecoder('utf-8', { fatal: true });
function value(bytes) {
  const text = decode.decode(bytes).trim();
  if (!text || /[^\x20-\x7e]/.test(text)) throw Error('Invalid oscilloscope response.');
  const match = text.match(/^(?::?[A-Za-z][A-Za-z0-9_:]*\s+)?(.+)$/);
  return match[1].replace(/^"(.*)"$/, '$1');
}
export async function inspectTekWaveform(transport, { signal } = {}) {
  if (typeof transport?.request !== 'function') throw TypeError('A waveform transport is required.');
  const query = async command => value(await transport.request(command, { signal, limit: 2048 }));
  const parts = (await query('*IDN?')).replace(/^:/, '').split(',').map(item => item.trim());
  if (parts.length !== 4 || parts[0].toUpperCase() !== 'TEKTRONIX' || parts[1].toUpperCase() !== 'DPO2004B' || parts.some(x => !/^[\x20-\x7e]{1,80}$/.test(x))) throw Error('Unexpected oscilloscope identity.');
  const identity = { manufacturer: parts[0], model: parts[1], serialNumber: parts[2], firmware: parts[3] };
  const acquisitionState = (await query('ACQUIRE:STATE?')).toUpperCase();
  const acquisitionCount = await query('ACQUIRE:NUMACQ?');
  if (!['0', 'OFF', 'STOP'].includes(acquisitionState)) throw Error('Stop the oscilloscope acquisition before inspecting the waveform.');
  const channel = (await query('DATA:SOURCE?')).toUpperCase();
  if (channel !== 'CH1') throw Error('The waveform transfer source is not CH1. CH1 must be selected for transfer.');
  const dataStart = Number(await query('DATA:START?')), dataStop = Number(await query('DATA:STOP?'));
  const metadata = { channel, acquisitionState, acquisitionCount, dataStart, dataStop };
  for (const [key, field] of Object.entries(fields)) {
    const response = await query(`WFMOUTPRE:${field}?`);
    metadata[key] = numeric.has(key) ? Number(response) : response;
  }
  if (metadata.encoding.toUpperCase() !== 'BIN') throw Error('The waveform transfer encoding must be binary.');
  if (metadata.pointOrder.toUpperCase() !== 'LINEAR') throw Error('Unsupported oscilloscope sample order.');
  validateTekDpo2000bPreamble(metadata);
  if (!Number.isSafeInteger(dataStart) || dataStart < 1 || !Number.isSafeInteger(dataStop) || dataStop < dataStart || !Number.isSafeInteger(metadata.recordLength) || metadata.recordLength < 1 || dataStart > metadata.recordLength || metadata.points > Math.min(dataStop, metadata.recordLength) - dataStart + 1) throw Error('Invalid waveform transfer window.');
  if (metadata.points > 100000) throw Error('Waveform transfer exceeds the supported 100,000 point limit.');
  if (!['0', 'OFF', 'STOP'].includes((await query('ACQUIRE:STATE?')).toUpperCase()) || await query('ACQUIRE:NUMACQ?') !== acquisitionCount || (await query('DATA:SOURCE?')).toUpperCase() !== channel) throw Error('Instrument acquisition or source changed during inspection.');
  return Object.freeze({ identity: Object.freeze(identity), metadata: Object.freeze(metadata) });
}
