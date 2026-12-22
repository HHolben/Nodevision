// Read-only model-specific inspection. The caller must supply an already
// authorized, bounded transport; this module cannot open a device or grant access.
import { classifyAfg3102Identity } from './TekAfg3102Capabilities.mjs';

function line(bytes) {
  if (!(bytes instanceof Uint8Array) || bytes.length > 1024) throw Error('Invalid or oversized AFG3102 response.');
  const value = new TextDecoder().decode(bytes);
  if (!/^[\x20-\x7e]+\r?\n$/.test(value)) throw Error('Malformed AFG3102 response.');
  return value.trim().replace(/^:[A-Za-z0-9:]+\s+/, '');
}
function number(value, label) {
  if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[Ee][+-]?\d+)?$/.test(value)) throw Error(`Malformed ${label} readback.`);
  const n = Number(value); if (!Number.isFinite(n)) throw Error(`Invalid ${label} readback.`); return n;
}
export async function inspectAfg3102(transport, { signal } = {}) {
  if (typeof transport?.request !== 'function') throw TypeError('An authorized instrument transport is required.');
  const query = async command => line(await transport.request(command, { signal, limit: 1024 }));
  const fields = (await query('*IDN?')).replace(/^:/, '').split(',').map(field => field.trim());
  if (fields.length !== 4 || fields.some(field => !field) || !classifyAfg3102Identity({ manufacturer:fields[0], model:fields[1] })) throw Error('Selected instrument is not an identified Tektronix AFG3102.');
  const channels = [];
  for (const n of [1, 2]) {
    const state = await query(`OUTP${n}:STAT?`);
    if (!['0', '1'].includes(state)) throw Error(`Malformed CH${n} output-state readback.`);
    const shape = await query(`SOUR${n}:FUNC?`);
    const frequencyHz = number(await query(`SOUR${n}:FREQ?`), 'frequency');
    const amplitude = number(await query(`SOUR${n}:VOLT?`), 'amplitude');
    const amplitudeUnit = await query(`SOUR${n}:VOLT:UNIT?`);
    if (!['VPP','VRMS','DBM'].includes(amplitudeUnit.toUpperCase())) throw Error('Malformed amplitude-unit readback.');
    const offsetV = number(await query(`SOUR${n}:VOLT:OFFS?`), 'offset');
    const load = number(await query(`OUTP${n}:IMP?`), 'load');
    channels.push(Object.freeze({ channel:`CH${n}`, enabled:state === '1', shape, frequencyHz, amplitude, amplitudeUnit:amplitudeUnit.toUpperCase(), offsetV, load }));
  }
  return Object.freeze({ identity:Object.freeze({ manufacturer:fields[0], model:fields[1], serialNumber:fields[2], firmware:fields[3] }), channels:Object.freeze(channels) });
}
