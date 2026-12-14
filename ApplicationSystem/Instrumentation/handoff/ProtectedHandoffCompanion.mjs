// Nodevision/ApplicationSystem/Instrumentation/handoff/ProtectedHandoffCompanion.mjs
// This module processes untrusted workspace proposals inside the protected desktop.
import { createLinuxProtectedNativeClient } from '../native/LinuxProtectedNativeClient.mjs';
import { createHash } from 'node:crypto';
import { createLinuxTrustedReview } from '../deployment/LinuxTrustedReview.mjs';
import { connectHandoff } from './HandoffSocket.mjs';
import { validateHandoffProposal } from './HandoffProposal.mjs';

const delay = ms => new Promise(resolve => setTimeout(resolve, ms));

// This companion never forwards arbitrary native operations from the workspace.
// Every hardware and disclosure decision remains in the protected host dialogs.
export async function startProtectedHandoffCompanion({ gate, connect = connectHandoff, makeNative = createLinuxProtectedNativeClient, makeReview = createLinuxTrustedReview } = {}) {
  if (typeof gate?.assertCurrent !== 'function' || !Number.isSafeInteger(gate.ordinaryUid) || gate.ordinaryUid < 1 || gate.ordinaryUid === process.getuid?.()) throw TypeError('A verified protected deployment with a distinct workspace identity is required.');
  await gate.assertCurrent();
  const desktop = await makeReview({ gate }), nativeHost = makeNative({ gate });
  let stopped = false, connection, activeNative, activeAbort, connectingAbort, loop, nextPrompt = 0; const seen = new Map();
  const run = async () => {
    while (!stopped) {
      try {
        await gate.assertCurrent({ allowInactive: true }); connectingAbort = new AbortController(); connection = await connect({ gate, ordinaryUid: gate.ordinaryUid, signal: connectingAbort.signal }); connectingAbort = null;
        while (!stopped) {
          const item = await connection.request('poll');
          if (!item) { await delay(1000); continue; }
          await handle(item);
        }
      } catch { if (!stopped) await delay(2000); }
      finally { connectingAbort = null; connection?.close(); connection = null; }
    }
  };
  async function handle(item) {
    if (!item || !/^[a-f0-9]{48}$/.test(item.id || '') || !Number.isSafeInteger(item.expiresAt) || item.expiresAt <= Date.now() || item.expiresAt > Date.now() + 600000) throw Error('Invalid or expired recording request.');
    const { id } = item, proposal = validateHandoffProposal(item.proposal);
    for (const [key, expiresAt] of seen) if (expiresAt <= Date.now()) seen.delete(key);
    if (seen.has(id) || seen.size >= 128) throw Error('Replayed or excessive recording request.');
    seen.set(id, item.expiresAt);
    if (Date.now() < nextPrompt) await delay(nextPrompt - Date.now());
    if (stopped || Date.now() >= item.expiresAt) throw Error('Recording request expired.');
    nextPrompt = Date.now() + 5000;
    const abort = new AbortController(); activeAbort = abort;
    let native, cancelled = false, failed = true, checking = false, checkTimer, stage = 'proposal';
    let serial = Promise.resolve();
    const call = (operation, args = {}) => { const task = serial.then(() => connection.request(operation, args)); serial = task.catch(() => {}); return task; };
    const check = async () => { const state = await call('check', { id }); if (state.cancelled) { cancelled = true; abort.abort(); native?.close(); } return state; };
    checkTimer = setInterval(() => { if (checking || stopped) return; checking = true; void check().catch(() => { cancelled = true; abort.abort(); native?.close(); }).finally(() => { checking = false; }); }, 500); checkTimer.unref?.();
    try {
      // A request may arrive while the ordinary desktop owns the seat. Keep
      // only the proposal and wait for the protected local session to become
      // active; native operations and dialogs still require the active gate.
      let waitingDesktop = false;
      while (!abort.signal.aborted && !stopped && Date.now() < item.expiresAt) {
        await gate.assertCurrent({ allowInactive: true });
        try { await gate.assertCurrent(); break; } catch { if (!waitingDesktop) { await call('progress', { id, state: 'waiting-desktop' }); waitingDesktop = true; } await delay(500); }
      }
      if (abort.signal.aborted || stopped || Date.now() >= item.expiresAt) throw Error('Request cancelled or expired.');
      if (waitingDesktop) await call('progress', { id, state: 'reviewing' });
      if (!await desktop.proposal({ proposal, ordinaryUid: gate.ordinaryUid, signal: abort.signal }) || abort.signal.aborted) throw Error('Proposal denied.');
      stage = 'native'; await gate.assertCurrent(); native = activeNative = await nativeHost.connect();
      stage = 'discovery';
      const inventory = await native.discover(), candidates = inventory.filter(candidate => candidate?.availability === 'needs-enrollment' && candidate.id?.startsWith('portaudio-')).slice(0, 16);
      stage = 'selection';
      let selected;
      for (const candidate of candidates) { if (await desktop.selectInput({ candidate, signal: abort.signal })) { selected = candidate; break; } if (abort.signal.aborted) break; }
      if (!selected || abort.signal.aborted) throw Error('No input selected.');
      const enrolled = await native.enroll(selected.id, selected.instanceId), choice = enrolled.find(entry => entry.availability === 'available' && entry.channelUnits?.every(unit => unit === 'normalized') && entry.channels?.length >= proposal.channels);
      if (!choice || abort.signal.aborted) throw Error('Selected input cannot satisfy the proposal.');
      const channels = Array.from({ length: proposal.channels }, (_, index) => index);
      stage = 'acquisition'; await native.prepare(choice.id, choice.instanceId, channels, { sampleRate: proposal.sampleRate, duration: proposal.duration, channels: proposal.channels, mode: proposal.mode, startFrame: proposal.startFrame, destination: proposal.destination });
      await native.start();
      let stoppedEarly = false, acquisitionPublished = false;
      while (!abort.signal.aborted) {
        const state = await native.status(), control = await check();
        if (!acquisitionPublished && ['starting', 'active', 'completed'].includes(state.state)) { await call('progress', { id, state: 'acquiring' }); acquisitionPublished = true; }
        if (control.stop && !stoppedEarly && ['starting', 'active'].includes(state.state)) { stoppedEarly = true; await native.stop(); }
        if (state.state === 'faulted' || ['cancelled', 'disposed'].includes(state.state)) throw Error('Acquisition failed or was denied.');
        if (state.state === 'completed' && state.cleanupStatus === 'adapter-stop-completed') break;
        await delay(100);
      }
      if (abort.signal.aborted) throw Error('Request cancelled.');
      stage = 'release'; await call('progress', { id, state: 'releasing' }); await native.releaseResult({ documentId: proposal.documentId, revision: proposal.revision });
      while (!abort.signal.aborted) { const state = await native.releaseStatus(); if (state.state === 'completed') break; if (state.state !== 'pending') throw Error('Release denied.'); await delay(100); }
      if (abort.signal.aborted) throw Error('Request cancelled.');
      stage = 'transfer'; const header = await native.openResult();
      if (!header || header.destination?.documentId !== proposal.documentId || header.destination?.revision !== proposal.revision || header.sampleRate !== proposal.sampleRate || header.unit !== 'normalized' || !Number.isSafeInteger(header.frames) || header.frames < 1 || header.frames > Math.round(proposal.sampleRate * proposal.duration) || !Array.isArray(header.channelIds) || header.channelIds.length !== proposal.channels) throw Error('Released result does not match its proposal.');
      await call('begin', { id, header: { documentId: proposal.documentId, revision: proposal.revision, frames: header.frames, sampleRate: header.sampleRate, channels: proposal.channels } });
      const digest = createHash('sha256');
      for (let offset = 0; offset < header.frames; offset += 8192) {
        if (abort.signal.aborted) throw Error('Request cancelled.');
        const frames = Math.min(8192, header.frames - offset), chunk = await native.readResult(offset, frames);
        if (chunk?.offset !== offset || !Array.isArray(chunk.channels) || chunk.channels.length !== proposal.channels || chunk.channels.some(channel => !Array.isArray(channel) || channel.length !== frames || channel.some(value => !Number.isFinite(value) || Math.abs(value) > 1))) throw Error('Invalid released result chunk.');
        for (const channel of chunk.channels) { const bytes = Buffer.allocUnsafe(channel.length * 4); channel.forEach((value, index) => bytes.writeFloatLE(value, index * 4)); digest.update(bytes); }
        await call('chunk', { id, offset, channels: chunk.channels });
      }
      await call('finish', { id, sha256: digest.digest('hex') }); failed = false;
    } catch { if (failed && !cancelled && !stopped) await call('fail', { id, stage }).catch(() => {}); }
    finally { clearInterval(checkTimer); abort.abort(); native?.close(); activeNative = null; activeAbort = null; }
  }
  loop = run();
  return Object.freeze({ async close() { if (stopped) return loop; stopped = true; connectingAbort?.abort(); activeAbort?.abort(); activeNative?.close(); connection?.close(); desktop.dispose(); nativeHost.close(); await loop; } });
}
