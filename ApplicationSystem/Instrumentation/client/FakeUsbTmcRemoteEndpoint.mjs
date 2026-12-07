// Nodevision/ApplicationSystem/Instrumentation/client/FakeUsbTmcRemoteEndpoint.mjs
// Use the opt-in simulation bridge to exercise a disposable socket and descriptor worker.
import { createInstrumentTransport } from '../InstrumentTransport.mjs';

export async function openFakeUsbTmcRemoteEndpoint(settings, signal) {
  const base = new URL('fake-usbtmc/', location.href);
  const uncertain = error => Object.assign(Error('Simulated worker startup cleanup is unconfirmed.', { cause: error }), { cleanupFailed: true });
  let token;
  try {
    const response = await fetch(new URL('open', base), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(settings), signal });
    if (!response.ok) throw Error('Simulated USBTMC worker could not start.');
    ({ token } = await response.json());
    if (!/^[a-f0-9]{48}$/.test(token || '')) throw Error('Invalid simulated worker session.');
  } catch (error) { throw uncertain(error); }
  const endpoint = new URL(token, base); let closed = false;
  async function close() { if (closed) return; closed = true; const result = await fetch(endpoint, { method: 'DELETE' }); if (!result.ok) throw Error('Simulated worker cleanup unconfirmed.'); }
  if (signal?.aborted) { try { await close(); } catch (error) { throw uncertain(error); } throw Error('Simulated worker request cancelled.'); }
  return createInstrumentTransport({
    async exchange(command, { signal: requestSignal, maxBytes }) {
      const result = await fetch(`${endpoint}/query`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ command }), signal: requestSignal });
      if (!result.ok) throw Error('Simulated USBTMC worker query failed.');
      const data = new Uint8Array(await result.arrayBuffer()); if (data.length > maxBytes) throw Error('Simulated worker response exceeds limit.'); return data;
    }, close
  });
}
