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
