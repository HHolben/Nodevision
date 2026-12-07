// Nodevision/ApplicationSystem/Instrumentation/FakeUsbTmcEndpoint.mjs
// A hardware-free injected endpoint exercises the trusted opener and bounded framed query transport.
import { createTrustedUsbTmcOpener } from './TrustedUsbTmcOpener.mjs';
import { createFramedInstrumentExchange } from './FramedInstrumentExchange.mjs';
import { createInstrumentTransport } from './InstrumentTransport.mjs';
import { isTekReadOnlyQuery } from './TekReadOnlyQueries.mjs';

export async function openFakeUsbTmcEndpoint(replies, signal) {
  const encoder = new TextEncoder(), decoder = new TextDecoder('utf-8', { fatal: true });
  const endpoint = Object.freeze({ node: '/dev/usbtmc0', driver: 'usbtmc', interfaceNumber: '00', nodeDevice: 1, nodeInode: 2, deviceNumber: 3 });
  let closed = false, response = new Uint8Array(), cursor = 0;
  const opener = createTrustedUsbTmcOpener({ endpointId: 'simulated-selection', discovery: { resolve: async id => { if (id !== 'simulated-selection') throw Error('Fake selection expired.'); return endpoint; } },
    authorize: () => !signal.aborted, openDescriptor: async () => ({ fd: 42, close: async () => {} }),
    statDescriptor: async () => ({ isCharacterDevice: () => true, dev: 1, ino: 2, rdev: 3 }),
    createBackend: async () => ({
      async write(bytes, options) {
        if (closed || options.signal?.aborted) throw Error('Fake endpoint closed.');
        const text = decoder.decode(bytes); if (!text.endsWith('\n')) throw Error('Invalid fake query.');
        const command = text.slice(0, -1); if (!isTekReadOnlyQuery(command) || !Object.hasOwn(replies, command)) throw Error('Unexpected fake Tek query.');
        const value = replies[command]; response = value instanceof Uint8Array ? value : encoder.encode(`${value}\n`); cursor = 0;
      },
      async read(options) {
        if (closed || options.signal?.aborted) throw Error('Fake endpoint closed.');
        const end = Math.min(response.length, cursor + Math.min(options.maxBytes, 1024)), chunk = response.slice(cursor, end); cursor = end; return chunk;
      },
      async close() { closed = true; }
    }) });
  const backend = await opener(endpoint, { signal });
  return Object.freeze({ transport: createInstrumentTransport(createFramedInstrumentExchange(backend)), get closed() { return closed; } });
}
