// Nodevision/ApplicationSystem/routes/api/fileSaveRoutes/persistence/linux/diagnosePersistence.mjs
// This command checks whether the Linux Notebook persistence worker can start with disposable storage roots. It reports capability and resource failures without accessing a user's Notebook or settings.
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { startWorker } from './workerClient.mjs';

// A real worker startup checks the launcher, runtime, procfs, and Landlock policy.
let temporary;
let worker;
try {
  if (process.platform !== 'linux') throw Error('Linux persistence diagnostics require Linux');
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
