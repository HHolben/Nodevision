// Typed AFG3102 protocol operations over an already authorized channel.
// This module opens no device and grants no approval. It must not be exposed
// directly to workspace code. The physical service supplies an authorized channel.
import { createHash, timingSafeEqual } from 'node:crypto';
import { createFramedInstrumentExchange } from './FramedInstrumentExchange.mjs';
import { inspectAfg3102 } from '../public/Instrumentation/TekAfg3102Inspection.mjs';
import { decodeAfg3102Waveform } from '../public/Instrumentation/TekAfg3102Waveform.mjs';

const enc = new TextEncoder(), dec = new TextDecoder(), maxBlock = 262160;
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const same = (a,b) => a.length === b.length && timingSafeEqual(a,b);
const equalNumber = (a,b) => Number.isFinite(a) && Math.abs(a-b) <= Math.max(1e-12, Math.abs(b)*1e-9);
export function validateAfg3102Proposal(input) {
  if (!input || !['CH1','CH2'].includes(input.channel) || !(input.block instanceof Uint8Array) || !['50','high impedance'].includes(input.load) || ![input.amplitude,input.offset,input.frequency].every(Number.isFinite)) throw Error('Invalid AFG3102 output proposal.');
  const block = input.block.slice(); decodeAfg3102Waveform(block);
  const maxVoltage = input.load === '50' ? 5 : 10, maxVpp = 2 * maxVoltage, minVpp = input.load === '50' ? .02 : .04;
  if (input.amplitude < minVpp || input.amplitude > maxVpp || Math.abs(input.offset) + input.amplitude / 2 > maxVoltage || input.frequency < .001 || input.frequency > 50e6) throw Error('Proposed voltage, offset, load or frequency exceeds conservative AFG3102 limits.');
  return Object.freeze({ channel:input.channel, block, digest:digest(block), load:input.load, amplitude:input.amplitude, offset:input.offset, frequency:input.frequency });
}
export function createTekAfg3102OutputAdapter({ channel, identity, authorize = () => false, timeoutMs = 10000 } = {}) {
  if (!channel || !['write','read','close'].every(k => typeof channel[k] === 'function') || !identity || !['manufacturer','model','serialNumber','firmware'].every(k => typeof identity[k] === 'string' && identity[k]) || typeof authorize !== 'function' || !Number.isSafeInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 60000) throw TypeError('Authorized channel and verified identity required.');
  const expectedIdentity = Object.freeze({ ...identity }), framed = createFramedInstrumentExchange(channel);
  let busy = false, closed = false, cleanupError = null, lastConfirmedOutput = 'unknown', fault = null, configuredDigest = null, configuredProposal = null; const proposals = new WeakSet();
  const check = () => { if (closed || authorize() !== true) throw Error('AFG3102 authorization or connection is no longer valid.'); };
  async function operation(name, action, externalSignal) {
    if (busy) throw Error('AFG3102 operation already in progress.'); check(); busy = true; const controller = new AbortController();
    const abort = () => controller.abort(), timer = setTimeout(abort, timeoutMs); externalSignal?.addEventListener('abort', abort, { once:true }); if (externalSignal?.aborted) abort();
    try {
      const interrupted = new Promise((_, reject) => { controller.signal.addEventListener('abort', () => reject(Error('AFG3102 operation cancelled or timed out.')), { once:true }); });
      const result = await Promise.race([action(controller.signal), interrupted]); check(); fault = null; return result;
    } catch (error) {
      fault = { operation:name, message:String(error?.message || error).slice(0,512), lastConfirmedOutput };
      if (name === 'enable' || name === 'disable') lastConfirmedOutput = 'unknown';
      if (controller.signal.aborted) { closed = true; try { await channel.close(); } catch (error) { cleanupError = error; } }
      throw error;
    } finally { clearTimeout(timer); externalSignal?.removeEventListener('abort', abort); busy = false; }
  }
  const query = async (command, signal, maxBytes = 1024) => { check(); const result = await framed.exchange(command, { signal, maxBytes }); check(); return result; };
  const textQuery = async (command, signal) => dec.decode(await query(command, signal)).trim().replace(/^:[A-Za-z0-9:]+\s+/, '');
  const write = async (command, signal) => { check(); await channel.write(enc.encode(`${command}\n`), { signal }); check(); };
  async function inspect(signal) {
    const result = await inspectAfg3102({ request:(command, { limit } = {}) => query(command, signal, limit) }, { signal });
    if (!['manufacturer','model','serialNumber','firmware'].every(key => result.identity[key] === expectedIdentity[key])) throw Error('Instrument identity changed; a new approval is required.');
    return result;
  }
  async function bothOff(signal) { const state = await inspect(signal); if (state.channels.some(c => c.enabled)) throw Error('Both outputs must be confirmed disabled before shared-memory changes.'); return state; }
  async function continuousUnmodified(n, signal) {
    const checks = [
      [`SOUR${n}:FREQ:MODE?`, value => ['CW','FIX','FIXED'].includes(value)],
      [`SOUR${n}:COMB:FEED?`, value => value === '""'],
      [`OUTP${n}:POL?`, value => ['NORM','NORMAL'].includes(value)],
      ...['BURST','AM','FM','PM','FSK','PWM'].map(mode => [`SOUR${n}:${mode}:STAT?`, value => value === '0'])
    ];
    for (const [command, accept] of checks) if (!accept((await textQuery(command,signal)).toUpperCase())) throw Error(`Unsupported or changed output mode (${command}). Restore continuous, unmodulated normal output before proceeding.`);
  }
  async function readBlock(signal) {
    const bytes = await query('TRACE:DATA? EMEMORY', signal, maxBlock);
    let start = 0;
    if (bytes[0] !== 35) {
      const space = bytes.indexOf(32), header = space >= 0 && space < 32 ? dec.decode(bytes.subarray(0,space)).toUpperCase() : '';
      if (!/^:?(?:TRACE|TRAC|DATA):DATA$/.test(header)) throw Error('Unexpected waveform response header.');
      start = space + 1;
    }
    const digits = bytes[start+1] - 48;
    if (bytes[start] !== 35 || digits < 1 || digits > 9) throw Error('Malformed waveform block header.');
    const lengthText=dec.decode(bytes.subarray(start+2,start+2+digits));
    if (!new RegExp(`^[0-9]{${digits}}$`).test(lengthText)) throw Error('Malformed waveform block length.');
    const end=start+2+digits+Number(lengthText);
    if (!(bytes.length === end+1 && bytes[end] === 10 || bytes.length === end+2 && bytes[end] === 13 && bytes[end+1] === 10)) throw Error('Waveform readback has an invalid terminator.');
    const result = bytes.slice(start,end); decodeAfg3102Waveform(result); return result;
  }
  function assertBlock(proposal) { if (!proposal || !proposals.has(proposal) || digest(proposal.block) !== proposal.digest) throw Error('Converted waveform changed; review it again.'); }
  function matches(actual, p) { return actual.shape.toUpperCase().startsWith('EMEM') && actual.amplitudeUnit === 'VPP' && equalNumber(actual.amplitude,p.amplitude) && equalNumber(actual.offsetV,p.offset) && equalNumber(actual.frequencyHz,p.frequency) && (p.load === '50' ? equalNumber(actual.load,50) : actual.load === 9.9e37); }
  return Object.freeze({
    prepare(input) { const proposal = validateAfg3102Proposal(input); proposals.add(proposal); return proposal; },
    get diagnostics() { return { fault, lastConfirmedOutput, configuredDigest }; },
    inspect: options => operation('inspect', inspect, options?.signal),
    upload(proposal, options) { return operation('upload', async signal => {
      assertBlock(proposal); await bothOff(signal);
      const head = enc.encode('TRACE:DATA EMEMORY,'), bytes = new Uint8Array(head.length + proposal.block.length + 1); bytes.set(head); bytes.set(proposal.block,head.length); bytes[bytes.length-1]=10;
      check(); configuredDigest = null; configuredProposal = null; await channel.write(bytes, { signal }); check();
      if (await textQuery('*OPC?',signal) !== '1') throw Error('Upload completion was not confirmed.');
      if (!same(await readBlock(signal),proposal.block)) throw Error('Waveform upload verification failed.');
      await bothOff(signal); assertBlock(proposal); return { digest:proposal.digest, bytes:proposal.block.length, output:'disabled' };
    }, options?.signal); },
    configure(proposal, options) { return operation('configure', async signal => {
      assertBlock(proposal); configuredDigest = null; configuredProposal = null; const before = await bothOff(signal);
      if (!same(await readBlock(signal),proposal.block)) throw Error('Edit memory changed before configuration.');
      const target = before.channels[proposal.channel === 'CH1' ? 0 : 1], n = proposal.channel.slice(2);
      if (target.amplitudeUnit !== 'VPP') throw Error('Set the instrument amplitude units to VPP before configuration.');
      await continuousUnmodified(n, signal);
      // Refuse cross-channel concurrent changes rather than modifying them.
      for (const command of [`SOUR${n}:FREQ:CONC?`, `SOUR${n}:VOLT:CONC?`]) if (await textQuery(command,signal) !== '0') throw Error('Concurrent channel settings must be disabled before configuration.');
      const settings = [`OUTP${n}:IMP ${proposal.load === '50' ? '50' : 'INFINITY'}`, `SOUR${n}:FUNC EMEMORY`, `SOUR${n}:VOLT ${proposal.amplitude}`, `SOUR${n}:VOLT:OFFS ${proposal.offset}`, `SOUR${n}:FREQ ${proposal.frequency}`];
      for (const command of settings) { await bothOff(signal); await write(command, signal); }
      if (await textQuery('*OPC?',signal) !== '1') throw Error('Configuration completion was not confirmed.');
      const after = await bothOff(signal), actual = after.channels[proposal.channel === 'CH1' ? 0 : 1];
      await continuousUnmodified(n, signal);
      if (!matches(actual,proposal) || !same(await readBlock(signal),proposal.block)) throw Error('Instrument configuration or waveform readback differs from the proposal.');
      assertBlock(proposal); configuredDigest = proposal.digest; configuredProposal = proposal; return actual;
    }, options?.signal); },
    enable(proposal, options) { return operation('enable', async signal => {
      assertBlock(proposal); if (configuredProposal !== proposal || configuredDigest !== proposal.digest) throw Error('This approved waveform and configuration have not been configured.');
      const state = await inspect(signal), actual = state.channels[proposal.channel === 'CH1' ? 0 : 1];
      if (actual.enabled || !matches(actual,proposal) || !same(await readBlock(signal),proposal.block)) throw Error('Instrument state differs from the approved output.');
      await continuousUnmodified(proposal.channel.slice(2), signal);
      await write(`OUTP${proposal.channel.slice(2)}:STAT ON`,signal);
      const next = await inspect(signal); if (!next.channels[proposal.channel === 'CH1' ? 0 : 1].enabled) throw Error('Output activation was not confirmed.');
      lastConfirmedOutput = 'enabled'; return { output:'enabled' };
    }, options?.signal); },
    disable(which, options) { return operation('disable', async signal => {
      if (!['CH1','CH2'].includes(which)) throw Error('Invalid output channel.'); await inspect(signal); await write(`OUTP${which.slice(2)}:STAT OFF`,signal);
      const next = await inspect(signal); if (next.channels[which === 'CH1' ? 0 : 1].enabled) throw Error('Output shutdown was not confirmed.');
      lastConfirmedOutput = 'disabled'; return { output:'disabled' };
    }, options?.signal); },
    async close() { if (closed) { if (cleanupError) throw cleanupError; return; } closed = true; lastConfirmedOutput = 'unknown'; try { await channel.close(); } catch (error) { cleanupError = error; throw error; } }
  });
}
