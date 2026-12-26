// A workspace may propose a discovered device; only the isolated review can approve the fixed query.
import { randomBytes } from 'node:crypto';
import { createFramedInstrumentExchange } from './FramedInstrumentExchange.mjs';
import { createLinuxUsbTmcEndpointOpener } from './LinuxUsbTmcDescriptorOperations.mjs';
import { startUsbIdentificationOrigin } from './UsbIdentificationOrigin.mjs';
import { classifyAfg3102Identity } from '../public/Instrumentation/TekAfg3102Capabilities.mjs';
import { inspectAfg3102 } from '../public/Instrumentation/TekAfg3102Inspection.mjs';

const text = value => typeof value === 'string' && /^[\x20-\x7e]{1,256}$/.test(value) ? value : null;
export function parseInstrumentIdentification(bytes) {
  let line;
  try { line = new TextDecoder('ascii', { fatal: true }).decode(bytes); } catch { throw Error('Malformed instrument identification response.'); }
  if (!/^[\x20-\x7e]+\r?\n$/.test(line)) throw Error('Malformed instrument identification response.');
  const fields = line.trimEnd().replace(/^:/, '').split(',').map(item => item.trim());
  if (fields.length !== 4 || fields.some(item => !text(item))) throw Error('Malformed instrument identification response.');
  const [manufacturer, model, serialNumber, firmware] = fields;
  const recognized = /^TEKTRONIX$/i.test(manufacturer) && /^DPO2004B$/i.test(model);
  const afg = classifyAfg3102Identity({ manufacturer, model });
  return Object.freeze({ manufacturer, model, serialNumber, firmware, connection: 'USB / USBTMC', communicationStatus: 'Identification query succeeded.', adapterCompatibility: recognized ? 'DPO2004B identification matches the Tektronix adapter; USB identity, enrollment and waveform compatibility still require verification.' : afg ? 'AFG3102 identified. Output operations require separate protected review; physical compatibility remains unverified.' : 'No compatible acquisition or output adapter confirmed for this instrument.' });
}
function diagnostic(error, item) {
  if (/not an identified Tektronix AFG3102/i.test(String(error?.message))) return 'The selected instrument did not identify as a Tektronix AFG3102; configuration inspection was not performed.';
  if (error?.cleanupFailed || /cleanup unconfirmed/i.test(String(error?.message))) return 'Identification ended but device cleanup could not be confirmed. Restart Nodevision before trying again.';
  if (item.timedOut) return 'Instrument identification timed out. Cleanup may still be in progress; this device cannot be retried until cleanup completes.';
  if (item.controller.signal.aborted) return 'Instrument identification was cancelled.';
  if (error?.code === 'EACCES' || error?.code === 'EPERM') return 'Permission denied opening the USBTMC device. Check operating-system device permissions.';
  if ((error?.code === 'ENOENT' && /^\/dev\/usbtmc\d+$/.test(error?.path || '')) || /changed|disappear|disconnect|stale/i.test(String(error?.message))) return 'The instrument disconnected or its selection changed. Refresh inputs and select it again.';
  if (/malformed|response exceeds|trailing|read exceeded/i.test(String(error?.message))) return 'The instrument returned an invalid or oversized identification response.';
  if (/already.*owned|busy/i.test(String(error?.message))) return 'The USBTMC device is in use. Close the other instrument application and try again.';
  if ((error?.code === 'ENOENT' && error?.path === '/usr/bin/python3') || /worker|spawn.*python3/i.test(String(error?.message))) return 'The USBTMC communication service could not start. Check that Python 3 is installed at /usr/bin/python3 and restart Nodevision.';
  return 'Could not communicate with the USBTMC instrument. Check the USB connection, driver and device permissions.';
}
export function createUsbIdentificationSessions({ discovery, startOrigin = startUsbIdentificationOrigin, makeOpener = createLinuxUsbTmcEndpointOpener, timeoutMs = 8000, lifetimeMs = 120000, activeDevices = new Set(), operation = 'identification' } = {}) {
  if (!['identification', 'afg-inspection'].includes(operation) || !discovery?.resolve || typeof startOrigin !== 'function' || typeof makeOpener !== 'function' || !Number.isSafeInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 60000 || !Number.isSafeInteger(lifetimeMs) || lifetimeMs < 1000) throw TypeError('Invalid USB identification dependencies.');
  const sessions = new Map(); let disposed = false;
  function lookup(id, credential) { const item = sessions.get(id); if (!item || item.credential !== credential || item.closed) throw Error('Identification session unavailable.'); return item; }
  async function close(item) { if (item.closed) return; item.closed = true; item.controller.abort(); sessions.delete(item.id); await item.origin?.close(); }
  const timer = setInterval(() => { for (const item of sessions.values()) if (Date.now() - item.created > lifetimeMs) void close(item); }, 1000); timer.unref?.();
  async function perform(item) {
    if (item.state !== 'awaiting-approval' || item.closed) throw Error('Identification already handled.');
    if (activeDevices.has(item.endpoint.deviceNumber)) { item.state = 'failed'; item.error = 'The instrument is busy or previous cleanup is not confirmed. Wait or restart Nodevision.'; return { ok: false, error: item.error }; }
    item.state = 'communicating'; activeDevices.add(item.endpoint.deviceNumber);
    const timeout = setTimeout(() => { item.timedOut = true; item.controller.abort(); }, timeoutMs);
    let abortListener;
    const aborted = new Promise(resolve => { abortListener = () => resolve({ error: Error('Identification interrupted; device cleanup may still be in progress.') }); item.controller.signal.addEventListener('abort', abortListener, { once: true }); if (item.controller.signal.aborted) abortListener(); });
    const work = (async () => {
      let channel, exchange, result, failure;
      try {
        const endpoint = await discovery.resolve(item.endpointId);
        if (item.controller.signal.aborted || endpoint !== item.endpoint) throw Error('Selected instrument changed.');
        const authorize = () => !disposed && !item.closed && item.state === 'communicating' && !item.controller.signal.aborted;
        const opener = makeOpener({ discovery, endpointId: item.endpointId, authorize, deploymentAccepted: authorize });
        channel = await opener(endpoint, { signal: item.controller.signal });
        exchange = createFramedInstrumentExchange(channel);
        if (!authorize()) throw Error('Identification cancelled.');
        if (operation === 'identification') {
          const response = await exchange.exchange('*IDN?', { signal: item.controller.signal, maxBytes: 1024 });
          if (!authorize()) throw Error('Identification cancelled.');
          result = parseInstrumentIdentification(response);
        } else {
          result = await inspectAfg3102({ request: async (command, { limit } = {}) => {
            if (!authorize()) throw Error('Inspection cancelled.');
            return exchange.exchange(command, { signal:item.controller.signal, maxBytes:limit });
          } }, { signal:item.controller.signal });
          if (!authorize()) throw Error('Inspection cancelled.');
        }
      } catch (error) { failure = error; }
      if (channel) {
        if (typeof channel.close !== 'function') failure = Object.assign(Error('USBTMC cleanup unconfirmed.'), { cleanupFailed: true });
        else try { await channel.close(); } catch { failure = Object.assign(Error('USBTMC cleanup unconfirmed.'), { cleanupFailed: true }); }
      }
      if (!failure?.cleanupFailed) activeDevices.delete(item.endpoint.deviceNumber);
      else if (!item.closed && ['failed', 'cancelled'].includes(item.state)) { item.state = 'failed'; item.error = diagnostic(failure, item); }
      return { result, error: failure };
    })();
    const outcome = await Promise.race([work, aborted]); clearTimeout(timeout); item.controller.signal.removeEventListener('abort', abortListener);
    if (item.state === 'cancelled' || item.closed) { item.result = null; return { ok: false, error: 'Identification cancelled.' }; }
    if (outcome.error) { item.state = 'failed'; item.error = diagnostic(outcome.error, item); item.result = null; return { ok: false, error: item.error }; }
    item.result = outcome.result; item.state = 'completed'; return { ok: true };
  }
  return Object.freeze({
    async create(credential, id, instanceId) {
      for (const previous of sessions.values()) if (['failed', 'completed', 'cancelled'].includes(previous.state) && sessions.size >= 8) void close(previous);
      if (disposed || typeof credential !== 'string' || !credential || !/^usbtmc-[a-f0-9]{48}$/.test(id || '') || instanceId !== `usbtmc-discovery:${id.slice(7)}` || sessions.size >= 8) throw Error('Invalid or unavailable instrument selection.');
      const endpointId = id.slice(7), endpoint = await discovery.resolve(endpointId);
      if (disposed || sessions.size >= 8 || endpoint.driver !== 'usbtmc' || !/^[0-9a-f]{4}$/.test(endpoint.vendor || '') || !/^[0-9a-f]{4}$/.test(endpoint.product || '')) throw Error('Selected USBTMC instrument is unavailable.');
      const item = { id: randomBytes(24).toString('hex'), credential, endpointId, endpoint, state: 'awaiting-approval', controller: new AbortController(), created: Date.now(), closed: false };
      sessions.set(item.id, item);
      const companion = async request => {
        if (!request || Object.keys(request).length !== 1 || typeof request.action !== 'string' || item.closed || Date.now() - item.created > lifetimeMs) throw Error('Invalid identification request.');
        if (request.action === 'describe' && item.state === 'awaiting-approval') return { name: [text(endpoint.manufacturer), text(endpoint.model)].filter(Boolean).join(' ') || 'USB instrument', vendor: endpoint.vendor, product: endpoint.product, serial: text(endpoint.serial) };
        if (request.action === 'approve') return perform(item);
        if (request.action === 'cancel') { if (!['completed', 'failed'].includes(item.state)) { item.controller.abort(); item.state = 'cancelled'; item.result = null; } return { ok: true }; }
        throw Error('Identification request unavailable.');
      };
      try { item.origin = await startOrigin({ companion, purpose:operation }); if (item.closed || disposed) { await item.origin.close(); throw Error('Identification session unavailable.'); } return { id: item.id, launchUrl: item.origin.launchUrl }; }
      catch (error) { await close(item); throw error; }
    },
    status(id, credential) { const item = lookup(id, credential); return { state: item.state, ...(item.state === 'completed' ? { result: item.result } : {}), ...(item.state === 'failed' ? { error: item.error } : {}) }; },
    async binding(id, credential, source, instanceId) {
      const item = lookup(id, credential);
      if (operation !== 'identification' || item.state !== 'completed' || Date.now() - item.created > lifetimeMs || source !== `usbtmc-${item.endpointId}` || instanceId !== `usbtmc-discovery:${item.endpointId}` || await discovery.resolve(item.endpointId) !== item.endpoint || item.closed || item.state !== 'completed') throw Error('Identification is stale or does not match the selected instrument.');
      return Object.freeze({ endpoint:item.endpoint, endpointId:item.endpointId, identity:item.result });
    },
    cancel(id, credential) { const item = lookup(id, credential); if (!['completed', 'failed'].includes(item.state)) { item.controller.abort(); item.state = 'cancelled'; item.result = null; } },
    async dispose() { if (disposed) return; disposed = true; clearInterval(timer); await Promise.all([...sessions.values()].map(close)); }
  });
}
