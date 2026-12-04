// Nodevision/ApplicationSystem/Instrumentation/ProtectedDeploymentDiagnostics.mjs
// These read-only observations are deployment diagnostics, not an authorization or physical launch check.

import { access, lstat, readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { inspectReleaseOwnership } from './deployment/ReleaseOwnership.mjs';
import { verifyInstrumentationRelease } from './deployment/ReleaseVerifier.mjs';

async function pathObservations(path) {
  const result = [];
  for (let current = resolve(path); ; current = dirname(current)) {
    try {
      const stat = await lstat(current);
      result.push({ path: current, uid: stat.uid, gid: stat.gid, mode: (stat.mode & 0o7777).toString(8), symbolicLink: stat.isSymbolicLink() });
    } catch (error) { result.push({ path: current, error: error.code || 'unavailable' }); }
    if (current === dirname(current)) break;
  }
  return result;
}

async function dependency(name, paths) {
  for (const path of paths) { try { await access(path); return { name, status: 'available', path }; } catch { /* Try the next standard location. */ } }
  return { name, status: 'unavailable' };
}

export async function inspectProtectedDeployment({ sourcePath, executablePath = process.execPath, releasePath } = {}) {
  if (typeof sourcePath !== 'string' || !sourcePath || typeof executablePath !== 'string' || !executablePath) throw TypeError('Source and executable paths are required.');
  let uidMap = 'unavailable';
  try { uidMap = (await readFile('/proc/self/uid_map', 'utf8')).trim(); } catch { /* Linux namespaces may be unavailable. */ }
  const dependencies = await Promise.all([dependency('node', ['/usr/bin/node', '/usr/local/bin/node']), dependency('chromium', ['/usr/bin/chromium', '/usr/bin/chromium-browser']), dependency('systemctl', ['/usr/bin/systemctl', '/bin/systemctl']), dependency('pipewire', ['/usr/bin/pipewire']), dependency('bubblewrap', ['/usr/bin/bwrap'])]);
  const environment = { sessionType: process.env.XDG_SESSION_TYPE || null, displayPresent: Boolean(process.env.DISPLAY), waylandPresent: Boolean(process.env.WAYLAND_DISPLAY), runtimeDirectoryPresent: Boolean(process.env.XDG_RUNTIME_DIR) };
  const checks = [
    { requirement: 'separate instrumentation identity', status: 'administrator-setup-required' },
    { requirement: 'administrator-controlled application release and dependencies', status: 'unverified' },
    { requirement: 'private protected runtime, IPC and process isolation', status: 'unverified' },
    { requirement: 'separate trusted desktop and audio session', status: 'unverified' },
    { requirement: 'hardware permissions and authorization', status: 'unverified' }
  ];
  let release;
  if (releasePath) {
    try { release = { ownership: await inspectReleaseOwnership(releasePath), integrity: await verifyInstrumentationRelease(releasePath) }; }
    catch (error) { release = { status: 'failed', reason: String(error.message || error) }; }
  }
  return Object.freeze({ platform: process.platform, dependencies, environment, checks, ...(release ? { release } : {}), uid: process.getuid?.() ?? null, euid: process.geteuid?.() ?? null,
    gid: process.getgid?.() ?? null, groups: process.getgroups?.() ?? [], uidMap,
    sourcePath: await pathObservations(sourcePath), executablePath: await pathObservations(executablePath),
    physicalEligible: false,
    blockers: Object.freeze(['No verified separate instrumentation identity and administrator-controlled executable installation.',
      'No verified protected IPC, desktop/audio service isolation, device authorization, and explicit export boundary.',
      'Filesystem mode and ownership observations alone do not establish ACL, mount, process, or executable integrity.']) });
}
