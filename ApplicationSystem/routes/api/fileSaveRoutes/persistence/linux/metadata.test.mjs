// Nodevision/ApplicationSystem/routes/api/fileSaveRoutes/persistence/linux/metadata.test.mjs
// These tests exercise Linux access control and extended-attribute preservation through the actual isolated Notebook persistence service. All files and attributes belong to disposable fixtures.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { createNotebookPersistenceService } from '../service.mjs';
import { linuxPersistenceAdapter } from './adapter.mjs';
import { applyMetadata } from './metadata.mjs';
import { readDocument, replaceDocument } from './files.mjs';

const exec = promisify(execFile);
const python = (script, ...args) => exec('python3', ['-c', script, ...args]);

// Exercise actual kernel ACL and user attribute values before and after replacement.
test('isolated save preserves ACL, extended attributes, owner and mode together', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'nv-metadata-'));
  const notebookRoot = path.join(root, 'Notebook'), userSettingsRoot = path.join(root, 'Settings');
  const document = path.join(notebookRoot, 'document.txt');
  try {
    await fs.mkdir(notebookRoot); await fs.mkdir(userSettingsRoot);
    await fs.writeFile(document, 'before', { mode: 0o640 });
    await exec('setfacl', ['-m', 'u:12345:r--', document]);
    await python('import os,sys; os.setxattr(sys.argv[1], b"user.nodevision_test", b"private-value")', document);
    const before = await fs.stat(document);
    const aclBefore = (await exec('getfacl', ['-cpn', document])).stdout;
    const save = createNotebookPersistenceService(linuxPersistenceAdapter);
    const backup = await save({ notebookRoot, userSettingsRoot, relativePath: 'document.txt', content: 'after' });
    const after = await fs.stat(document);
    assert.equal(await fs.readFile(document, 'utf8'), 'after');
    assert.equal(await fs.readFile(backup.backupPath, 'utf8'), 'before');
    assert.equal(after.uid, before.uid); assert.equal(after.gid, before.gid);
    assert.equal(after.mode & 0o7777, before.mode & 0o7777);
    assert.equal((await exec('getfacl', ['-cpn', document])).stdout, aclBefore);
    assert.equal((await python('import os,sys; print(os.getxattr(sys.argv[1], b"user.nodevision_test").decode())', document)).stdout.trim(), 'private-value');
    assert.deepEqual((await fs.readdir(notebookRoot)).filter(name => name.startsWith('.nodevision-save-')), []);
  } finally { await fs.rm(root, { recursive: true, force: true }); }
});

// Refuse an unknown privileged namespace rather than copying it to a new inode.
test('metadata helper rejects unsupported metadata without revealing its value', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'nv-metadata-failure-'));
  const file = await fs.open(path.join(root, 'file'), 'w+');
  try {
    await assert.rejects(applyMetadata(file, { 'security.example': 'c2VjcmV0' }), error => error.code === 'PERSISTENCE_METADATA_UNAVAILABLE' && !error.message.includes('secret'));
  } finally { await file.close(); await fs.rm(root, { recursive: true, force: true }); }
});

// A default ACL gives the temporary inode different inherited metadata from the source.
test('replacement removes inherited ACL absent from source and preserves modes', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'nv-inherited-acl-'));
  const notebookRoot = path.join(root, 'Notebook'), userSettingsRoot = path.join(root, 'Settings');
  try {
    await fs.mkdir(notebookRoot); await fs.mkdir(userSettingsRoot);
    await exec('setfacl', ['-m', 'd:u:12345:rwx', notebookRoot]);
    const save = createNotebookPersistenceService(linuxPersistenceAdapter);
    for (const mode of [0o600, 0o640, 0o755]) {
      const name = `mode-${mode}.txt`, file = path.join(notebookRoot, name);
      await fs.writeFile(file, 'before');
      await exec('setfacl', ['-b', file]); await fs.chmod(file, mode);
      const before = (await exec('getfacl', ['-cpn', file])).stdout;
      await save({ notebookRoot, userSettingsRoot, relativePath: name, content: 'after' });
      assert.equal(await fs.readFile(file, 'utf8'), 'after');
      assert.equal((await fs.stat(file)).mode & 0o777, mode);
      assert.equal((await exec('getfacl', ['-cpn', file])).stdout, before);
    }
  } finally { await fs.rm(root, { recursive: true, force: true }); }
});

// A directory durability failure occurs after rename and must not be reported as a pre-commit rejection.
test('directory sync failure reports an uncertain committed replacement', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'nv-sync-failure-'));
  const directory = await fs.open(root, 'r');
  try {
    await fs.writeFile(path.join(root, 'document.txt'), 'original');
    const original = await readDocument(directory, 'document.txt');
    const failingDirectory = { fd: directory.fd, async sync() { throw Object.assign(Error('injected'), { code: 'EIO' }); } };
    await assert.rejects(replaceDocument(failingDirectory, 'document.txt', Buffer.from('new'), original), { code: 'PERSISTENCE_COMMIT_UNCERTAIN', operation: 'sync_directory', osCode: 'EIO' });
    assert.equal(await fs.readFile(path.join(root, 'document.txt'), 'utf8'), 'new');
    assert.deepEqual((await fs.readdir(root)).filter(name => name.startsWith('.nodevision-save-')), []);
  } finally { await directory.close(); await fs.rm(root, { recursive: true, force: true }); }
});

// Inject an unreproducible security label; the original survives and the temporary file is removed.
test('unreproducible metadata aborts before replacement', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'nv-label-failure-'));
  const directory = await fs.open(root, 'r');
  try {
    await fs.writeFile(path.join(root, 'document.txt'), 'original');
    const original = await readDocument(directory, 'document.txt');
    original.metadata = { ...(original.metadata || {}), 'security.selinux': 'dW5tYXRjaGVk' };
    await assert.rejects(replaceDocument(directory, 'document.txt', Buffer.from('new'), original), { code: 'PERSISTENCE_METADATA_UNAVAILABLE', operation: 'verify_inherited_label', reason: 'security_label' });
    assert.equal(await fs.readFile(path.join(root, 'document.txt'), 'utf8'), 'original');
    assert.deepEqual((await fs.readdir(root)).filter(name => name.startsWith('.nodevision-save-')), []);
  } finally { await directory.close(); await fs.rm(root, { recursive: true, force: true }); }
});
