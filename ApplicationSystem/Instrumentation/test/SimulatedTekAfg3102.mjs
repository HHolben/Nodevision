// Deterministic read-only protocol double. It deliberately implements only the
// queries used by inspection; it does not simulate upload or physical output.
export function createSimulatedTekAfg3102({ identity = 'TEKTRONIX,AFG3102,SIMULATED,SCPI:99.0 FV:2.0', overrides = {} } = {}) {
  let connected = true, closed = false;
  const requests = [], defaults = { '*IDN?': identity };
  for (const n of [1,2]) Object.assign(defaults, { [`OUTP${n}:STAT?`]:'0', [`SOUR${n}:FUNC?`]:'SIN', [`SOUR${n}:FREQ?`]:'1000', [`SOUR${n}:VOLT?`]:'1', [`SOUR${n}:VOLT:UNIT?`]:'VPP', [`SOUR${n}:VOLT:OFFS?`]:'0', [`OUTP${n}:IMP?`]:'50' });
  const replies = { ...defaults, ...overrides };
  return Object.freeze({ requests, disconnect() { connected = false; }, reconnect() { if (closed) throw Error('Transport closed.'); connected = true; },
    async exchange(command, { signal } = {}) {
      if (signal?.aborted) throw Error('Cancelled.');
      if (!connected || closed) throw Error('Instrument disconnected.');
      requests.push(command);
      if (!Object.hasOwn(replies, command)) throw Error('Unsupported simulated AFG3102 query.');
      const reply = typeof replies[command] === 'function' ? await replies[command]({ signal }) : replies[command];
      if (reply instanceof Error) throw reply;
      if (signal?.aborted) throw Error('Cancelled.');
      if (!connected || closed) throw Error('Instrument disconnected.');
      return new TextEncoder().encode(`${reply}\n`);
    }, async close() { closed = true; }
  });
}
