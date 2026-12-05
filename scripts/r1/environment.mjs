// Nodevision/scripts/r1/environment.mjs
// Local runtime smoke checks use disposable files; they do not certify a deployment host.
import fs from 'node:fs/promises';
import { constants } from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';

const exec = promisify(execFile), results = [];
async function check(id, action) {
  try { const detail = await action(); results.push({ id, status: 'PASS', detail }); }
  catch (error) { results.push({ id, status: ['ENOENT', 'EPERM', 'EACCES', 'EOPNOTSUPP', 'ENOSYS', 'PERSISTENCE_ISOLATION_UNAVAILABLE'].includes(error.code) ? 'BLOCKED' : 'FAIL', detail: `${error.code || error.name}: ${error.message}; operation=${error.operation || 'unknown'}; reason=${error.reason || 'unknown'}` }); }
}
const temp = await fs.mkdtemp(path.join(os.tmpdir(), 'nodevision-r1-env-'));
try {
  await check('runtime.parent', async () => ({ executable: process.execPath, node: process.version, openssl: process.versions.openssl, os: `${os.type()} ${os.release()} ${os.arch()}` }));
  await check('runtime.child', async () => { const result = await exec(process.execPath, ['-e', "process.stdout.write('node-child-ok')"], { timeout: 5000 }); if (result.stdout !== 'node-child-ok') throw Error(`Expected Node child output was not received (received ${JSON.stringify(result.stdout)})`); return result.stdout; });
  await check('dependency.resolution', async () => Object.fromEntries(['express', 'esbuild', 'ws'].map(name => [name, import.meta.resolve(name)])));
  await check('filesystem.cross-directory-symlink', async () => {
    const a = path.join(temp, 'ssl'), b = path.join(temp, 'pki'); await fs.mkdir(a); await fs.mkdir(b);
    await fs.writeFile(path.join(b, 'value'), 'disposable'); await fs.symlink(path.join(b, 'value'), path.join(a, 'value'));
    if (await fs.readFile(path.join(a, 'value'), 'utf8') !== 'disposable') throw Error('Symlink target mismatch');
    return 'Disposable cross-directory link resolved';
  });
  await check('filesystem.private-permissions', async () => { const dir = path.join(temp, 'private'); await fs.mkdir(dir, { mode: 0o700 }); const handle = await fs.open(path.join(dir, 'canary'), constants.O_CREAT | constants.O_EXCL | constants.O_WRONLY, 0o600); await handle.close(); const stat = await fs.stat(dir); if ((stat.mode & 0o077) !== 0) throw Error('Private fixture directory is not private'); return 'Private directory and exclusive file creation'; });
  await check('openssl.child', async () => {
    const config = '/etc/ssl/openssl.cnf', resolved = await fs.realpath(config);
    await exec(process.execPath, [`--openssl-config=${config}`, '-e', "require('node:crypto').createHash('sha256').update('probe').digest('hex')"], { timeout: 5000 });
    return { requested: config, resolved, scope: 'unconfined child; worker checked separately' };
  });
  await check('network.loopback', () => new Promise((resolve, reject) => { const server = net.createServer(); server.once('error', reject); server.listen(0, '127.0.0.1', () => server.close(() => resolve('Disposable loopback listener'))); }));
  await check('browser.executable', async () => (await exec('chromium', ['--version'], { timeout: 10000 })).stdout.trim());
  await check('persistence.worker-startup', () => new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [fileURLToPath(new URL('./worker-smoke.mjs', import.meta.url)), temp], { detached: process.platform !== 'win32', stdio: ['ignore', 'pipe', 'pipe'] });
    let output = '', errors = '', timedOut = false;
    child.stdout.on('data', chunk => { output = (output + chunk).slice(-4096); });
    child.stderr.on('data', chunk => { errors = (errors + chunk).slice(-4096); });
    const timer = setTimeout(() => { timedOut = true; try { if (process.platform !== 'win32' && child.pid) process.kill(-child.pid, 'SIGKILL'); else child.kill('SIGKILL'); } catch (error) { if (error.code !== 'ESRCH') console.error(error); } }, 10000);
    child.once('error', error => { clearTimeout(timer); reject(error); });
    child.once('close', (code, signal) => {
      clearTimeout(timer);
      if (!timedOut && code === 0 && output.trim() === 'worker-ready') return resolve('Real worker reported ready; full isolation and save tests are separate');
      reject(Object.assign(Error(`Worker probe ${timedOut ? 'timed out' : signal || `exited ${code}`}: ${errors.trim() || 'readiness output missing'}`), { code: 'PERSISTENCE_ISOLATION_UNAVAILABLE' }));
    });
  }));
  try {
    const selinux = (await exec('getenforce', [], { timeout: 5000 })).stdout.trim();
    results.push({ id: 'platform.selinux', status: 'INFO', detail: `Host reports ${selinux}; enforcing-policy acceptance requires an enforcing host` });
    if (selinux !== 'Enforcing') results.push({ id: 'platform.selinux-enforcing-acceptance', status: 'BLOCKED', detail: 'No enforcing SELinux host in this run' });
  } catch (error) { results.push({ id: 'platform.selinux-enforcing-acceptance', status: 'BLOCKED', detail: `SELinux state unavailable: ${error.code || error.message}` }); }
  results.push({ id: 'platform.fedora-ubuntu-hosts', status: 'INFO', detail: 'Separate Fedora and Ubuntu runs remain optional platform coverage' });
  results.push({ id: 'application.authenticated-browser', status: 'NOT RUN', detail: 'Run the Level 3 production-browser acceptance gate' });
} finally { await fs.rm(temp, { recursive: true, force: true }); }
for (const result of results) console.log(`${result.status} ${result.id}: ${typeof result.detail === 'string' ? result.detail : JSON.stringify(result.detail)}`);
if (results.some(item => item.status === 'FAIL')) process.exitCode = 1;
else if (results.some(item => item.status === 'BLOCKED')) process.exitCode = 2;
