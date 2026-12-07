// Nodevision/ApplicationSystem/Instrumentation/deployment/CanaryAcceptance.mjs
// This command coordinates read-only probes against a disposable canary owned by a distinct identity. It validates the kernel-reported process identity before and after probing and never treats these partial checks as complete deployment acceptance.
import { readFile, stat } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { probeInstrumentationCanary } from './CanaryProbe.mjs';

async function processIdentity(pid) {
  const path = `/proc/${pid}`, info = await stat(path), record = await readFile(`${path}/stat`, 'utf8');
  const end = record.lastIndexOf(')'), fields = record.slice(end + 2).trim().split(/\s+/);
  if (end < 0 || fields.length < 20 || !/^\d+$/.test(fields[19])) throw Error('Protected process identity is unavailable.');
  return { uid: info.uid, start: fields[19] };
}

export async function runCanaryAcceptance({ directory, pid, expectedUid } = {}) {
  const observerUid = process.getuid?.();
  if (!Number.isSafeInteger(observerUid) || observerUid === 0 || !Number.isSafeInteger(expectedUid) || expectedUid <= 0 || expectedUid === observerUid || !Number.isSafeInteger(pid) || pid < 1) throw TypeError('Distinct non-root observer and protected identities are required.');
  const before = await processIdentity(pid);
  if (before.uid !== expectedUid) throw Error('Protected process UID differs from the expected identity.');
  const checks = await probeInstrumentationCanary(directory, pid), after = await processIdentity(pid);
  if (after.uid !== before.uid || after.start !== before.start) throw Error('Protected process changed during the canary probe.');
  const values = Object.values(checks), status = values.some(value => value === true) ? 'failed' : values.some(value => value !== false) ? 'inconclusive' : 'partial-pass';
  return Object.freeze({ status, observerUid, protectedUid: before.uid, checks,
    limitation: 'Disposable filesystem, process and socket probes only; display, audio, provenance, old detached processes, credentials and hardware policy require separate acceptance.' });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const [directory, pid, expectedUid, ...extra] = process.argv.slice(2);
    if (extra.length || !/^\d+$/.test(pid || '') || !/^\d+$/.test(expectedUid || '')) throw Error('Usage: CanaryAcceptance.mjs CANARY_DIRECTORY PROTECTED_PID PROTECTED_UID');
    const result = await runCanaryAcceptance({ directory, pid: Number(pid), expectedUid: Number(expectedUid) });
    process.stdout.write(`${JSON.stringify(result, null, 2)}\n`); if (result.status !== 'partial-pass') process.exitCode = 1;
  } catch (error) { process.stderr.write(`${error.message}\n`); process.exitCode = 1; }
}
