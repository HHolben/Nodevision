// Nodevision/scripts/inst021-p2/session-observer.mjs
// Observe a real logind session for human-operated lock and switch cases.
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const execute = promisify(execFile);
export function sessionObservation() {
  let activeSeen = false, switched = false, locked = false;
  return Object.freeze({
    observe({ active, lockedHint }) {
      if (typeof active !== 'boolean' || typeof lockedHint !== 'boolean') throw Error('Invalid logind session observation.');
      // An initially locked desktop is not the lock operation under test.
      if (active && !lockedHint) activeSeen = true;
      else if (!active && activeSeen) switched = true;
      if (activeSeen && lockedHint) locked = true;
    },
    reset() { activeSeen = false; switched = false; locked = false; },
    snapshot() { return { activeSeen, switched, locked }; }
  });
}
export async function observeProtectedSession() {
  const options = { env: { PATH: '/usr/bin:/bin', LANG: 'C' }, timeout: 3000, maxBuffer: 4096 };
  const display = (await execute('/usr/bin/loginctl', ['show-user', 'nv-protected', '--property=Display', '--value'], options)).stdout.trim();
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(display)) throw Error('The protected logind session is unavailable.');
  const observation = sessionObservation(); let stopped = false, running = false, failure;
  async function poll() {
    if (stopped || running || failure) return; running = true;
    try {
      const { stdout } = await execute('/usr/bin/loginctl', ['show-session', display, '--property=Active', '--property=LockedHint'], options);
      const entries = Object.fromEntries(stdout.trim().split('\n').map(line => line.split('=')));
      if (!['yes', 'no'].includes(entries.Active) || !['yes', 'no'].includes(entries.LockedHint)) throw Error('Logind returned an invalid session state.');
      observation.observe({ active: entries.Active === 'yes', lockedHint: entries.LockedHint === 'yes' });
    } catch (error) { failure = error; } finally { running = false; }
  }
  await poll(); if (failure) throw failure;
  const timer = setInterval(() => { void poll(); }, 250); timer.unref?.();
  return Object.freeze({
    async arm() {
      const deadline = Date.now() + 60000;
      while (running && Date.now() < deadline) await new Promise(resolve => setTimeout(resolve, 20));
      if (running || stopped || failure) throw failure || Error('Protected session observation is unavailable.');
      observation.reset();
      while (Date.now() < deadline && !observation.snapshot().activeSeen) {
        await poll(); if (failure) throw failure;
        if (!observation.snapshot().activeSeen) await new Promise(resolve => setTimeout(resolve, 100));
      }
      if (!observation.snapshot().activeSeen) throw Error('The protected session was not active at the requested phase.');
    },
    snapshot() { if (failure) throw failure; return observation.snapshot(); }, stop() { stopped = true; clearInterval(timer); }
  });
}
