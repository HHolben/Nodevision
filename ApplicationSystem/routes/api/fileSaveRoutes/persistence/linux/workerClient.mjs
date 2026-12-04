// Nodevision/ApplicationSystem/routes/api/fileSaveRoutes/persistence/linux/workerClient.mjs
// This module manages an isolated Linux persistence worker and its request protocol. It propagates worker failures without falling back to unconfined filesystem operations and closes the child after each transaction.
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { createInterface } from 'node:readline';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const directory = path.dirname(fileURLToPath(import.meta.url));
const appRoot = path.resolve(directory, '../../../../..');
const launcher = path.join(directory, 'landlock.py');
const worker = path.join(directory, 'worker.mjs');

// Packaged application executables are not Node interpreters.
export function nodeForWorker({ packaged = Boolean(process.pkg), override = process.env.NODEVISION_NODE_EXECUTABLE, current = process.execPath } = {}) {
  return override || (packaged ? 'node' : current);
}

// Every worker has an independent ruleset and only communicates through pipes.
export function startWorker(notebookRoot, userSettingsRoot, { python = 'python3', node = nodeForWorker(), workerPath = worker, launcherPath = launcher } = {}) {
  if (!existsSync(launcherPath)) {
    const error = Object.assign(Error('Notebook isolation unavailable: persistence launcher missing; reinstall ApplicationSystem'), { code: 'PERSISTENCE_ISOLATION_UNAVAILABLE' });
    return { request: async () => { throw error; }, close() {} };
  }
  const child = spawn(python, [launcherPath, notebookRoot || '', userSettingsRoot, appRoot, node, workerPath], { stdio: ['pipe', 'pipe', 'pipe'] });
  const lines = createInterface({ input: child.stdout });
  const pending = new Map();
  let next = 0, failure = null, stderr = '', responded = false;
  const fail = error => {
    if (failure) return;
    failure = error;
    for (const request of pending.values()) request.reject(error);
    pending.clear();
  };
  child.stderr.on('data', data => { stderr = (stderr + data.toString()).slice(-4096); });
  child.on('error', error => fail(Object.assign(Error(error.code === 'ENOENT' ? 'Notebook isolation unavailable: Python 3 was not found; install Python 3 to save Notebook files' : `Notebook isolation unavailable: ${error.message}`), { code: 'PERSISTENCE_ISOLATION_UNAVAILABLE' })));
  child.on('close', (exitCode, signal) => fail(Object.assign(Error(stderr.trim() || 'Notebook isolation worker exited'), { code: 'PERSISTENCE_ISOLATION_UNAVAILABLE', operation: responded ? 'worker_termination' : 'worker_startup', reason: signal ? `signal_${signal}` : `exit_${exitCode}` })));
  child.stdin.on('error', error => fail(Object.assign(Error(`Notebook isolation unavailable: ${error.message}`), { code: 'PERSISTENCE_ISOLATION_UNAVAILABLE' })));
  lines.on('line', line => {
    try {
      const message = JSON.parse(line), request = pending.get(message.id);
      responded = true;
      if (!request) return;
      pending.delete(message.id);
      if (message.error) request.reject(Object.assign(Error(message.error), { code: message.code, operation: message.operation, reason: message.reason, osCode: message.osCode }));
      else request.resolve(message.result);
    } catch { fail(Object.assign(Error('Invalid persistence worker response'), { code: 'PERSISTENCE_ISOLATION_UNAVAILABLE' })); }
  });
  return {
    request(message) {
      if (failure) return Promise.reject(failure);
      return new Promise((resolve, reject) => {
        const id = ++next;
        pending.set(id, { resolve, reject });
        child.stdin.write(`${JSON.stringify({ ...message, id })}\n`, error => { if (error) fail(error); });
      });
    },
    close() { child.stdin.end(); lines.close(); },
  };
}
