// Nodevision/ApplicationSystem/routes/api/fileSaveRoutes/persistence/service.test.mjs
// This test exercises the production Notebook persistence transaction in disposable Linux directories. It checks revisions, recovery copies, binary content, permissions, and rejected filesystem substitutions.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { createNotebookPersistenceService, saveNotebookDocument } from './service.mjs';
import { linuxPersistenceAdapter } from './linux/adapter.mjs';

const digest = value => createHash('sha256').update(value).digest('hex');

test('production persistence retains recovery bytes and rejects unsafe Linux paths', { skip: process.platform !== 'linux' }, async () => {
  const temp = await fs.mkdtemp(path.join(os.tmpdir(), 'nodevision-persistence-'));
  const notebookRoot = path.join(temp, 'Notebook');
  const userSettingsRoot = path.join(temp, 'UserSettings');
  const outside = path.join(temp, 'outside');
  await fs.mkdir(notebookRoot); await fs.mkdir(userSettingsRoot); await fs.mkdir(outside);
  const save = (relativePath, content, options = {}) => saveNotebookDocument({ notebookRoot, userSettingsRoot, relativePath, content, ...options });
  try {
    await save('pages/a.html', '<p>old</p>', { expectedSha256: null });
    await fs.chmod(path.join(notebookRoot, 'pages/a.html'), 0o640);
    const originalStat = await fs.stat(path.join(notebookRoot, 'pages/a.html'));
    const saved = await save('pages/a.html', '<p>new</p>', { expectedSha256: digest('<p>old</p>') });
    assert.equal(await fs.readFile(saved.backupPath, 'utf8'), '<p>old</p>');
    assert.equal((await fs.stat(path.join(notebookRoot, 'pages/a.html'))).mode & 0o777, 0o640);
    const savedStat = await fs.stat(path.join(notebookRoot, 'pages/a.html'));
    assert.equal(savedStat.uid, originalStat.uid); assert.equal(savedStat.gid, originalStat.gid);
    const backupDir = path.dirname(saved.backupPath);
    const beforeConflict = await fs.readdir(backupDir);
    await assert.rejects(save('pages/a.html', 'bad', { expectedSha256: digest('<p>old</p>') }), { code: 'REVISION_CONFLICT' });
    assert.deepEqual(await fs.readdir(backupDir), beforeConflict);
    assert.equal(await fs.readFile(path.join(notebookRoot, 'pages/a.html'), 'utf8'), '<p>new</p>');
    const competing = await Promise.allSettled([
      save('pages/a.html', 'winner', { expectedSha256: digest('<p>new</p>') }),
      save('pages/a.html', 'loser', { expectedSha256: digest('<p>new</p>') }),
    ]);
    assert.equal(competing.filter(result => result.status === 'fulfilled').length, 1);
    assert.equal(competing.filter(result => result.status === 'rejected' && result.reason.code === 'REVISION_CONFLICT').length, 1);
    await save('recovered.html', await fs.readFile(saved.backupPath, 'utf8'));
    assert.equal(await fs.readFile(path.join(notebookRoot, 'recovered.html'), 'utf8'), '<p>old</p>');
    await save('Notebook/Notebook/nested.txt', 'first');
    const nestedBackup = await save('Notebook/Notebook/nested.txt', 'second');
    assert.equal(await fs.readFile(nestedBackup.backupPath, 'utf8'), 'first');
    const bytes = Buffer.from([0, 255, 77, 84, 104, 100]);
    await save('score.mid', bytes.toString('base64'), { encoding: 'base64' });
    assert.deepEqual(await fs.readFile(path.join(notebookRoot, 'score.mid')), bytes);
    await fs.symlink(outside, path.join(notebookRoot, 'escape'));
    await assert.rejects(save('escape/outside.txt', 'bad'));
    await assert.rejects(save('../outside/outside.txt', 'bad'));
    await fs.symlink(path.join(outside, 'target'), path.join(notebookRoot, 'linked.txt'));
    await assert.rejects(save('linked.txt', 'bad'));
    const secret = 'disposable-private-document-marker';
    await fs.writeFile(path.join(outside, 'private.html'), secret);
    await fs.symlink(path.join(outside, 'private.html'), path.join(notebookRoot, 'private.html'));
    await assert.rejects(save('private.html', '<html><body>replacement</body></html>', { editorKind: 'html-wysiwyg', expectedSha256: digest(secret) }), error => {
      assert.equal(error.message.includes(secret), false);
      return true;
    });
    assert.equal(await fs.readFile(path.join(outside, 'private.html'), 'utf8'), secret);
    await fs.symlink(outside, path.join(userSettingsRoot, 'NotebookBackups', 'unsafe'));
    await save('unsafe/file.txt', 'first');
    await assert.rejects(save('unsafe/file.txt', 'second'));
    assert.equal(await fs.readFile(path.join(notebookRoot, 'unsafe/file.txt'), 'utf8'), 'first');
    assert.deepEqual(await fs.readdir(outside), ['private.html']);
    await assert.rejects(save('unsupported.txt', 'x', { encoding: 'unsupported' }), { code: 'UNSUPPORTED_ENCODING' });
    assert.equal(await fs.stat(path.join(notebookRoot, 'unsupported.txt')).then(() => true, () => false), false);
  } finally { await fs.rm(temp, { recursive: true, force: true }); }
});

test('production service rejects a directory moved after it was opened', { skip: process.platform !== 'linux' }, async () => {
  const temp = await fs.mkdtemp(path.join(os.tmpdir(), 'nodevision-moved-directory-'));
  const notebookRoot = path.join(temp, 'Notebook');
  const userSettingsRoot = path.join(temp, 'UserSettings');
  await fs.mkdir(path.join(notebookRoot, 'folder'), { recursive: true });
  await fs.mkdir(userSettingsRoot);
  const adapter = {
    ...linuxPersistenceAdapter,
    async openDocument(...args) {
      const opened = await linuxPersistenceAdapter.openDocument(...args);
      await fs.rename(path.join(notebookRoot, 'folder'), path.join(temp, 'moved'));
      return opened;
    },
  };
  try {
    const save = createNotebookPersistenceService(adapter);
    await assert.rejects(save({ notebookRoot, userSettingsRoot, relativePath: 'folder/file.txt', content: 'data' }), { code: 'PERSISTENCE_DIRECTORY_MOVED' });
    assert.deepEqual(await fs.readdir(path.join(temp, 'moved')), []);
  } finally { await fs.rm(temp, { recursive: true, force: true }); }
});

test('production service detects an observed move before replacement', { skip: process.platform !== 'linux' }, async () => {
  const temp = await fs.mkdtemp(path.join(os.tmpdir(), 'nodevision-moved-replacement-'));
  const notebookRoot = path.join(temp, 'Notebook');
  const userSettingsRoot = path.join(temp, 'UserSettings');
  await fs.mkdir(path.join(notebookRoot, 'folder'), { recursive: true });
  await fs.mkdir(userSettingsRoot);
  await fs.writeFile(path.join(notebookRoot, 'folder', 'file.txt'), 'original');
  const adapter = {
    ...linuxPersistenceAdapter,
    async openDocument(...args) {
      const opened = await linuxPersistenceAdapter.openDocument(...args);
      return { ...opened, async read() {
        const snapshot = await opened.read();
        await fs.rename(path.join(notebookRoot, 'folder'), path.join(temp, 'moved'));
        return snapshot;
      } };
    },
  };
  try {
    const save = createNotebookPersistenceService(adapter);
    await assert.rejects(save({ notebookRoot, userSettingsRoot, relativePath: 'folder/file.txt', content: 'changed' }), { code: 'PERSISTENCE_DIRECTORY_MOVED' });
    assert.equal(await fs.readFile(path.join(temp, 'moved', 'file.txt'), 'utf8'), 'original');
  } finally { await fs.rm(temp, { recursive: true, force: true }); }
});
