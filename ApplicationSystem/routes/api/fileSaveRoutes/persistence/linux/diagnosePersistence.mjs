// Nodevision/ApplicationSystem/routes/api/fileSaveRoutes/persistence/linux/diagnosePersistence.mjs
// Run as the server identity, using disposable fixtures on a selected filesystem.
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { nodeForWorker, startWorker } from './workerClient.mjs';
import { saveNotebookDocument } from '../service.mjs';
import { readMetadata } from './metadata.mjs';

const exec = promisify(execFile);
const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../../../..');
const args = process.argv.slice(2);
if (args.includes('--help') || args.length % 2 || args.some((v, i) => i % 2 === 0 && !['--dir', '--pid'].includes(v)) || (args.includes('--pid') && !/^\d+$/.test(args[args.indexOf('--pid') + 1]))) {
  console.log('Usage: node ApplicationSystem/routes/api/fileSaveRoutes/persistence/linux/diagnosePersistence.mjs [--dir EXISTING_DIRECTORY] [--pid SERVER_PID]');
  process.exit(args.includes('--help') ? 0 : 2);
}
const base = path.resolve(args.includes('--dir') ? args[args.indexOf('--dir') + 1] : os.tmpdir());
const serverPid = args.includes('--pid') ? args[args.indexOf('--pid') + 1] : null;
async function command(label, command, args, options = {}) {
  try { const { stdout } = await exec(command, args, { cwd: repo, maxBuffer: 1024 * 1024, ...options }); console.log(`${label}:\n${stdout.trim() || '(empty)'}`); }
  catch (error) { console.log(`${label}: unavailable (${error.code || 'failed'})${error.stdout ? `\n${error.stdout.trim()}` : ''}`); }
}
function reportError(stage, error) {
  console.error(`FAIL ${stage}: ${error.message}; code=${error.code || 'unknown'}; operation=${error.operation || 'unknown'}; reason=${error.reason || 'unknown'}; osCode=${error.osCode || 'unknown'}`);
}
const hash = value => createHash('sha256').update(value).digest('hex');
let temporary, worker, stage = 'environment';
try {
  if (process.platform !== 'linux') throw Error('Linux persistence diagnostics require Linux');
  console.log(`Identity: uid=${process.getuid()} gid=${process.getgid()} groups=${process.getgroups().join(',')}`);
  console.log(`Node: ${process.version} ${process.execPath}; worker Node: ${nodeForWorker()}`);
  console.log(`OS: ${os.type()} ${os.release()} ${os.arch()}; probe parent: ${base}`);
  console.log('This describes the diagnostic process, not a running server. Compare with the server launch environment and revision.');
  if (serverPid) {
    try {
      console.log(`Server PID ${serverPid}: executable=${await fs.readlink(`/proc/${serverPid}/exe`)} cwd=${await fs.readlink(`/proc/${serverPid}/cwd`)}`);
      const status = await fs.readFile(`/proc/${serverPid}/status`, 'utf8');
      console.log(`Server status: ${status.split('\n').filter(x => /^(Uid|Gid|NoNewPrivs|Seccomp):/.test(x)).join('; ')}`);
      console.log('Running server revision: not recorded by the application; checkout HEAD does not prove loaded code identity. Restart after verifying the checkout.');
    } catch (error) { console.log(`Server process inspection unavailable: ${error.code}`); }
  } else console.log('Running server revision: unavailable without server instrumentation; pass --pid PID to inspect process identity.');
  for (const key of ['OPENSSL_CONF', 'OPENSSL_MODULES', 'NODE_OPTIONS', 'NODEVISION_NODE_EXECUTABLE']) console.log(`${key}: ${process.env[key] ? 'set' : 'unset'}`);
  for (const proc of ['/proc/self/status']) {
    try { const value = await fs.readFile(proc, 'utf8'); console.log(`${proc}: ${proc.endsWith('status') ? value.split('\n').filter(x => /^(NoNewPrivs|Seccomp):/.test(x)).join('; ') : value.trim()}`); } catch (error) { console.log(`${proc}: ${error.code}`); }
  }
  await command('Git commit', 'git', ['rev-parse', 'HEAD']);
  await command('Git working tree', 'git', ['status', '--short']);
  await command('Installed top-level dependencies', 'npm', ['list', '--depth=0']);
  await command('Mount and filesystem', 'findmnt', ['-T', base, '-o', 'TARGET,SOURCE,FSTYPE,OPTIONS']);
  await command('Parent ownership and permissions', 'stat', ['-c', '%U:%G uid=%u gid=%g mode=%a %n', base]);
  await command('Parent ACL (includes default ACL)', 'getfacl', ['-cpn', base]);
  await command('SELinux state', 'getenforce', []);
  await command('Landlock ABI', 'python3', ['-c', "import ctypes; l=ctypes.CDLL(None,use_errno=True); n=l.syscall(444,0,0,1); print('ABI='+str(n)+' errno='+str(ctypes.get_errno()))"]);
  temporary = await fs.mkdtemp(path.join(base, '.nodevision-diagnostic-'));
  const notebookRoot = path.join(temporary, 'Notebook'), userSettingsRoot = path.join(temporary, 'Settings');
  await fs.mkdir(notebookRoot); await fs.mkdir(userSettingsRoot);
  stage = 'worker startup';
  worker = startWorker(notebookRoot, userSettingsRoot);
  await worker.request({ op: 'ready' });
  console.log('PASS worker startup (Landlock enforced)');
  worker.close(); worker = null;
  const file = path.join(notebookRoot, 'probe.txt');
  const save = (content, expectedSha256, relativePath = 'probe.txt') => saveNotebookDocument({ notebookRoot, userSettingsRoot, relativePath, content, expectedSha256 });
  stage = 'new document save'; await save('first', null);
  if (await fs.readFile(file, 'utf8') !== 'first') throw Error('Reopen did not match');
  console.log('PASS new document save and reopen');
  stage = 'metadata probe';
  const attributeProbe = await exec('python3', ['-c', "import errno,os,sys; p=sys.argv[1];\ntry: os.setxattr(p, b'user.nodevision_probe', b'probe'); print('PASS')\nexcept OSError as e: print(errno.errorcode.get(e.errno, str(e.errno)))", file]);
  const xattrStatus = attributeProbe.stdout.trim();
  if (xattrStatus === 'PASS') console.log('PASS disposable user extended attribute creation');
  else if (['ENOTSUP', 'EOPNOTSUPP'].includes(xattrStatus)) console.log(`UNSUPPORTED disposable user extended attributes (${xattrStatus})`);
  else throw Object.assign(Error('Cannot create disposable user extended attribute'), { operation: 'setxattr', osCode: xattrStatus });
  const handle = await fs.open(file, 'r+');
  let before;
  try { before = await readMetadata(handle); } finally { await handle.close(); }
  console.log(`Metadata enumeration: ${before === null ? 'unsupported' : Object.keys(before).length ? Object.keys(before).map(x => x === 'security.selinux' ? x : x === 'system.posix_acl_access' ? x : x.startsWith('user.') ? 'user.*' : 'other').join(', ') : 'no attributes'}`);
  await command('Disposable document ACL', 'getfacl', ['-cpn', file]);
  const statBefore = await fs.stat(file);
  stage = 'existing document replacement'; await save('second', hash('first'));
  if (await fs.readFile(file, 'utf8') !== 'second') throw Error('Reopen did not match');
  const afterHandle = await fs.open(file, 'r+'); let after;
  try { after = await readMetadata(afterHandle); } finally { await afterHandle.close(); }
  const statAfter = await fs.stat(file);
  if (JSON.stringify(before) !== JSON.stringify(after) || statBefore.uid !== statAfter.uid || statBefore.gid !== statAfter.gid || statBefore.mode !== statAfter.mode) throw Error('Metadata differs after replacement');
  console.log('PASS existing document replacement, reopen and enumerated metadata preservation');
  console.log(before?.['security.selinux'] ? 'PASS inherited SELinux label preserved byte-for-byte' : 'NOT TESTED SELinux label preservation (no label enumerated)');
  console.log(before?.['system.posix_acl_access'] ? 'PASS inherited access ACL preserved' : 'NOT TESTED extended ACL preservation (none inherited)');
  stage = 'Save As'; await save('copy', null, 'copy.txt');
  if (await fs.readFile(path.join(notebookRoot, 'copy.txt'), 'utf8') !== 'copy') throw Error('Copy did not match');
  console.log('PASS Save As and reopen');
  stage = 'save failure recovery';
  let rejected = false;
  try { await save('unsaved edits', hash('stale')); } catch (error) { if (error.code !== 'REVISION_CONFLICT') throw error; rejected = true; }
  if (!rejected || await fs.readFile(file, 'utf8') !== 'second') throw Error('Conflict did not preserve original');
  console.log('PASS stale revision rejected and original retained (editor dirty-state requires browser verification)');
  console.log('NOT TESTED directory-sync failure after rename; run the deterministic worker regression to exercise uncertain-commit reporting.');
  console.log('NOT TESTED editor unsaved-state recovery; run authenticated browser checks.');
  console.log('PASS disposable persistence transaction; no existing user document was modified.');
} catch (error) { reportError(stage, error); console.error('NOT TESTED remaining transaction stages after this failure.'); process.exitCode = 1; }
finally { worker?.close(); if (temporary) await fs.rm(temporary, { recursive: true, force: true }); }
