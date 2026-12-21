// Isolated, one-operation reviews for the selected DPO2004B. The workspace can
// propose operations; only a direct interaction on the separate origin approves
// communication and, independently, release of captured samples.
import { randomBytes } from 'node:crypto';
import { createFramedInstrumentExchange } from './FramedInstrumentExchange.mjs';
import { createInstrumentTransport } from './InstrumentTransport.mjs';
import { createLinuxUsbTmcEndpointOpener } from './LinuxUsbTmcDescriptorOperations.mjs';
import { startUsbIdentificationOrigin } from './UsbIdentificationOrigin.mjs';
import { createNativeTekUsbTmcEnrollment } from './native/NativeTekUsbTmcEnrollment.mjs';
import { inspectTekWaveform } from '../public/Instrumentation/TekWaveformInspection.mjs';
import { isTekReadOnlyQuery } from './TekReadOnlyQueries.mjs';

const token = () => randomBytes(24).toString('hex');
const cleanText = s => typeof s === 'string' && s.length > 0 && s.length <= 512 && !/[\u0000-\u001f\u007f-\u009f\u200e\u200f\u202a-\u202e\u2066-\u2069]/.test(s);
const exact = (o, keys) => o && typeof o === 'object' && !Array.isArray(o) && Object.keys(o).length === keys.length && keys.every(k => Object.hasOwn(o, k));

export function createUsbWaveformSessions({ discovery, makeOpener = createLinuxUsbTmcEndpointOpener, startOrigin = startUsbIdentificationOrigin, timeoutMs = 60000, lifetimeMs = 120000, activeDevices = new Set() } = {}) {
  if (typeof discovery?.resolve !== 'function' || typeof makeOpener !== 'function' || typeof startOrigin !== 'function' || !Number.isSafeInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 120000 || !Number.isSafeInteger(lifetimeMs) || lifetimeMs < 1000) throw TypeError('Invalid waveform session dependencies.');
  const sessions = new Map(), inspections = new Map(); let disposed = false;
  const lookup = (id, credential) => { const item = sessions.get(id); if (!item || item.closed || item.credential !== credential) throw Error('Waveform session unavailable.'); return item; };
  async function close(item) { if (item.closed) return; item.closed = true; item.controller.abort(); item.result = null; sessions.delete(item.id); await item.origin?.close(); }
  const timer = setInterval(() => { const now = Date.now(); for (const item of sessions.values()) if (now - item.created > lifetimeMs) void close(item); for (const [id, item] of inspections) if (now - item.created > lifetimeMs) inspections.delete(id); }, 1000); timer.unref?.();
  const errorMessage = error => {
    if (error?.cleanupFailed) return 'Device cleanup could not be confirmed. Restart Nodevision before retrying.';
    if (error?.code === 'EACCES' || error?.code === 'EPERM') return 'Permission denied opening the USBTMC device. Check operating-system device permissions.';
    const message = String(error?.message || '');
    if (error?.code === 'ENOENT' && error?.path === '/usr/bin/python3' || /worker.*(start|exit)|spawn.*python3/i.test(message)) return 'The USBTMC communication worker could not start. Check that Python 3 is installed at /usr/bin/python3, then restart Nodevision.';
    if (/Transfer setup may be incomplete/.test(message)) return 'Transfer setup may be incomplete. Some approved transfer settings may have changed and were not restored. Reconnect and retry setup.';
    if (/changed|stale|disappear|disconnect/i.test(message)) return 'The instrument or waveform changed or disconnected. Refresh the input and inspect again.';
    if (/timed out|cancel/i.test(message)) return 'The operation timed out or was cancelled. Confirm CH1 is displayed and acquisition is stopped, then retry after cleanup completes.';
    if (/Stop the oscilloscope|transfer source|transfer encoding|supported 100,000|transfer window|Unsupported or invalid oscilloscope/i.test(message)) return message.slice(0, 300);
    return 'Could not inspect or acquire the waveform. Check USBTMC permissions, the stopped CH1 transfer configuration and the USB connection.';
  };
  async function run(item) {
    if (item.state !== 'awaiting-approval' || item.closed) throw Error('Operation already handled.');
    if (activeDevices.has(item.endpoint.deviceNumber)) { item.state = 'failed'; item.error = 'The instrument is busy or cleanup is not confirmed.'; return { ok: false, error: item.error }; }
    item.state = 'communicating'; activeDevices.add(item.endpoint.deviceNumber);
    const timeout = setTimeout(() => item.controller.abort(), timeoutMs);
    let channel, transport, enrollment, review, acquisition, fault, result;
    try {
      const authorize = () => !disposed && !item.closed && item.state === 'communicating' && !item.controller.signal.aborted;
      if (await discovery.resolve(item.endpointId) !== item.endpoint || !authorize()) throw Error('Selected instrument changed.');
      const opener = makeOpener({ discovery, endpointId: item.endpointId, authorize, deploymentAccepted: authorize, allowTransferSetup: item.operation === 'configure' });
      if (item.operation === 'inspect') {
        channel = await opener(item.endpoint, { signal: item.controller.signal });
        if (!authorize()) throw Error('Inspection cancelled.');
        const exchange = createFramedInstrumentExchange(channel);
        transport = createInstrumentTransport(exchange);
        const scoped = { request(command, options) { if (!isTekReadOnlyQuery(command) || command === 'CURVE?') throw Error('Query not permitted during inspection.'); return transport.request(command, options); } };
        result = await inspectTekWaveform(scoped, { signal: item.controller.signal });
        if (result.identity.serialNumber !== item.endpoint.serial) throw Error('Instrument identity changed.');
      } else if (item.operation === 'configure') {
        // The four constants below are the entire write interface. They alter
        // waveform transfer only, and are enabled only after isolated approval.
        channel = await opener(item.endpoint, { signal: item.controller.signal });
        if (!authorize()) throw Error('Transfer setup cancelled.');
        const exchange = createFramedInstrumentExchange(channel);
        const query = async command => {
          const text = new TextDecoder('utf-8', { fatal: true }).decode(await exchange.exchange(command, { signal: item.controller.signal, maxBytes: 2048 })).trim();
          const match = text.match(/^(?::?[A-Za-z][A-Za-z0-9_:]*\s+)?(.+)$/); if (!match) throw Error('Invalid transfer setup response.'); return match[1].replace(/^"(.*)"$/, '$1');
        };
        const parts = (await query('*IDN?')).replace(/^:/, '').split(',').map(value => value.trim());
        if (parts.length !== 4 || parts[0].toUpperCase() !== 'TEKTRONIX' || parts[1].toUpperCase() !== 'DPO2004B' || parts[2] !== item.endpoint.serial) throw Error('Instrument identity changed.');
        if (!['0', 'OFF', 'STOP'].includes((await query('ACQUIRE:STATE?')).toUpperCase())) throw Error('Stop the oscilloscope acquisition before transfer setup.');
        const previous = { source: await query('DATA:SOURCE?'), encoding: await query('DATA:ENCDG?'), start: await query('DATA:START?'), stop: await query('DATA:STOP?') };
        let changed = false;
        try {
          for (const command of ['DATA:SOURCE CH1', 'DATA:ENCDG RIBINARY', 'DATA:START 1', 'DATA:STOP 100000']) {
            if (!authorize() || await discovery.resolve(item.endpointId) !== item.endpoint) throw Error('Instrument changed.');
            changed = true; item.transferStarted = true; await channel.write(new TextEncoder().encode(`${command}\n`), { signal: item.controller.signal });
          }
          if ((await query('DATA:SOURCE?')).toUpperCase() !== 'CH1' || (await query('DATA:ENCDG?')).toUpperCase() !== 'RIBINARY' || Number(await query('DATA:START?')) !== 1 || Number(await query('DATA:STOP?')) !== 100000 || !['0', 'OFF', 'STOP'].includes((await query('ACQUIRE:STATE?')).toUpperCase())) throw Error('Transfer settings were not confirmed.');
        } catch (error) { if (changed) throw Error('Transfer setup may be incomplete.', { cause: error }); throw error; }
        result = { configured: true, previous, current: { source: 'CH1', encoding: 'RIBINARY', start: 1, stop: 100000 } };
      } else {
        const previous = item.inspection;
        enrollment = await createNativeTekUsbTmcEnrollment({ discovery, endpointId: item.endpointId, openEndpoint: opener, expectedInspection: previous.value });
        if (!authorize()) throw Error('Acquisition cancelled.');
        const choice = enrollment.catalog.list().find(candidate => candidate.availability === 'available');
        if (!choice || choice.channels.length < 1) throw Error('Instrument enrollment unavailable.');
        const m = previous.value.metadata, rate = 1 / m.xIncrement;
        const provider = enrollment.createProvider();
        await provider.verify();
        let update;
        review = provider.prepare({ settings: { sampleRate: rate, channelIds: [choice.channels[0]], timing: { interval: m.xIncrement, origin: m.xZero } }, frames: m.points, onUpdate: next => { update = next; } });
        acquisition = review.decide('approve');
        if (!acquisition || !authorize()) throw Error('Acquisition approval unavailable.');
        const abort = () => { void acquisition.cancel(); }; item.controller.signal.addEventListener('abort', abort, { once: true });
        try { await acquisition.start(); await acquisition.closed; } finally { item.controller.signal.removeEventListener('abort', abort); }
        if (acquisition.cleanupStatus !== 'adapter-stop-completed') throw Object.assign(Error('Device cleanup unconfirmed.'), { cleanupFailed: true });
        if (!authorize() || acquisition.state !== 'completed') throw Error(update?.reason || 'Acquisition failed.');
        const capture = provider.captureWaveform(acquisition), wave = capture.waveform;
        if (capture.identity.serial !== item.endpoint.serial || wave.frames !== m.points) throw Error('Instrument identity or waveform changed.');
        result = { inspectionId: previous.id, identity: previous.value.identity, metadata: previous.value.metadata, samples: Array.from(wave.volts), raw: Array.from(wave.raw), documentId: item.documentId, documentRevision: item.documentRevision };
      }
      if (!authorize() || await discovery.resolve(item.endpointId) !== item.endpoint) throw Error('Selected instrument changed.');
    } catch (error) { fault = item.operation === 'configure' && item.transferStarted && !error?.cleanupFailed ? Error('Transfer setup may be incomplete.', { cause: error }) : error; }
    try { if (transport) await transport.dispose(); else if (channel) await channel.close(); if (review) review.dispose(); if (enrollment) await enrollment.dispose(); }
    catch (error) { fault = Object.assign(new Error('Device cleanup unconfirmed.', { cause: error }), { cleanupFailed: true }); }
    clearTimeout(timeout);
    if (!fault?.cleanupFailed) activeDevices.delete(item.endpoint.deviceNumber);
    if (item.closed || item.state === 'cancelled') return { ok: false, error: item.transferStarted ? 'Transfer setup may be incomplete. Some approved transfer settings may have changed and were not restored.' : 'Operation cancelled.' };
    if (fault) { item.state = 'failed'; item.error = errorMessage(fault); item.result = null; return { ok: false, error: item.error }; }
    if (item.operation === 'inspect') {
      const inspectionId = token(); inspections.set(inspectionId, { id: inspectionId, created: Date.now(), credential: item.credential, endpoint: item.endpoint, endpointId: item.endpointId, documentId: item.documentId, documentRevision: item.documentRevision, value: result });
      item.result = { inspectionId, ...result }; item.state = 'completed';
    } else if (item.operation === 'configure') { item.result = result; item.state = 'completed'; }
    else { item.result = result; item.state = 'awaiting-release'; }
    return { ok: true };
  }
  async function perform(item) {
    const work = run(item);
    let onAbort;
    const interrupted = new Promise(resolve => {
      onAbort = () => {
        const message = item.transferStarted ? 'Transfer setup may be incomplete. Some approved transfer settings may have changed and were not restored.' : 'The operation timed out or was cancelled. Cleanup may still be in progress.';
        if (!item.closed && item.state === 'communicating') { item.state = 'failed'; item.error = message; item.result = null; }
        resolve({ ok: false, error: message });
      };
      item.controller.signal.addEventListener('abort', onAbort, { once: true });
      if (item.controller.signal.aborted) onAbort();
    });
    try { return await Promise.race([work, interrupted]); }
    finally { item.controller.signal.removeEventListener('abort', onAbort); }
  }
  return Object.freeze({
    async create(credential, request) {
      for (const old of sessions.values()) if (sessions.size >= 8 && ['completed', 'failed', 'cancelled'].includes(old.state)) await close(old);
      const acquire = request?.operation === 'acquire', keys = ['id', 'instanceId', 'operation', 'documentId', 'documentRevision', ...(acquire ? ['inspectionId'] : [])];
      if (disposed || !cleanText(credential) || !exact(request, keys) || !['inspect', 'configure', 'acquire'].includes(request.operation) || !/^usbtmc-[a-f0-9]{48}$/.test(request.id || '') || request.instanceId !== `usbtmc-discovery:${request.id.slice(7)}` || !cleanText(request.documentId) || !Number.isSafeInteger(request.documentRevision) || request.documentRevision < 0 || sessions.size >= 8) throw Error('Invalid waveform request.');
      const endpointId = request.id.slice(7), endpoint = await discovery.resolve(endpointId);
      if (endpoint.vendor !== '0699' || endpoint.product !== '039b' || endpoint.driver !== 'usbtmc' || !/^[\x20-\x7e]{1,80}$/.test(endpoint.serial || '')) throw Error('A uniquely identified supported Tektronix USBTMC device is required.');
      let inspection;
      if (acquire) {
        inspection = inspections.get(request.inspectionId);
        if (!inspection || Date.now() - inspection.created > lifetimeMs || inspection.credential !== credential || inspection.endpoint !== endpoint || inspection.endpointId !== endpointId || inspection.documentId !== request.documentId || inspection.documentRevision !== request.documentRevision) throw Error('Waveform inspection expired or does not match the selected document and instrument.');
        inspections.delete(request.inspectionId);
      }
      if (request.operation === 'configure') for (const [id, old] of inspections) if (old.endpoint === endpoint) inspections.delete(id);
      const item = { id: token(), credential, endpointId, endpoint, operation: request.operation, documentId: request.documentId, documentRevision: request.documentRevision, inspection, state: 'awaiting-approval', controller: new AbortController(), created: Date.now(), closed: false };
      sessions.set(item.id, item);
      const companion = async message => {
        if (!exact(message, ['action']) || item.closed || Date.now() - item.created > lifetimeMs) throw Error('Review unavailable.');
        if (message.action === 'describe' && item.state === 'awaiting-approval') return { operation: item.operation, device: `Tektronix USB ${endpoint.vendor}:${endpoint.product}, serial ${endpoint.serial}`, documentId: item.documentId, documentRevision: item.documentRevision, ...(item.inspection ? { inspection: item.inspection.value } : {}) };
        if (message.action === 'approve') return perform(item);
        if (message.action === 'release' && item.state === 'awaiting-release') { item.state = 'completed'; return { ok: true }; }
        if (message.action === 'cancel') { if (!['completed', 'failed'].includes(item.state)) { item.controller.abort(); item.state = 'cancelled'; item.result = null; if (item.transferStarted) item.error = 'Transfer setup may be incomplete. Some approved transfer settings may have changed and were not restored.'; } return { ok: true, ...(item.error ? { warning: item.error } : {}) }; }
        throw Error('Review operation unavailable.');
      };
      try { item.origin = await startOrigin({ companion, purpose: 'waveform', lifetimeMs }); if (disposed || item.closed) throw Error('Review unavailable.'); return { id: item.id, launchUrl: item.origin.launchUrl }; }
      catch (error) { await close(item); throw error; }
    },
    status(id, credential) { const item = lookup(id, credential); return { state: item.state, ...(item.state === 'completed' ? { result: item.result } : {}), ...(['failed', 'cancelled'].includes(item.state) && item.error ? { error: item.error } : {}) }; },
    cancel(id, credential) { const item = lookup(id, credential); if (!['completed', 'failed'].includes(item.state)) { item.controller.abort(); item.state = 'cancelled'; item.result = null; if (item.transferStarted) item.error = 'Transfer setup may be incomplete. Some approved transfer settings may have changed and were not restored.'; } },
    async dispose() { if (disposed) return; disposed = true; clearInterval(timer); inspections.clear(); await Promise.all([...sessions.values()].map(close)); }
  });
}
