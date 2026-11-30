// Nodevision/ApplicationSystem/routes/api/fileSaveRoutes/persistence/linux/isolation.test.mjs
// This test exercises the production Landlock worker with disposable Notebook and settings roots. It checks denied outside access, settings write boundaries, moved-directory handling, and unavailable launcher behavior.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { nodeForWorker, startWorker } from './workerClient.mjs';
import { saveNotebookDocument } from '../service.mjs';

test('packaged runtime selects a separate Node executable', () => {
  assert.equal(nodeForWorker({ packaged: true, current: '/opt/nodevision', override: '' }), 'node');
  assert.equal(nodeForWorker({ packaged: true, current: '/opt/nodevision', override: '/opt/node' }), '/opt/node');
});

test('isolated backup retention honors configured cutoff', { skip: process.platform !== 'linux' }, async () => {
  const temp = await fs.mkdtemp(path.join(os.tmpdir(), 'nodevision-retention-'));
  const notebookRoot = path.join(temp, 'Notebook'), userSettingsRoot = path.join(temp, 'UserSettings');
  await fs.mkdir(notebookRoot); await fs.mkdir(userSettingsRoot);
  await fs.writeFile(path.join(userSettingsRoot, 'NotebookBackupSettings.json'), '{"retentionHours":1}');
  const save = content => saveNotebookDocument({ notebookRoot, userSettingsRoot, relativePath: 'file.txt', content });
  try {
    await save('first');
    const backup = await save('second');
    const old = new Date(Date.now() - 2 * 3600000);
    await fs.utimes(backup.backupPath, old, old);
    const latest = await save('third');
    assert.equal(await fs.readFile(latest.backupPath, 'utf8'), 'second');
    await assert.rejects(fs.stat(backup.backupPath), { code: 'ENOENT' });
  } finally { await fs.rm(temp, { recursive: true, force: true }); }
});

test('isolated worker rejects outside roots and settings writes outside backups', { skip: process.platform !== 'linux' }, async () => {
  const temp = await fs.mkdtemp(path.join(os.tmpdir(), 'nodevision-landlock-test-'));
  const notebook = path.join(temp, 'Notebook'), settings = path.join(temp, 'UserSettings'), outside = path.join(temp, 'outside');
  await fs.mkdir(notebook); await fs.mkdir(settings); await fs.mkdir(outside);
  await fs.writeFile(path.join(outside, 'secret.txt'), 'secret');
  let worker;
  try {
    worker = startWorker(notebook, settings);
    await assert.rejects(worker.request({ op: 'open', root: outside, parts: ['secret.txt'] }), { code: 'EACCES' });
    worker.close();
    worker = startWorker(notebook, settings);
    await assert.rejects(worker.request({ op: 'open', root: settings, parts: ['unapproved', 'file.txt'] }), { code: 'EACCES' });
    worker.close();
    worker = startWorker(notebook, settings, { python: path.join(temp, 'missing-python') });
    await assert.rejects(worker.request({ op: 'open', root: notebook, parts: ['file.txt'] }), { code: 'PERSISTENCE_ISOLATION_UNAVAILABLE', message: /Python 3 was not found/ });
    worker.close();
    worker = startWorker(notebook, settings, { node: path.join(temp, 'missing-node') });
    await assert.rejects(worker.request({ op: 'open', root: notebook, parts: ['file.txt'] }), { code: 'PERSISTENCE_ISOLATION_UNAVAILABLE', message: /Node executable missing/ });
    worker.close();
    worker = startWorker(notebook, settings, { workerPath: path.join(temp, 'missing-worker.mjs') });
    await assert.rejects(worker.request({ op: 'open', root: notebook, parts: ['file.txt'] }), { code: 'PERSISTENCE_ISOLATION_UNAVAILABLE', message: /worker resource missing/ });
    worker.close();
    worker = startWorker(notebook, settings, { launcherPath: path.join(temp, 'missing-launcher.py') });
    await assert.rejects(worker.request({ op: 'open', root: notebook, parts: ['file.txt'] }), { code: 'PERSISTENCE_ISOLATION_UNAVAILABLE', message: /launcher missing/ });
    worker.close();
    worker = startWorker(notebook, settings, { node: 'node' });
    await worker.request({ op: 'open', root: notebook, parts: ['file.txt'] });
    assert.equal(await worker.request({ op: 'read' }), null);
    await worker.request({ op: 'close' });
    assert.equal(await fs.readFile(path.join(outside, 'secret.txt'), 'utf8'), 'secret');
    assert.equal(await fs.stat(path.join(settings, 'unapproved')).then(() => true, () => false), false);
    await fs.writeFile(path.join(settings, 'private.txt'), 'private');
    const probe = path.join(notebook, 'read-probe.mjs');
    const app = path.join(temp, 'ApplicationSystem');
    await fs.mkdir(app);
    await fs.writeFile(path.join(app, 'private.txt'), 'private');
    const targets = [path.join(settings, 'private.txt'), path.join(app, 'private.txt'), '/proc/self/environ'];
    await fs.writeFile(probe, `import fs from 'node:fs/promises'; for (const file of ${JSON.stringify(targets)}) { try { await fs.readFile(file); console.log('ALLOWED'); } catch (e) { console.log(e.code); } }`);
    const directory = path.dirname(fileURLToPath(import.meta.url));
    const launcher = path.join(directory, 'landlock.py');
    const child = spawn('python3', [launcher, notebook, settings, app, process.execPath, probe]);
    let output = '', errors = '';
    child.stdout.on('data', data => { output += data; });
    child.stderr.on('data', data => { errors += data; });
    const exit = await new Promise((resolve, reject) => { child.on('error', reject); child.on('close', resolve); });
    assert.equal(exit, 0, errors);
    assert.deepEqual(output.trim().split('\n'), ['EACCES', 'EACCES', 'EACCES']);
    worker.close();
    worker = startWorker(notebook, settings);
    await worker.request({ op: 'ready' });
    await fs.rename(notebook, path.join(temp, 'moved-notebook'));
    await fs.mkdir(notebook);
    await assert.rejects(worker.request({ op: 'open', root: notebook, parts: ['file.txt'] }), { code: 'PERSISTENCE_DIRECTORY_MOVED' });
    assert.deepEqual(await fs.readdir(notebook), []);
    worker.close();
    worker = startWorker('', settings);
    await worker.request({ op: 'ready' });
    await fs.rename(path.join(settings, 'NotebookBackups'), path.join(temp, 'moved-backups'));
    await fs.mkdir(path.join(settings, 'NotebookBackups'));
    await assert.rejects(worker.request({ op: 'backup', root: settings, name: 'copy.txt', data: 'eA==' }), { code: 'PERSISTENCE_DIRECTORY_MOVED' });
    await assert.rejects(worker.request({ op: 'prune', root: settings, cutoff: Date.now() }), { code: 'PERSISTENCE_DIRECTORY_MOVED' });
    assert.deepEqual(await fs.readdir(path.join(temp, 'moved-backups')), []);
    worker.close();
    await fs.rmdir(path.join(settings, 'NotebookBackups'));
    await fs.symlink(outside, path.join(settings, 'NotebookBackups'));
    worker = startWorker('', settings);
    await assert.rejects(worker.request({ op: 'ready' }), { code: 'PERSISTENCE_ISOLATION_UNAVAILABLE' });
    assert.deepEqual(await fs.readdir(outside), ['secret.txt']);
  } finally {
    if (worker) worker.close();
    await fs.rm(temp, { recursive: true, force: true });
  }
});
