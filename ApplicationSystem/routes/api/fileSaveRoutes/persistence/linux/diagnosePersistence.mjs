// Nodevision/ApplicationSystem/routes/api/fileSaveRoutes/persistence/linux/diagnosePersistence.mjs
// This command checks whether the Linux Notebook persistence worker can start with disposable storage roots. It reports capability and resource failures without accessing a user's Notebook or settings.
import fs from 'node:fs/promises';
import { constants } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { nodeForWorker, startWorker } from './workerClient.mjs';

// The probe reports its own environment, which must match the server's launch
// context; it does not inspect or disclose another process's environment.
async function reportEnvironment() {
  console.log(`Diagnostic identity: uid=${process.getuid?.()} gid=${process.getgid?.()}`);
  console.log(`Diagnostic Node: ${process.execPath}; worker Node: ${nodeForWorker()}`);
  for (const key of ['OPENSSL_CONF', 'OPENSSL_MODULES', 'NODE_OPTIONS']) console.log(`${key}: ${process.env[key] ? 'set' : 'unset'}`);
  const config = process.env.OPENSSL_CONF || '/etc/ssl/openssl.cnf';
  try { const resolved = await fs.realpath(config); await fs.access(config, constants.R_OK); console.log(`OpenSSL config: ${config} -> ${resolved} (readable)`); }
  catch (error) { console.log(`OpenSSL config: ${config} (${error.code || error.message})`); }
  try { console.log(`Security context: ${(await fs.readFile('/proc/self/attr/current', 'utf8')).trim()}`); } catch {}
  try {
    const status = await fs.readFile('/proc/self/status', 'utf8');
    for (const line of status.split('\n').filter(value => /^(NoNewPrivs|Seccomp):/.test(value))) console.log(line);
  } catch {}
}

// A real worker startup checks the launcher, runtime, procfs, and Landlock policy.
let temporary;
let worker;
try {
  if (process.platform !== 'linux') throw Error('Linux persistence diagnostics require Linux');
  await reportEnvironment();
  temporary = await fs.mkdtemp(path.join(os.tmpdir(), 'nodevision-persistence-check-'));
  const notebook = path.join(temporary, 'Notebook');
  const settings = path.join(temporary, 'UserSettings');
  await fs.mkdir(notebook);
  await fs.mkdir(settings);
  worker = startWorker(notebook, settings);
  await worker.request({ op: 'open', root: notebook, parts: ['probe.txt'] });
  await worker.request({ op: 'read' });
  await worker.request({ op: 'close' });
  console.log('Notebook persistence worker is available for this process environment.');
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
} finally {
  if (worker) worker.close();
  if (temporary) await fs.rm(temporary, { recursive: true, force: true });
}
