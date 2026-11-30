// Nodevision/ApplicationSystem/routes/api/fileSaveRoutes/persistence/linux/recovery.test.mjs
// These integration tests exercise metadata-aware and legacy recovery through the isolated production persistence service. Disposable files demonstrate recovery integrity, access restrictions, failure handling, and retention.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { createHash } from 'node:crypto';
import { createNotebookPersistenceService, createNotebookRecoveryService } from '../service.mjs';
import { linuxPersistenceAdapter } from './adapter.mjs';

const exec = promisify(execFile);
const python = (script, ...args) => exec('python3', ['-c', script, ...args]);

// Restore an actual saved snapshot and reject corrupted records before replacement.
test('metadata-aware recovery restores access and content and rejects damage', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'nv-recovery-'));
  const notebookRoot = path.join(root, 'Notebook'), userSettingsRoot = path.join(root, 'Settings');
  const document = path.join(notebookRoot, 'document.txt');
  const save = createNotebookPersistenceService(linuxPersistenceAdapter);
  const recover = createNotebookRecoveryService(linuxPersistenceAdapter);
  const options = { notebookRoot, userSettingsRoot, relativePath: 'document.txt' };
  try {
    await fs.mkdir(notebookRoot); await fs.mkdir(userSettingsRoot);
    await fs.writeFile(document, 'original', { mode: 0o640 });
    await exec('setfacl', ['-m', 'u:12345:r--', document]);
    await python('import os,sys; os.setxattr(sys.argv[1], b"user.fixture", b"original-attribute")', document);
    const original = await fs.stat(document);
    const acl = (await exec('getfacl', ['-cpn', document])).stdout;
    const backup = await save({ ...options, content: 'changed' });
    assert.equal((await fs.stat(backup.backupPath)).mode & 0o777, 0o600);
    await fs.chmod(document, 0o600);
    await exec('setfacl', ['-b', document]);
    await python('import os,sys; os.setxattr(sys.argv[1], b"user.fixture", b"changed")', document);
    const backupFiles = await fs.readdir(path.dirname(backup.backupPath));
    await assert.rejects(recover({ ...options, backupRelativePath: backup.backupRelativePath, expectedSha256: '0'.repeat(64) }), { code: 'REVISION_CONFLICT' });
    assert.deepEqual(await fs.readdir(path.dirname(backup.backupPath)), backupFiles);
    assert.equal(await fs.readFile(document, 'utf8'), 'changed');
    const result = await recover({ ...options, backupRelativePath: backup.backupRelativePath });
    assert.equal(result.metadataRestored, true);
    const restored = await fs.stat(document);
    assert.equal(await fs.readFile(document, 'utf8'), 'original');
    assert.equal(restored.uid, original.uid); assert.equal(restored.gid, original.gid);
    assert.equal(restored.mode & 0o7777, original.mode & 0o7777);
    assert.equal((await exec('getfacl', ['-cpn', document])).stdout, acl);
    assert.equal((await python('import os,sys; print(os.getxattr(sys.argv[1], b"user.fixture").decode())', document)).stdout.trim(), 'original-attribute');
    await fs.writeFile(backup.backupPath, 'damaged');
    await assert.rejects(recover({ ...options, backupRelativePath: backup.backupRelativePath }), { code: 'PERSISTENCE_BACKUP_INVALID' });
    assert.equal(await fs.readFile(document, 'utf8'), 'original');
    await python('import os,sys; os.removexattr(sys.argv[1], b"user.nodevision.backup")', backup.backupPath);
    await assert.rejects(recover({ ...options, backupRelativePath: backup.backupRelativePath }), { code: 'PERSISTENCE_BACKUP_INVALID' });
    assert.equal(await fs.readFile(document, 'utf8'), 'original');
    await fs.writeFile(backup.backupPath, 'original');
    const metadata = { uid: original.uid, gid: original.gid, mode: original.mode & 0o7777, attributes: { 'system.posix_acl_access': 'AA==' } };
    const record = { version: 1, digest: createHash('sha256').update('original').update('\0').update(JSON.stringify(metadata)).digest('hex'), metadata };
    record.version = 2;
    await python('import os,sys; os.setxattr(sys.argv[1], b"user.nodevision.backup", sys.argv[2].encode())', backup.backupPath, JSON.stringify(record));
    await assert.rejects(recover({ ...options, backupRelativePath: backup.backupRelativePath }), { code: 'PERSISTENCE_BACKUP_INVALID' });
    record.version = 1;
    record.metadata.attributes = { 'security.invalid': 'AA==' };
    record.digest = createHash('sha256').update('original').update('\0').update(JSON.stringify(record.metadata)).digest('hex');
    await python('import os,sys; os.setxattr(sys.argv[1], b"user.nodevision.backup", sys.argv[2].encode())', backup.backupPath, JSON.stringify(record));
    await assert.rejects(recover({ ...options, backupRelativePath: backup.backupRelativePath }), { code: 'PERSISTENCE_BACKUP_INVALID' });
    record.metadata.attributes = { 'system.posix_acl_access': 'AA==' };
    record.digest = createHash('sha256').update('original').update('\0').update(JSON.stringify(record.metadata)).digest('hex');
    await python('import os,sys; os.setxattr(sys.argv[1], b"user.nodevision.backup", sys.argv[2].encode())', backup.backupPath, JSON.stringify(record));
    await assert.rejects(recover({ ...options, backupRelativePath: backup.backupRelativePath }), { code: 'PERSISTENCE_METADATA_UNAVAILABLE' });
    assert.equal(await fs.readFile(document, 'utf8'), 'original');
    assert.equal(await fs.readFile(backup.backupPath, 'utf8'), 'original');
    assert.deepEqual((await fs.readdir(notebookRoot)).filter(name => name.startsWith('.nodevision-save-')), []);
  } finally { await fs.rm(root, { recursive: true, force: true }); }
});

// Legacy recovery requires an explicit acknowledgement and retains destination metadata.
test('legacy backup needs explicit content-only recovery', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'nv-legacy-'));
  const notebookRoot = path.join(root, 'Notebook'), userSettingsRoot = path.join(root, 'Settings');
  const backupRoot = path.join(userSettingsRoot, 'NotebookBackups');
  const recover = createNotebookRecoveryService(linuxPersistenceAdapter);
  const options = { notebookRoot, userSettingsRoot, relativePath: 'document.txt', backupRelativePath: 'legacy.txt' };
  try {
    await fs.mkdir(notebookRoot); await fs.mkdir(backupRoot, { recursive: true });
    await fs.writeFile(path.join(notebookRoot, 'document.txt'), 'current', { mode: 0o640 });
    await fs.writeFile(path.join(backupRoot, 'legacy.txt'), 'legacy', { mode: 0o600 });
    await assert.rejects(recover(options), { code: 'PERSISTENCE_LEGACY_BACKUP' });
    assert.deepEqual(await recover({ ...options, allowLegacy: true }), { metadataRestored: false });
    assert.equal(await fs.readFile(path.join(notebookRoot, 'document.txt'), 'utf8'), 'legacy');
    assert.equal((await fs.stat(path.join(notebookRoot, 'document.txt'))).mode & 0o777, 0o640);
  } finally { await fs.rm(root, { recursive: true, force: true }); }
});

// The metadata is attached to each backup inode, so retention removes one complete record.
test('retention removes expired records and keeps recoverable metadata with retained backups', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'nv-recovery-retention-'));
  const notebookRoot = path.join(root, 'Notebook'), userSettingsRoot = path.join(root, 'Settings');
  const save = createNotebookPersistenceService(linuxPersistenceAdapter);
  const recover = createNotebookRecoveryService(linuxPersistenceAdapter);
  const options = { notebookRoot, userSettingsRoot, relativePath: 'doc.txt' };
  try {
    await fs.mkdir(notebookRoot); await fs.mkdir(userSettingsRoot);
    await fs.writeFile(path.join(notebookRoot, 'doc.txt'), 'one');
    const old = await save({ ...options, content: 'two' });
    const kept = await save({ ...options, content: 'three' });
    await fs.utimes(old.backupPath, new Date(0), new Date(0));
    await linuxPersistenceAdapter.pruneBackups(userSettingsRoot, Date.now() - 1000);
    await assert.rejects(fs.stat(old.backupPath), { code: 'ENOENT' });
    assert.equal((await recover({ ...options, backupRelativePath: kept.backupRelativePath })).metadataRestored, true);
    assert.equal(await fs.readFile(path.join(notebookRoot, 'doc.txt'), 'utf8'), 'two');
  } finally { await fs.rm(root, { recursive: true, force: true }); }
});
