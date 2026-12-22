// The workspace only proposes operations. Each fixed instrument operation and
// acquisition release requires approval on the independent review origin.
export function createBrowserUsbWaveform({ fetchRequest = globalThis.fetch, openWindow = (...args) => globalThis.open(...args), delay = ms => new Promise(resolve => setTimeout(resolve, ms)) } = {}) {
  return async function waveform(source, instanceId, operation, documentId, documentRevision, { inspectionId, signal, onStatus = () => {} } = {}) {
    if (!/^usbtmc-[a-f0-9]{48}$/.test(source) || instanceId !== `usbtmc-discovery:${source.slice(7)}`) throw Error('Select a currently detected USBTMC instrument.');
    if (!['inspect', 'acquire', 'configure'].includes(operation) || typeof documentId !== 'string' || !documentId || !Number.isSafeInteger(documentRevision) || documentRevision < 0 || (operation !== 'inspect' && !/^[a-f0-9]{48}$/.test(inspectionId || ''))) throw Error('Inspect the selected instrument before this waveform operation.');
    if (signal?.aborted) throw Error('Waveform operation cancelled.');
    // Open in the original user gesture, before any asynchronous request.
    const popup = openWindow('about:blank', '_blank');
    if (!popup) throw Error('The instrument review window was blocked. Allow pop-ups for Nodevision and try again.');
    try { popup.opener = null; } catch {}
    let id, terminal = false;
    const headers = { 'Content-Type': 'application/json' };
    const request = async (url, options) => {
      const controller = new AbortController(), abort = () => controller.abort();
      signal?.addEventListener('abort', abort, { once: true });
      const timer = setTimeout(abort, 10000);
      try {
        if (signal?.aborted) throw Error('Waveform operation cancelled.');
        const response = await fetchRequest(url, { ...options, signal: controller.signal });
        let body; try { body = await response.json(); } catch { throw Error(`Instrument service returned an invalid response (HTTP ${response.status}).`); }
        if (!response.ok) throw Error(typeof body?.error === 'string' && body.error.length <= 512 ? body.error : `Instrument service unavailable (HTTP ${response.status}).`);
        return body;
      } catch (error) { if (controller.signal.aborted) throw Error(signal?.aborted ? 'Waveform operation cancelled.' : 'Instrument service timed out.'); throw error; }
      finally { clearTimeout(timer); signal?.removeEventListener('abort', abort); }
    };
    try {
      const payload = { id: source, instanceId, operation, documentId, documentRevision, ...(operation !== 'inspect' ? { inspectionId } : {}) };
      const proposal = await request('/api/instrumentation/usb-waveform', { method: 'POST', credentials: 'same-origin', cache: 'no-store', headers, body: JSON.stringify(payload) });
      if (!/^[a-f0-9]{48}$/.test(proposal?.id || '')) throw Error('Invalid instrument review session.');
      id = proposal.id;
      const url = new URL(proposal.launchUrl);
      if (url.protocol !== 'http:' || !/^nodevision-instrument-[a-f0-9]{32}\.localhost$/.test(url.hostname) || !url.port || !/^\/launch\/[a-f0-9]{64}$/.test(url.pathname) || url.search || url.hash || url.username || url.password) throw Error('Invalid instrument review address.');
      if (signal?.aborted || popup.closed) throw Error('Waveform operation cancelled.');
      popup.location.replace(url.href);
      const deadline = Date.now() + 180000;
      while (Date.now() < deadline) {
        if (signal?.aborted) throw Error('Waveform operation cancelled.');
        const body = await request(`/api/instrumentation/usb-waveform/${id}`, { credentials: 'same-origin', cache: 'no-store' });
        if (signal?.aborted) throw Error('Waveform operation cancelled.');
        if (body.state === 'completed') { terminal = true; if (!body.result || typeof body.result !== 'object' || Array.isArray(body.result)) throw Error('Invalid instrument result.'); return body.result; }
        if (body.state === 'cancelled') { terminal = true; throw Error('Waveform operation cancelled.'); }
        if (body.state === 'failed') { terminal = true; const error = Error(typeof body.error === 'string' && body.error.length <= 512 ? body.error : 'Instrument operation failed.'); error.diagnostics = body.diagnostics; throw error; }
        if (body.state === 'awaiting-approval') onStatus(`Approve ${operation === 'inspect' ? 'waveform inspection' : operation === 'configure' ? 'the transfer format change' : 'waveform acquisition'} in the separate instrument review window.`);
        else if (body.state === 'communicating') onStatus('Communicating with the selected instrument…');
        else if (body.state === 'awaiting-release') onStatus('Release the acquired waveform in the instrument review window to see its calibrated preview here.');
        else throw Error('Invalid instrument operation status.');
        await delay(400);
      }
      throw Error('Instrument operation timed out. Try again.');
    } finally {
      if (id && !terminal) void fetchRequest(`/api/instrumentation/usb-waveform/${id}/cancel`, { method: 'POST', credentials: 'same-origin', cache: 'no-store', headers, body: '{}' }).catch(() => {});
      try { popup.close(); } catch {}
    }
  };
}
