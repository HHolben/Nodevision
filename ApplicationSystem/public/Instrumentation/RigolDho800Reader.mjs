// Query-only DHO804/DHO814 stopped-screen BYTE reader. Physical behavior remains unverified.
// RIGOL DHO800/DHO900 Programming Guide, sections 3.12.1, 3.27.3 and 3.28.
const textDecoder = new TextDecoder('utf-8', { fatal: true });

export async function readRigolDho800Waveform(transport, { channel, model, serial, signal } = {}) {
  if (!/^CH[1-4]$/.test(channel || '') || !['DHO804', 'DHO814'].includes(model) || !/^[A-Za-z0-9._-]{1,64}$/.test(serial || '') || typeof transport?.request !== 'function') throw TypeError('A selected DHO804/DHO814 identity and channel are required.');
  const query = async command => {
    const value = textDecoder.decode(await transport.request(command, { signal, limit: 2048 })).trim();
    if (!value || /[^\x20-\x7e]/.test(value)) throw Error('Invalid Rigol text response.'); return value;
  };
  const id = (await query('*IDN?')).split(',').map(part => part.trim());
  if (id.length !== 4 || id[0].toUpperCase() !== 'RIGOL TECHNOLOGIES' || id[1].toUpperCase() !== model || id[2] !== serial || !id[3]) throw Error('Rigol identity does not match the selected instrument.');
  const state = await query(':TRIG:STAT?'), source = await query(':WAV:SOUR?'), mode = await query(':WAV:MODE?'), format = await query(':WAV:FORM?');
  if (state.toUpperCase() !== 'STOP' || source.toUpperCase() !== `CHAN${channel.slice(2)}` || mode.toUpperCase() !== 'NORM' || format.toUpperCase() !== 'BYTE') throw Error('Select a stopped channel with NORM and BYTE transfer before reading.');
  const preambleText = await query(':WAV:PRE?'), fields = preambleText.split(',');
  if (fields.length !== 10 || fields.some(field => !/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(field.trim()))) throw Error('Invalid Rigol waveform preamble.');
  const [encoding, type, points, count, interval, origin, xReference, yIncrement, yOrigin, yReference] = fields.map(Number);
  if (![encoding, type, points, count, interval, origin, xReference, yIncrement, yOrigin, yReference].every(Number.isFinite) || encoding !== 0 || type !== 0 || !Number.isSafeInteger(points) || points < 1 || points > 1000 || !Number.isSafeInteger(count) || count < 1 || interval <= 0 || !Number.isFinite(1 / interval) || !Number.isFinite(origin + (points - 1) * interval) || xReference !== 0 || yIncrement === 0) throw Error('Unsupported or invalid Rigol waveform preamble.');
  const block = await transport.request(':WAV:DATA?', { signal, limit: points + 16 });
  if (!(block instanceof Uint8Array) || block.length < 3 || block[0] !== 35 || block[1] < 49 || block[1] > 57) throw Error('Invalid Rigol waveform block.');
  const digits = block[1] - 48, start = 2 + digits;
  if (block.length < start) throw Error('Incomplete Rigol waveform header.');
  let length = 0; for (let i = 2; i < start; i++) { if (block[i] < 48 || block[i] > 57) throw Error('Invalid Rigol waveform length.'); length = length * 10 + block[i] - 48; }
  const end = start + length;
  if (length !== points || end > block.length || !((block.length === end + 1 && block[end] === 10) || (block.length === end + 2 && block[end] === 13 && block[end + 1] === 10))) throw Error('Incomplete or inconsistent Rigol waveform data.');
  const raw = block.slice(start, end), volts = Float64Array.from(raw, code => (code - yOrigin - yReference) * yIncrement);
  if (volts.some(value => !Number.isFinite(value))) throw Error('Non-finite Rigol waveform voltage.');
  if ((await query(':TRIG:STAT?')).toUpperCase() !== 'STOP' || (await query(':WAV:SOUR?')).toUpperCase() !== source.toUpperCase() ||
      (await query(':WAV:MODE?')).toUpperCase() !== 'NORM' || (await query(':WAV:FORM?')).toUpperCase() !== 'BYTE' || await query(':WAV:PRE?') !== preambleText) throw Error('Rigol state, source or preamble changed during transfer.');
  const calibration = Object.freeze({ xIncrement: interval, xZero: origin, xReference, yIncrement, yOrigin, yReference, format: 'BYTE', mode: 'NORM', count });
  return Object.freeze({ identity: Object.freeze({ manufacturer: id[0], model: id[1], serial: id[2], firmware: id[3] }),
    waveform: Object.freeze({ channel, frames: points, sampleRate: 1 / interval, raw, volts, calibration }) });
}
