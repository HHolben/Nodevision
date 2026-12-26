// Protected review for the virtual AFG3102 only. There is deliberately no
// physical-device opener in this service. The workspace may submit a proposal;
// only the independent review origin can approve each simulated operation.
import { randomBytes } from 'node:crypto';
import { createTekAfg3102OutputAdapter, validateAfg3102Proposal } from './TekAfg3102OutputAdapter.mjs';
import { createSimulatedTekAfg3102Transport } from './SimulatedTekAfg3102Transport.mjs';
import { startUsbIdentificationOrigin } from './UsbIdentificationOrigin.mjs';
import { decodeAfg3102Waveform } from '../public/Instrumentation/TekAfg3102Waveform.mjs';

const token = () => randomBytes(24).toString('hex');
const safe = text => typeof text === 'string' && text.length > 0 && text.length <= 160 && !/[\u0000-\u001f\u007f-\u009f\u200e\u200f\u202a-\u202e\u2066-\u2069]/.test(text);
export function createSimulatedAfgOutputSessions({ simulator = createSimulatedTekAfg3102Transport(), startOrigin = startUsbIdentificationOrigin, lifetimeMs = 1200000 } = {}) {
  if (typeof simulator?.open !== 'function' || typeof simulator?.snapshot !== 'function' || typeof startOrigin !== 'function' || !Number.isSafeInteger(lifetimeMs) || lifetimeMs < 1000) throw TypeError('Invalid simulated output dependencies.');
  const sessions = new Map(); let disposed = false, owner = null;
  function lookup(id, credential) { const item = sessions.get(id); if (!item || item.credential !== credential || item.closed) throw Error('Simulated output session unavailable.'); return item; }
  function status(item) { return { state:item.state, error:item.error || '', digest:item.validated.digest, ...(item.output ? { output:item.output } : {}) }; }
  async function close(item) {
    if (item.closePromise) return item.closePromise;
    item.closing = true;
    item.closePromise = (async () => {
      if (item.pending) await item.pending.catch(() => {});
      if (item.outputMayBeOn && item.adapter) {
        try { await item.adapter.disable(item.validated.channel); item.outputMayBeOn = false; item.state = 'disabled'; }
        catch { item.state = 'failed'; item.error = 'Output state unknown — verify and disable the simulated instrument manually.'; }
      }
      item.closed = true; await item.adapter?.close().catch(() => {}); await item.origin?.close(); sessions.delete(item.id); if (owner === item) owner = null; return { shutdownConfirmed:!item.outputMayBeOn };
    })();
    return item.closePromise;
  }
  const timer = setInterval(() => { for (const item of sessions.values()) if (Date.now() - item.created > lifetimeMs) void close(item); },1000); timer.unref?.();
  return Object.freeze({
    async create(credential, input) {
      if (disposed || owner || typeof credential !== 'string' || !credential || !input || Object.keys(input).sort().join(',') !== 'amplitude,block,channel,documentId,documentRevision,frequency,load,offset' || !safe(input.documentId) || !Number.isSafeInteger(input.documentRevision) || input.documentRevision < 0 || typeof input.block !== 'string' || input.block.length > 350000 || !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(input.block)) throw Error('Invalid or busy simulated AFG3102 proposal.');
      const block = new Uint8Array(Buffer.from(input.block,'base64'));
      const validated = validateAfg3102Proposal({ channel:input.channel, block, amplitude:input.amplitude, offset:input.offset, frequency:input.frequency, load:input.load });
      const item = { id:token(), credential, validated, documentId:input.documentId, documentRevision:input.documentRevision, state:'awaiting-upload', created:Date.now(), closed:false, pending:null };
      owner = item; sessions.set(item.id,item);
      const companion = async request => {
        if (!request || Object.keys(request).length !== 1 || typeof request.action !== 'string' || item.closed || item.closing) throw Error('Invalid simulated output request.');
        if (request.action === 'describe') return { simulated:true, documentId:item.documentId, documentRevision:item.documentRevision, channel:validated.channel, samples:decodeAfg3102Waveform(validated.block).length, digest:validated.digest, amplitude:validated.amplitude, offset:validated.offset, frequency:validated.frequency, load:validated.load, ...status(item) };
        if (request.action === 'status') return status(item);
        if (request.action === 'cancel') { await close(item); return { ok:true }; }
        if (item.pending) throw Error('A simulated operation is already running.');
        const run = async () => {
          if (request.action === 'upload' && item.state === 'awaiting-upload') {
            const fields = simulator.snapshot().identity.split(',').map(s=>s.trim());
            if (fields.length !== 4) throw Error('Invalid simulated identity.');
            item.adapter = createTekAfg3102OutputAdapter({ channel:simulator.open(), identity:{ manufacturer:fields[0], model:fields[1], serialNumber:fields[2], firmware:fields[3] }, authorize:() => !disposed && !item.closed });
            item.proposal = item.adapter.prepare(validated); await item.adapter.upload(item.proposal); item.state = 'uploaded';
          } else if (request.action === 'configure' && item.state === 'uploaded') {
            await item.adapter.configure(item.proposal); item.state = 'configured';
          } else if (request.action === 'enable' && (item.state === 'configured' || item.state === 'disabled')) {
            item.outputMayBeOn = true; await item.adapter.enable(item.proposal);
            const raw = simulator.snapshot().waveform, length = String(raw.length), header = new TextEncoder().encode(`#${length.length}${length}`), block = new Uint8Array(header.length + raw.length); block.set(header); block.set(raw,header.length);
            const samples = decodeAfg3102Waveform(block);
            item.output = { channel:validated.channel, frequency:validated.frequency, samples:Array.from(samples, sample => validated.offset + validated.amplitude * sample / 2), label:'Decoded simulated instrument edit memory; not a physical measurement.' };
            item.state = 'enabled';
          } else if (request.action === 'disable' && item.state === 'enabled') {
            await item.adapter.disable(validated.channel); item.outputMayBeOn = false; item.state = 'disabled';
          } else throw Error('This simulated operation is not available in the current state.');
          return { ok:true, ...status(item) };
        };
        item.pending = run();
        try { return await item.pending; }
        catch (error) { item.error = String(error?.message || error).slice(0,512); if (item.outputMayBeOn) item.error += ' Output state unknown — verify and disable the simulated instrument manually.'; item.state = 'failed'; return { ok:false, ...status(item) }; }
        finally { item.pending = null; }
      };
      try { const origin = await startOrigin({ companion, purpose:'afg-simulation', lifetimeMs }); if(disposed || item.closed || item.closing){await origin.close();await close(item);throw Error('Simulated output session unavailable.');}item.origin=origin;return { id:item.id, launchUrl:origin.launchUrl, digest:validated.digest }; }
      catch (error) { await close(item); throw error; }
    },
    status(id, credential) { return status(lookup(id,credential)); },
    async cancel(id, credential) { return close(lookup(id,credential)); },
    async dispose() { if (disposed) return; for (const item of [...sessions.values()]) await close(item); disposed = true; clearInterval(timer); }
  });
}
