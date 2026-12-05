// Nodevision/scripts/r1/worker-smoke.mjs
// Probe the real isolated worker inside a disposable process group owned by the preflight.
import fs from 'node:fs/promises';
import path from 'node:path';
import { startWorker } from '../../ApplicationSystem/routes/api/fileSaveRoutes/persistence/linux/workerClient.mjs';
const root = process.argv[2];
if (!root || !path.isAbsolute(root)) throw Error('Disposable absolute fixture directory required.');
const notebook = path.join(root, 'Notebook'), settings = path.join(root, 'Settings');
await fs.mkdir(notebook); await fs.mkdir(settings);
const worker = startWorker(notebook, settings);
try { await worker.request({ op: 'ready' }); console.log('worker-ready'); }
catch (error) { console.error(`worker startup: ${error.message}; code=${error.code || 'unknown'}; operation=${error.operation || 'unknown'}; reason=${error.reason || 'unknown'}`); process.exitCode = 1; }
finally { worker.close(); }
