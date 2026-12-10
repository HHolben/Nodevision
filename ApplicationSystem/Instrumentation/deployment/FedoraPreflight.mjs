// Nodevision/ApplicationSystem/Instrumentation/deployment/FedoraPreflight.mjs
// Read-only observations for a proposed Fedora deployment; no device enumeration, launch or authority decision.
import { constants } from 'node:fs';
import { access, open, realpath, stat } from 'node:fs/promises';
import { isAbsolute } from 'node:path';
import { platform, release as kernelRelease, arch } from 'node:os';
import { pathToFileURL } from 'node:url';
import { inspectSessionEnvironment, inspectProtectedSession } from './ProtectedSessionDiagnostics.mjs';
import { verifyInstrumentationRelease } from './ReleaseVerifier.mjs';

const programs = Object.freeze({
  node: ['/usr/bin/node', '/usr/local/bin/node'], chromium: ['/usr/bin/chromium', '/usr/bin/chromium-browser'],
  python: ['/usr/bin/python3'], systemctl: ['/usr/bin/systemctl', '/bin/systemctl'],
  pipewire: ['/usr/bin/pipewire'], wireplumber: ['/usr/bin/wireplumber'],
  portal: ['/usr/libexec/xdg-desktop-portal', '/usr/lib/xdg-desktop-portal']
});

export function parseOsRelease(text) {
  if (typeof text !== 'string' || text.length > 16384) throw TypeError('Invalid operating-system metadata.');
  const values = Object.create(null);
  for (const line of text.split(/\r?\n/)) {
    const match = /^(ID|ID_LIKE|VERSION_ID|PRETTY_NAME)=(.*)$/.exec(line); if (!match) continue;
    let value = match[2];
    if (value.startsWith('"') && value.endsWith('"')) value = value.slice(1, -1).replace(/\\([\\"$`])/g, '$1');
    else if (value.startsWith("'") && value.endsWith("'")) value = value.slice(1, -1);
    if (!value || value.length > 256 || /[\x00-\x1f\x7f]/.test(value)) continue;
    values[match[1]] = value;
  }
  return Object.freeze({ id: values.ID || null, idLike: values.ID_LIKE || null, version: values.VERSION_ID || null, name: values.PRETTY_NAME || null });
}
async function osRelease() {
  for (const path of ['/etc/os-release', '/usr/lib/os-release']) {
    let file;
    try {
      file = await open(path, 'r'); const buffer = Buffer.alloc(16385); let length = 0;
      while (length < buffer.length) { const { bytesRead } = await file.read(buffer, length, buffer.length - length, length); if (!bytesRead) break; length += bytesRead; }
      if (length > 16384) throw Error('Operating-system metadata exceeds the limit.');
      return parseOsRelease(buffer.subarray(0, length).toString('utf8'));
    } catch { /* Missing or unreadable metadata is not proof of a platform. */ }
    finally { await file?.close(); }
  }
  return parseOsRelease('');
}
async function executable(paths) {
  for (const path of paths) {
    try { await access(path, constants.X_OK); if ((await stat(path)).isFile()) return { status: 'observed', path, resolvedPath: await realpath(path) }; } catch { /* Try another fixed location. */ }
  }
  return { status: 'unavailable-in-checked-locations' };
}

export async function inspectFedoraPreflight({ release, environment = process.env, uid = process.getuid?.() } = {}) {
  if (release !== undefined && (typeof release !== 'string' || !isAbsolute(release))) throw TypeError('An absolute release directory is required.');
  if (!Number.isSafeInteger(uid)) throw TypeError('A session identity is required.');
  const [os, session, entries] = await Promise.all([osRelease(), inspectSessionEnvironment({ environment, uid }),
    Promise.all(Object.entries(programs).map(async ([name, paths]) => [name, await executable(paths)]))]);
  let stagedRelease = { status: 'not-provided' };
  if (release) {
    try { stagedRelease = { status: 'inspected', integrity: await verifyInstrumentationRelease(release), ownership: (await inspectProtectedSession({ release, environment, uid })).releaseOwnership }; }
    catch (error) { stagedRelease = { status: 'failed', reason: String(error?.message || error) }; }
  }
  return Object.freeze({ platform: platform(), kernel: kernelRelease(), architecture: arch(), operatingSystem: os,
    fedoraReported: os.id ? os.id === 'fedora' : null, sessionTypeReported: ['wayland', 'x11', 'tty'].includes(environment.XDG_SESSION_TYPE) ? environment.XDG_SESSION_TYPE : 'unknown',
    displayPresent: Boolean(environment.DISPLAY), session, programs: Object.fromEntries(entries), release: stagedRelease,
    physicalEligible: false, checksStillRequired: ['independent release provenance and administrator-controlled installation', 'distinct identity and cross-identity process and IPC tests', 'separate trusted graphical, audio and portal session', 'device-specific authorization and protected recording storage', 'target Fedora and supervised hardware acceptance'],
    limitations: 'Presence and session observations do not prove isolation or trust; no microphone or instrument was queried. Environment and release content may change after this report.' });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const args = process.argv.slice(2);
    if (args.length && (args.length !== 2 || args[0] !== '--release')) throw Error('Usage: FedoraPreflight.mjs [--release ABSOLUTE_RELEASE_DIRECTORY]');
    process.stdout.write(`${JSON.stringify(await inspectFedoraPreflight({ release: args[1] }), null, 2)}\n`);
  } catch (error) { process.stderr.write(`${error.message}\n`); process.exitCode = 1; }
}
