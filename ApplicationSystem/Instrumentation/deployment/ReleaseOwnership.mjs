// Nodevision/ApplicationSystem/Instrumentation/deployment/ReleaseOwnership.mjs
// Root ownership and mode checks are necessary observations, not proof against ACLs, mounts or mutable dependencies.

import { lstat, readdir } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';

export async function inspectReleaseOwnership(root) {
  const problems = [], visited = new Set(); let checked = 0;
  async function check(path, recurse) {
    if (visited.has(path)) return; visited.add(path);
    const info = await lstat(path); checked++;
    if (info.isSymbolicLink() || info.uid !== 0 || (info.mode & 0o022) !== 0 || (!info.isDirectory() && !info.isFile())) problems.push(path);
    if (checked > 256) throw Error('Release path count exceeds limit.');
    if (recurse && info.isDirectory() && !info.isSymbolicLink()) for (const name of await readdir(path)) await check(join(path, name), true);
  }
  const target = resolve(root); await check(target, true);
  for (let parent = dirname(target); ; parent = dirname(parent)) { await check(parent, false); if (parent === dirname(parent)) break; }
  return Object.freeze({ status: problems.length ? 'failed' : 'unverified', checked, problems,
    reason: problems.length ? 'Non-root ownership, writable mode, symlink or unsupported file observed.' : 'Ownership and mode checks passed; ACLs, mounts, provenance and dependencies remain unverified.' });
}
