// Nodevision/scripts/inst021-p2/snapshot.test.mjs
// This test checks that a disposable source export omits sensitive paths.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const execute = promisify(execFile), script = fileURLToPath(new URL('./snapshot.py', import.meta.url));
test('source snapshot excludes Notebook, private configuration, keys, and symlinks', async () => {
  const temp = await mkdtemp('/tmp/nv-p2-snapshot-test-'), repo = join(temp, 'repo'), archive = join(temp, 'source.tar.gz');
  try {
    await mkdir(join(repo, 'Notebook'), { recursive: true }); await mkdir(join(repo, 'ApplicationSystem/Instrumentation'), { recursive: true }); await mkdir(join(repo, 'docs'));
    for (const [name, data] of [['code.mjs', 'code'], ['.env', 'private'], ['Notebook/private.wav', 'private'], ['credential.key', 'private'], ['ApplicationSystem/Instrumentation/new.mjs', 'new'], ['docs/inst-021-p2-fedora-guest.md', 'guide'], ['docs/inst-021-p2-implementation-queue.md', 'queue']]) await writeFile(join(repo, name), data);
    await symlink('/etc/passwd', join(repo, 'ApplicationSystem/Instrumentation/link.mjs'));
    await execute('git', ['init', '-q', repo]); await execute('git', ['-C', repo, 'add', '-f', 'code.mjs', '.env', 'Notebook/private.wav', 'credential.key']);
    await execute('/usr/bin/python3', ['-I', script, archive], { cwd: repo });
    const { stdout } = await execute('tar', ['-tzf', archive]); const paths = stdout.trim().split('\n');
    assert.deepEqual(paths, ['ApplicationSystem/Instrumentation/new.mjs', 'code.mjs', 'docs/inst-021-p2-fedora-guest.md', 'docs/inst-021-p2-implementation-queue.md']);
    await assert.rejects(execute('/usr/bin/python3', ['-I', script, archive], { cwd: repo }), /new absolute path/);
  } finally { await rm(temp, { recursive: true, force: true }); }
});
