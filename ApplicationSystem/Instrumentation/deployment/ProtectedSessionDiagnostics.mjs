// Nodevision/ApplicationSystem/Instrumentation/deployment/ProtectedSessionDiagnostics.mjs
// This read-only diagnostic reports necessary desktop, runtime, executable ownership and SELinux observations for a proposed protected session. It never authorizes hardware or treats environment variables and socket ownership as proof of isolation.
import { lstat, readFile, realpath } from 'node:fs/promises';
import { isAbsolute, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { inspectReleaseOwnership } from './ReleaseOwnership.mjs';

async function privateDirectory(path, uid) {
  if (typeof path !== 'string' || !isAbsolute(path) || resolve(path) !== path) return 'failed';
  try {
    const info = await lstat(path);
    return info.isDirectory() && !info.isSymbolicLink() && info.uid === uid && !(info.mode & 0o077) && await realpath(path) === path ? 'observed' : 'failed';
  } catch { return 'unavailable'; }
}
async function privateSocket(runtime, name, uid) {
  if (typeof name !== 'string' || !/^[A-Za-z0-9_.-]+$/.test(name)) return 'failed';
  try {
    const info = await lstat(join(runtime, name));
    return info.isSocket() && info.uid === uid && !(info.mode & 0o077) ? 'observed' : 'failed';
  } catch { return 'unavailable'; }
}
export async function inspectSessionEnvironment({ environment = process.env, uid = process.getuid?.() } = {}) {
  if (!Number.isSafeInteger(uid)) throw TypeError('Session identity required.');
  const runtime = environment.XDG_RUNTIME_DIR, runtimeState = await privateDirectory(runtime, uid);
  const wayland = runtimeState === 'observed' && environment.XDG_SESSION_TYPE === 'wayland' ? await privateSocket(runtime, environment.WAYLAND_DISPLAY, uid) : 'unavailable';
  const pipewire = runtimeState === 'observed' ? await privateSocket(runtime, environment.PIPEWIRE_REMOTE || 'pipewire-0', uid) : 'unavailable';
  const bus = runtimeState === 'observed' && environment.DBUS_SESSION_BUS_ADDRESS === `unix:path=${join(runtime, 'bus')}` ? await privateSocket(runtime, 'bus', uid) : 'unavailable';
  let selinux = 'unavailable';
  try { const value = (await readFile('/sys/fs/selinux/enforce', 'utf8')).trim(); selinux = value === '1' ? 'enforcing' : value === '0' ? 'permissive' : 'unknown'; } catch {}
  return Object.freeze({ uid, nonRoot: uid !== 0, runtime: runtimeState, waylandSocket: wayland, pipewireSocket: pipewire, sessionBus: bus, selinux });
}
export async function inspectProtectedSession({ release, environment = process.env, uid = process.getuid?.() } = {}) {
  if (typeof release !== 'string' || !isAbsolute(release) || !Number.isSafeInteger(uid)) throw TypeError('Absolute release directory and identity required.');
  const session = await inspectSessionEnvironment({ environment, uid });
  let ownership;
  try { ownership = await inspectReleaseOwnership(release); } catch { ownership = { status: 'unavailable', reason: 'Release ownership could not be inspected.' }; }
  return Object.freeze({ physicalEligible: false, ...session, releaseOwnership: ownership,
    limitation: 'Observations only: provenance, ACLs, compositor and audio isolation, portals, peer identity, hardware policy and cross-identity acceptance are unverified.' });
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    if (process.argv.length !== 3) throw Error('Usage: ProtectedSessionDiagnostics.mjs ABSOLUTE_RELEASE_DIRECTORY');
    process.stdout.write(`${JSON.stringify(await inspectProtectedSession({ release: process.argv[2] }), null, 2)}\n`);
  } catch (error) { process.stderr.write(`${error.message}\n`); process.exitCode = 1; }
}
