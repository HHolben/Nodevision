// The workspace may request a review, but only the independent review origin
// can authorize communication with the instrument.
export const identificationCancelledMessage = 'Identification cancelled. Device cleanup may still be in progress; the device is unavailable until it finishes.';
export function createBrowserUsbIdentifier({ fetchRequest = globalThis.fetch, openWindow = (...args) => globalThis.open(...args), delay = ms => new Promise(resolve => setTimeout(resolve, ms)), operation = 'identification' } = {}) {
  if (!['identification', 'afg-inspection'].includes(operation)) throw TypeError('Unsupported instrument operation.');
  const base = operation === 'identification' ? '/api/instrumentation/usb-identification' : '/api/instrumentation/usb-afg-inspection';
  return async function identify(source, instanceId, { signal, onStatus = () => {} } = {}) {
    if (!/^usbtmc-[a-f0-9]{48}$/.test(source) || instanceId !== `usbtmc-discovery:${source.slice(7)}`) throw Error('Select a currently detected USBTMC instrument.');
    if (signal?.aborted) throw Error('Identification cancelled.');
    // This call must run synchronously in the user's button click, before fetch.
    const popup = openWindow('about:blank', '_blank');
    if (!popup) throw Error('The instrument review window was blocked. Allow pop-ups for Nodevision and try again.');
    try { popup.opener = null; } catch { /* Browser may already isolate the opener. */ }
    let id, terminal = false;
    const headers = { 'Content-Type': 'application/json' };
    const readBody = async response => { try { return await response.json(); } catch { throw Error(`Identification service returned an invalid response (HTTP ${response.status}).`); } };
    const check = (response, body) => { if (!response.ok) throw Error(typeof body?.error === 'string' && body.error.length <= 512 ? body.error : `Identification service unavailable (HTTP ${response.status}).`); };
    const request = async (url, options) => {
      const controller = new AbortController(), abort = () => controller.abort();
      signal?.addEventListener('abort', abort, { once: true });
      const timer = setTimeout(abort, 10000);
      try { if (signal?.aborted) throw Error('Identification cancelled.'); return await fetchRequest(url, { ...options, signal: controller.signal }); }
      catch (error) { if (controller.signal.aborted) throw Error(signal?.aborted ? 'Identification cancelled.' : 'Identification service timed out.'); throw error; }
      finally { clearTimeout(timer); signal?.removeEventListener('abort', abort); }
    };
    try {
      const response = await request(base, { method: 'POST', credentials: 'same-origin', cache: 'no-store', headers, body: JSON.stringify({ id: source, instanceId }) });
      const proposal = await readBody(response); check(response, proposal);
      if (typeof proposal.id !== 'string' || !/^[a-f0-9]{48}$/.test(proposal.id)) throw Error('Invalid instrument review session.');
      id = proposal.id;
      const url = new URL(proposal.launchUrl);
      if (url.protocol !== 'http:' || !/^nodevision-instrument-[a-f0-9]{32}\.localhost$/.test(url.hostname) || !url.port || !/^\/launch\/[a-f0-9]{64}$/.test(url.pathname) || url.search || url.hash || url.username || url.password) throw Error('Invalid instrument review address.');
      if (signal?.aborted || popup.closed) throw Error('Identification cancelled.');
      popup.location.replace(url.href);
      const deadline = Date.now() + 120000;
      while (Date.now() < deadline) {
        // COOP may sever the WindowProxy when the isolated page opens, causing
        // popup.closed to report true even though the review is still visible.
        if (signal?.aborted) throw Error('Identification cancelled.');
        const response = await request(`${base}/${id}`, { credentials: 'same-origin', cache: 'no-store' });
        const body = await readBody(response); check(response, body);
        if (signal?.aborted) throw Error('Identification cancelled.');
        if (body.state === 'completed') {
          terminal = true;
          if (!body.result || typeof body.result !== 'object' || Array.isArray(body.result)) throw Error('Invalid identification result.');
          return Object.freeze({ ...body.result, reviewSessionId:id });
        }
        if (body.state === 'cancelled') { terminal = true; throw Error(identificationCancelledMessage); }
        if (body.state === 'failed') { terminal = true; throw Error(typeof body.error === 'string' && body.error.length <= 512 ? body.error : 'Identification failed.'); }
        if (body.state === 'awaiting-approval') onStatus(operation === 'identification' ? 'Approve Identify Instrument in the separate instrument review window.' : 'Approve Inspect Configuration in the separate instrument review window.');
        else if (body.state === 'communicating') onStatus('Communicating with the selected instrument…');
        else throw Error('Invalid instrument identification status.');
        await delay(400);
      }
      throw Error('Instrument identification timed out. Try again.');
    } finally {
      if (id && !terminal) void fetchRequest(`${base}/${id}/cancel`, { method: 'POST', credentials: 'same-origin', cache: 'no-store', headers, body: '{}' }).catch(() => {});
      try { popup.close(); } catch { /* Already closed. */ }
    }
  };
}
