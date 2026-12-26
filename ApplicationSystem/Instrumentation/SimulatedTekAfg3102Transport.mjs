// An in-memory byte-stream instrument, not a physical USBTMC provider.
// The command subset follows Tektronix 071-1639-04. The numerical restrictions
// here are conservative and are not evidence of physical compatibility.
const enc = new TextEncoder(), dec = new TextDecoder('ascii', { fatal:true });
const prefix = enc.encode('TRACE:DATA EMEMORY,');
const concat = (...chunks) => { const out = new Uint8Array(chunks.reduce((n, c) => n + c.length, 0)); let i = 0; for (const c of chunks) { out.set(c, i); i += c.length; } return out; };
const block = data => { const n = String(data.length); return concat(enc.encode(`#${n.length}${n}`), data); };
function parseBlock(bytes) {
  if (bytes[0] !== 35 || bytes[1] < 49 || bytes[1] > 57) throw Error('Malformed block header.');
  const digits = bytes[1] - 48, header = 2 + digits, rawLength = dec.decode(bytes.subarray(2, header));
  if (!new RegExp(`^[0-9]{${digits}}$`).test(rawLength)) throw Error('Malformed block length.');
  const length = Number(rawLength);
  if (length < 4 || length > 262144 || length % 2 || bytes.length !== header + length) throw Error('Invalid waveform length or incomplete block.');
  const data = bytes.slice(header); for (let i = 0; i < data.length; i += 2) if ((data[i] * 256 + data[i + 1]) > 16382) throw Error('Waveform code is outside the supported range.');
  return data;
}
const defaultChannel = () => ({ enabled:false, shape:'SIN', frequency:1000, amplitude:1, unit:'VPP', offset:0, load:50 });
export function createSimulatedTekAfg3102Transport({ identity = 'TEKTRONIX,AFG3102,SIMULATED,SCPI:99.0 FV:2.0' } = {}) {
  if (typeof identity !== 'string' || !/^[\x20-\x7e]{1,256}$/.test(identity)) throw TypeError('Invalid simulated identity.');
  let connected = true, generation = 0, owned = false, waveform = new Uint8Array([0x1f,0xff,0x1f,0xff]), errors = [];
  const channels = [defaultChannel(), defaultChannel()], commands = [], faults = new Map(), replies = new Map();
  const addError = (number, description) => { if (errors.length < 64) errors.push(`${number},"${description}"`); };
  const emit = text => enc.encode(`${text}\n`);
  function handle(bytes) {
    if (bytes.length >= prefix.length && prefix.every((v,i) => bytes[i] === v)) {
      commands.push('TRACE:DATA EMEMORY,<binary>');
      const body = bytes.subarray(prefix.length, bytes.at(-1) === 10 ? bytes.length - 1 : bytes.length);
      try { waveform = parseBlock(body); } catch (error) { addError(-222, 'Data out of range'); throw error; }
      return null;
    }
    if (bytes.at(-1) !== 10 || bytes.length > 160) throw Error('Invalid simulated instrument request.');
    const command = dec.decode(bytes.subarray(0, -1)).toUpperCase(); commands.push(command);
    if (replies.has(command)) return emit(replies.get(command));
    if (command === '*IDN?') return emit(identity);
    if (command === '*OPC?') return emit('1');
    if (command === 'SYST:ERR?') return emit(errors.shift() || '0,"No error"');
    if (command === 'TRACE:DATA? EMEMORY') return concat(block(waveform), new Uint8Array([10]));
    if (command === 'TRACE:POIN? EMEMORY') return emit(String(waveform.length / 2));
    if (/^SOUR[12]:(?:FREQ|VOLT):CONC\?$/.test(command)) return emit('0');
    if (/^SOUR[12]:(?:BURST|AM|FM|PM|FSK|PWM):STAT\?$/.test(command)) return emit('0');
    if (/^SOUR[12]:FREQ:MODE\?$/.test(command)) return emit('CW');
    if (/^SOUR[12]:COMB:FEED\?$/.test(command)) return emit('""');
    if (/^OUTP[12]:POL\?$/.test(command)) return emit('NORM');
    let m = /^(OUTP|SOUR)([12]):(STAT|IMP|FUNC|FREQ|VOLT|VOLT:UNIT|VOLT:OFFS)(\?)?(?: (.+))?$/.exec(command);
    if (!m) { addError(-113, 'Undefined header'); throw Error(`Unsupported simulated command: ${command}`); }
    const [, root, index, field, query, raw] = m, c = channels[Number(index) - 1];
    if (!((root === 'OUTP' && ['STAT','IMP'].includes(field)) || (root === 'SOUR' && ['FUNC','FREQ','VOLT','VOLT:UNIT','VOLT:OFFS'].includes(field)))) { addError(-113, 'Undefined header'); throw Error('Unsupported simulated command.'); }
    const key = { STAT:'enabled', IMP:'load', FUNC:'shape', FREQ:'frequency', VOLT:'amplitude', 'VOLT:UNIT':'unit', 'VOLT:OFFS':'offset' }[field];
    if (query && raw === undefined) return emit(field === 'STAT' ? (c.enabled ? '1' : '0') : field === 'IMP' && c.load === 'INF' ? '9.9E+37' : String(c[key]));
    if (query || raw === undefined) { addError(-109, 'Missing parameter'); throw Error('Malformed simulated command.'); }
    let value = raw;
    if (field === 'STAT') { if (!['ON','OFF'].includes(raw)) throw Error('Invalid output state.'); value = raw === 'ON'; }
    else if (field === 'FUNC') { if (!['SIN','EMEMORY'].includes(raw)) throw Error('Unsupported waveform selection.'); value = raw === 'EMEMORY' ? 'EMEM' : raw; }
    else if (field === 'VOLT:UNIT') { if (raw !== 'VPP') throw Error('Only VPP is simulated.'); }
    else if (field === 'IMP') { if (raw === 'INFINITY') value = 'INF'; else if (raw === '50') value = 50; else throw Error('Unsupported simulated load.'); }
    else {
      if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:E[+-]?\d+)?$/.test(raw)) throw Error('Malformed numerical value.');
      value = Number(raw); if (!Number.isFinite(value)) throw Error('Invalid numerical value.');
      if (field === 'FREQ' && (value < .001 || value > 50e6)) throw Error('Frequency out of range.');
      const maxVoltage = c.load === 'INF' ? 10 : 5, maxVpp = c.load === 'INF' ? 20 : 10, minVpp = c.load === 'INF' ? .04 : .02;
      const amplitude = field === 'VOLT' ? value : c.amplitude, offset = field === 'VOLT:OFFS' ? value : c.offset;
      if (['VOLT','VOLT:OFFS'].includes(field) && (amplitude < minVpp || amplitude > maxVpp || Math.abs(offset) + amplitude / 2 > maxVoltage)) throw Error('Amplitude and offset exceed simulated safe limits.');
    }
    c[key] = value; return null;
  }
  return Object.freeze({
    get commands() { return [...commands]; },
    snapshot() { return { identity, connected, generation, channels:channels.map(c => ({ ...c })), waveform:waveform.slice(), errors:[...errors] }; },
    setFault(command, fault) { if (fault == null) faults.delete(command); else faults.set(command, fault); },
    setReply(command, value) { if (value == null) replies.delete(command); else if (typeof command === 'string' && command.endsWith('?') && typeof value === 'string' && /^[\x20-\x7e]{1,128}$/.test(value)) replies.set(command,value); else throw Error('Invalid simulated response override.'); },
    disconnect() { connected = false; generation++; },
    reconnect() { connected = true; generation++; },
    replace(newIdentity) { if (typeof newIdentity !== 'string' || !/^[\x20-\x7e]{1,256}$/.test(newIdentity)) throw Error('Invalid identity.'); identity = newIdentity; generation++; },
    open() {
      if (!connected || owned) throw Error('Simulated instrument unavailable or busy.');
      owned = true; const openedGeneration = generation; let closed = false, response = new Uint8Array(), position = 0;
      const check = signal => { if (signal?.aborted) throw Error('Simulated operation cancelled.'); if (closed || !connected || generation !== openedGeneration) throw Error('Simulated instrument disconnected or replaced.'); };
      return Object.freeze({
        async write(bytes, { signal } = {}) {
          check(signal); if (!(bytes instanceof Uint8Array)) throw TypeError('Byte request required.');
          const label = bytes.length >= prefix.length && prefix.every((v,i) => bytes[i] === v) ? 'upload' : dec.decode(bytes).trim().toUpperCase();
          const fault = faults.get(label); if (fault === 'disconnect') { connected = false; generation++; check(signal); }
          if (fault === 'timeout') return new Promise((resolve, reject) => { const abort = () => reject(Error('Simulated operation cancelled or timed out.')); signal?.addEventListener('abort', abort, { once:true }); if (signal?.aborted) abort(); });
          if (fault === 'reject') { addError(-221, 'Settings conflict'); throw Error('Simulated command rejection.'); }
          if (fault === 'partial-upload' && label === 'upload') throw Error('Simulated interrupted binary upload.');
          const reply = handle(bytes); response = reply || new Uint8Array(); position = 0;
          if (fault === 'malformed') response = emit('malformed');
          if (fault === 'truncated' && response.length) response = response.slice(0, -2);
        },
        async read({ signal, maxBytes } = {}) { check(signal); if (!Number.isSafeInteger(maxBytes) || maxBytes < 1) throw Error('Invalid read bound.'); const result = response.slice(position, position + Math.min(maxBytes, 4096)); position += result.length; return result; },
        async close() { if (closed) return; closed = true; owned = false; }
      });
    }
  });
}
