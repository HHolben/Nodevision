// Fixed, bounded DPO2004B preflight. The workspace cannot supply commands.
import { validateTekDpo2000bPreamble } from './TekDpo2000bWaveform.mjs';

const fields = Object.freeze({ points: 'NR_PT', bytesPerPoint: 'BYT_NR', format: 'BN_FMT', byteOrder: 'BYT_OR', pointFormat: 'PT_FMT', pointOrder: 'PT_ORDER', pointOffset: 'PT_OFF', xIncrement: 'XINCR', xZero: 'XZERO', xUnit: 'XUNIT', yMultiplier: 'YMULT', yOffset: 'YOFF', yZero: 'YZERO', yUnit: 'YUNIT', encoding: 'ENCDG', recordLength: 'RECORDLENGTH' });
const numeric = new Set(['points', 'bytesPerPoint', 'pointOffset', 'xIncrement', 'xZero', 'yMultiplier', 'yOffset', 'yZero', 'recordLength']);
const decode = new TextDecoder('utf-8', { fatal: true });
// Header-enabled replies must correspond to the outstanding query. A reply
// without a header has no query identifier and is accepted only on the
// serialized, freshly opened transport. Abbreviations follow SCPI minimums.
const headerMinimum = { DATA: 3, SOURCE: 3, START: 4, STOP: 4, ENCDG: 3, RESOLUTION: 4, COMPOSITION: 4, AVAILABLE: 5, ACQUIRE: 3, STATE: 4, NUMACQ: 5, SELECT: 3, CH1: 3, WFMOUTPRE: 4, NR_PT: 4, BYT_NR: 5, BN_FMT: 4, BYT_OR: 5, PT_FMT: 4, PT_ORDER: 5, PT_OFF: 4, XINCR: 3, XZERO: 3, XUNIT: 3, YMULT: 3, YOFF: 3, YZERO: 3, YUNIT: 3, RECORDLENGTH: 4 };
export function parseTekResponse(bytes, command) {
  const text = decode.decode(bytes).trim();
  if (!text || /[^\x20-\x7e]/.test(text)) throw Error('Invalid oscilloscope response.');
  const header = /^(?::?([A-Za-z][A-Za-z0-9_:]*)\s+)(.+)$/.exec(text);
  if (header && command) {
    // The DPO2000B manual's DATA:RESOLUTION? example includes a colon
    // immediately after the response header. Accept that documented form
    // only for this query, while still checking each header component.
    let headerName = header[1].toUpperCase();
    if (command.toUpperCase() === 'DATA:RESOLUTION?' && headerName.endsWith(':')) headerName = headerName.slice(0, -1);
    const actual = headerName.split(':'), expected = command.replace(/^\*/, '').replace(/\?$/, '').toUpperCase().split(':');
    if (actual.length !== expected.length || actual.some((part, index) => !expected[index].startsWith(part) || part.length < (headerMinimum[expected[index]] || expected[index].length))) throw Error(`Unexpected response header for ${command}.`);
  }
  return (header ? header[2] : text).replace(/^"(.*)"$/, '$1');
}
export function normalizeTekEncoding(value) {
  const upper = value.toUpperCase();
  const mappings = { RIB: 'RIBINARY', RIBINARY: 'RIBINARY', SRI: 'SRIBINARY', SRIB: 'SRIBINARY', SRIBINARY: 'SRIBINARY', RPB: 'RPBINARY', RPBINARY: 'RPBINARY', SRP: 'SRPBINARY', SRPB: 'SRPBINARY', SRPBINARY: 'SRPBINARY', FAS: 'FASTEST', FAST: 'FASTEST', FASTEST: 'FASTEST', ASC: 'ASCII', ASCI: 'ASCII', ASCII: 'ASCII' };
  return mappings[upper] || upper;
}
const stopped = value => ['0', 'OFF', 'STOP'].includes(value.toUpperCase());
export async function inspectTekWaveform(transport, { signal } = {}) {
  if (typeof transport?.request !== 'function') throw TypeError('A waveform transport is required.');
  let currentCommand, identity;
  const query = async command => {
    currentCommand = command;
    try { return parseTekResponse(await transport.request(command, { signal, limit: 2048 }), command); }
    catch (error) {
      const detail = /timed out|cancel/i.test(error.message) ? 'Query timed out or was cancelled.' : /disconnect|worker exited|unavailable/i.test(error.message) ? 'The device disconnected or its communication worker stopped.' : /response header/i.test(error.message) ? 'The response header does not match the query.' : /response|block/i.test(error.message) ? 'The instrument returned an invalid or incomplete response.' : 'The instrument communication failed.';
      throw Object.assign(new Error(`Oscilloscope query ${command} failed: ${detail}`, { cause: error }), { diagnostics: { stage: 'inspection query', command, failure: detail, ...(Number.isSafeInteger(error.bytesReceived) ? { bytesReceived: error.bytesReceived } : {}), ...(identity ? { model: identity.model, firmware: identity.firmware } : {}), recommendation: 'Check the USB connection and retry inspection.' } });
    }
  };
  const fail = (message, details = {}) => { throw Object.assign(Error(message), { diagnostics: { stage: 'waveform inspection', command: currentCommand, ...(identity ? { model: identity.model, firmware: identity.firmware } : {}), ...details } }); };
  const parts = (await query('*IDN?')).replace(/^:/, '').split(',').map(item => item.trim());
  if (parts.length !== 4 || parts[0].toUpperCase() !== 'TEKTRONIX' || parts[1].toUpperCase() !== 'DPO2004B' || parts.some(x => !/^[\x20-\x7e]{1,80}$/.test(x))) fail('Unexpected oscilloscope identity.', { command: '*IDN?', recommendation: 'Identify the selected instrument again.' });
  identity = { manufacturer: parts[0], model: parts[1], serialNumber: parts[2], firmware: parts[3] };
  const acquisitionState = (await query('ACQUIRE:STATE?')).toUpperCase();
  if (!stopped(acquisitionState)) fail('The oscilloscope is running. Press Run/Stop to freeze the waveform, then inspect again.', { command: 'ACQUIRE:STATE?', expected: 'stopped', actual: acquisitionState, recommendation: 'Press Run/Stop on the oscilloscope and inspect again.' });
  const acquisitionCount = await query('ACQUIRE:NUMACQ?');
  const channelEnabled = (await query('SELECT:CH1?')).toUpperCase();
  if (!['1', 'ON'].includes(channelEnabled)) fail('CH1 is not displayed. Display CH1, acquire the desired waveform, stop acquisition, then inspect again.', { command: 'SELECT:CH1?', expected: 'ON', actual: channelEnabled, recommendation: 'Display CH1, acquire the desired waveform, press Run/Stop to freeze it, then inspect again.' });
  const source = (await query('DATA:SOURCE?')).toUpperCase(), encoding = normalizeTekEncoding(await query('DATA:ENCDG?')), resolution = (await query('DATA:RESOLUTION?')).toUpperCase();
  const current = { source, encoding, resolution: ['RED', 'REDU', 'REDUCED'].includes(resolution) ? 'REDUCED' : resolution, start: Number(await query('DATA:START?')), stop: Number(await query('DATA:STOP?')) };
  if (!['FULL', 'RED', 'REDUCED'].includes(current.resolution) || !/^(?:CH[1-4]|MATH|REF[1-4])$/.test(current.source) || !Number.isSafeInteger(current.start) || current.start < 1 || !Number.isSafeInteger(current.stop) || current.stop < 1) fail('The current transfer configuration could not be safely determined.', { actual: JSON.stringify(current), recommendation: 'Check the transfer settings on the oscilloscope and inspect again.' });
  const changes = [];
  if (current.source !== 'CH1') {
    changes.push({ setting: 'source', from: current.source, to: 'CH1' });
    return Object.freeze({ identity: Object.freeze(identity), preflight: Object.freeze({ current, acquisitionState, acquisitionCount, availableRecordLength: null, proposed: { source: 'CH1', encoding: current.encoding, resolution: current.resolution, start: current.start, stop: current.stop }, changes, needsConfiguration: true, partial: false, reason: 'CH1 record length is available after CH1 is selected as the transfer source. Approve that change, then inspect again.' }) });
  }
  const composition = (await query('DATA:COMPOSITION?')).toUpperCase();
  const availableCompositions = (await query('DATA:COMPOSITION:AVAILABLE?')).toUpperCase().split(',').map(value => value.trim());
  if (!['COMPOSITE_YT', 'SINGULAR_YT'].includes(composition) || !availableCompositions.includes(composition)) fail('The current waveform composition is unavailable or is not a single Y-versus-time waveform.', { command: 'DATA:COMPOSITION?', expected: 'available COMPOSITE_YT or SINGULAR_YT', actual: composition, available: availableCompositions, recommendation: 'Choose an available YT transfer composition on the oscilloscope, then inspect again.' });
  const metadata = { channel: current.source, acquisitionState, acquisitionCount, dataStart: current.start, dataStop: current.stop, composition, availableCompositions };
  for (const [key, field] of Object.entries(fields)) {
    const response = await query(`WFMOUTPRE:${field}?`);
    metadata[key] = numeric.has(key) ? Number(response) : key === 'encoding' && /^BIN(?:ARY)?$/i.test(response) ? 'BIN' : key === 'pointOrder' && /^LIN(?:EAR)?$/i.test(response) ? 'LINEAR' : response;
  }
  if (!Number.isSafeInteger(metadata.recordLength) || metadata.recordLength < 16) fail('The available CH1 record length is unavailable or too short.', { command: 'WFMOUTPRE:RECORDLENGTH?', actual: String(metadata.recordLength), recommendation: 'Check CH1 and inspect again.' });
  const targetStop = Math.min(metadata.recordLength, 100000);
  if (!['RIBINARY', 'SRIBINARY', 'RPBINARY', 'SRPBINARY', 'FASTEST'].includes(current.encoding)) changes.push({ setting: 'encoding', from: current.encoding, to: 'RIBINARY' });
  if (current.start !== 1) changes.push({ setting: 'start', from: current.start, to: 1 });
  if (current.stop !== targetStop) changes.push({ setting: 'stop', from: current.stop, to: targetStop });
  const proposed = { source: 'CH1', encoding: changes.some(change => change.setting === 'encoding') ? 'RIBINARY' : current.encoding, resolution: current.resolution, start: 1, stop: targetStop };
  const preflight = { current, acquisitionState, acquisitionCount, availableRecordLength: metadata.recordLength, proposed, changes, needsConfiguration: changes.length > 0, partial: metadata.recordLength > targetStop };
  if (!changes.length) {
    if (metadata.encoding.toUpperCase() !== 'BIN' || metadata.pointOrder.toUpperCase() !== 'LINEAR') fail('Unsupported oscilloscope transfer encoding or sample order.', { expected: 'binary, linear', actual: `${metadata.encoding}, ${metadata.pointOrder}` });
    try { validateTekDpo2000bPreamble(metadata); } catch (error) { fail(error.message, { stage: 'waveform preamble', recommendation: 'Check CH1 waveform format and inspect again.' }); }
    if (metadata.points < 16 || metadata.points > targetStop || (current.resolution === 'FULL' && metadata.points !== targetStop)) fail('The oscilloscope reported an unexpected waveform point count.', { command: 'WFMOUTPRE:NR_PT?', expected: String(targetStop), actual: String(metadata.points), recommendation: 'Inspect the waveform again.' });
  }
  if (!stopped(await query('ACQUIRE:STATE?')) || await query('ACQUIRE:NUMACQ?') !== acquisitionCount || (await query('DATA:SOURCE?')).toUpperCase() !== current.source) fail('Instrument acquisition or source changed during inspection.', { recommendation: 'Freeze the waveform and inspect again.' });
  return Object.freeze({ identity: Object.freeze(identity), metadata: Object.freeze(metadata), preflight: Object.freeze(preflight) });
}
