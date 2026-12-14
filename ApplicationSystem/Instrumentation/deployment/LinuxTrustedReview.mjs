// Nodevision/ApplicationSystem/Instrumentation/deployment/LinuxTrustedReview.mjs
// This module presents protected Linux enrollment, acquisition and release reviews.
import { execFile } from 'node:child_process';
import { hashRootControlledExecutable } from './PhysicalTrustedFiles.mjs';

const clean = value => String(value ?? 'unknown').replace(/[\u0000-\u001f\u007f-\u009f\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, ' ').slice(0, 300).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
function invoke(path, args, { env, signal }) {
  return new Promise(resolve => {
    if (signal?.aborted) return resolve(false);
    const child = execFile(path, args, { env, timeout: 60000, maxBuffer: 4096 }, error => { signal?.removeEventListener('abort', cancel); resolve(!error && !signal?.aborted); });
    const cancel = () => child.kill('SIGTERM');
    signal?.addEventListener('abort', cancel, { once: true });
    if (signal?.aborted) cancel();
  });
}

// The deployment gate must own a separately protected interactive desktop.
// Neither browser requests nor the request body can provide a review decision.
export async function createLinuxTrustedReview({ gate, inspect = hashRootControlledExecutable, run = invoke } = {}) {
  if (typeof gate?.assertCurrent !== 'function' || !gate.environment || typeof inspect !== 'function' || typeof run !== 'function') throw TypeError('A protected desktop and review executable are required.');
  await gate.assertCurrent(); const executable = await inspect('/usr/bin/zenity');
  if (!executable?.path || !executable.sha256) throw Error('Trusted review executable is unavailable.');
  const env = Object.freeze({ ...gate.environment }); let busy = false, disposed = false, activeAbort;
  async function question(title, lines, signal) {
    if (busy || disposed || signal?.aborted) return false;
    busy = true; const abort = new AbortController(); activeAbort = abort;
    const cancel = () => abort.abort(); signal?.addEventListener('abort', cancel, { once: true });
    let checking = false;
    const monitor = setInterval(() => {
      if (checking) return abort.abort();
      checking = true; void gate.assertCurrent().catch(() => abort.abort()).finally(() => { checking = false; });
    }, 1000);
    let unwatch;
    try {
      if (gate.watchSession) unwatch = await gate.watchSession(() => abort.abort());
      await gate.assertCurrent(); const latest = await inspect('/usr/bin/zenity');
      if (signal?.aborted || abort.signal.aborted || latest.path !== executable.path || latest.sha256 !== executable.sha256) return false;
      const accepted = await run(executable.path, ['--question', `--title=${title}`, `--text=${lines.join('\n')}`, '--ok-label=Approve', '--cancel-label=Deny'], { env, signal: abort.signal });
      await gate.assertCurrent(); return accepted === true && !disposed && !signal?.aborted && !abort.signal.aborted;
    } catch { return false; } finally { unwatch?.(); clearInterval(monitor); signal?.removeEventListener('abort', cancel); activeAbort = null; abort.abort(); busy = false; }
  }
  return Object.freeze({
    proposal({ proposal, ordinaryUid, signal }) { return question('Nodevision recording proposal', [`Ordinary account UID: ${clean(ordinaryUid)}`, `Workspace-supplied document label (not authenticated): ${clean(proposal?.documentId)}`, `Workspace-supplied document revision: ${clean(proposal?.revision)}`, `Requested input: ${clean(proposal?.channels)} channel(s), ${clean(proposal?.sampleRate)} Hz, ${clean(proposal?.duration)} s`, `Placement: ${clean(proposal?.mode)}; start frame: ${clean(proposal?.startFrame)}; first WAV channel: ${Number.isSafeInteger(proposal?.destination) ? proposal.destination + 1 : 'unknown'}`, 'This proposal is untrusted and does not authorize a device or release.', 'Approve to select a protected input.'], signal); },
    selectInput({ candidate, signal }) { return question('Nodevision input selection', [`Input: ${clean(candidate?.name)}`, 'Approve to select this input. Deny to see the next input.', 'Enrollment and recording require separate approval.'], signal); },
    enrollment({ candidate, identity, signal }) { return question('Nodevision device enrollment', [`Device: ${clean(candidate?.name)}`, ...(identity ? [`USB ID: ${clean(identity.vendor)}:${clean(identity.product)}`, `USB serial: ${clean(identity.serial)}`, `Identity: ${clean(identity.model)}`] : []), `Availability: ${clean(candidate?.availability)}`, 'Operation: enroll this input for the current session.', 'Enrollment does not authorize recording.'], signal); },
    acquisition({ description, configuration, signal }) { return question('Nodevision acquisition approval', [`Device: ${clean(description?.device)}`, `Operation: ${clean(description?.operation)} (${clean(description?.accessMode)})`, `Channels: ${clean(description?.channels?.join(', '))}`, `Rate: ${clean(description?.sampleRate)} Hz; frames: ${clean(description?.maxFrames)}`, ...(configuration?.unit === 'V' ? [`Expected interval: ${clean(configuration?.timing?.interval)} s; origin: ${clean(configuration?.timing?.origin)} s`, 'Read an existing waveform only; no instrument settings will be changed.'] : []), `Scope: ${clean(description?.access)}; duration: ${clean(description?.lifetime)}`, 'Cancel or revoke the session to stop acquisition.'], signal); },
    release({ destination, description, configuration, ordinaryUid, signal }) { return question('Nodevision recording release', [`Device: ${clean(description?.device)}`, `Release to ordinary account UID: ${clean(ordinaryUid)}`, `Document label: ${clean(destination?.documentId)}`, `Document revision: ${clean(destination?.revision)}`, 'The document label was supplied by the ordinary workspace and is not independently authenticated.', `Placement: ${clean(configuration?.mode)}; start frame: ${clean(configuration?.startFrame)}; first WAV channel: ${Number.isSafeInteger(configuration?.destination) ? configuration.destination + 1 : 'unknown'}`, ...(description?.unit === 'V' ? [`Voltage full scale: ±${clean(configuration?.unitsPerFullScale)} V; rate mode: ${clean(configuration?.rateMode)}`] : []), 'The workspace will receive a copy. Device revocation cannot recall a released copy.'], signal); },
    dispose() { disposed = true; activeAbort?.abort(); }
  });
}
